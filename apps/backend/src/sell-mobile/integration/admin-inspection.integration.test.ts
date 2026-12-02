import { deflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma.js";
import { getSellMobileEvidenceStorageProvider } from "../provider-adapters.js";
import {
  cleanupRouteContext,
  createSellMobileRouteContext,
  customerCookie,
  enableSellMobileJourney,
  type SellMobileRouteContext,
} from "./route-test-support.js";
import type { SellMobileFixtureReference } from "./fixtures.js";
import { inMemorySellMobileTestState } from "./setup.js";

type RequestFixture = Readonly<{
  customer: SellMobileFixtureReference<"user">;
  request: SellMobileFixtureReference<"sellMobileRequest">;
}>;

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let result = value;
  for (let bit = 0; bit < 8; bit += 1) {
    result = (result & 1) ? 0xedb88320 ^ (result >>> 1) : result >>> 1;
  }
  return result >>> 0;
});

function crc32(bytes: Buffer) {
  let result = 0xffffffff;
  for (const byte of bytes) {
    result = crcTable[(result ^ byte) & 0xff] ^ (result >>> 8);
  }
  return (result ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer) {
  const typeBytes = Buffer.from(type, "ascii");
  const checksumInput = Buffer.concat([typeBytes, data]);
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length, 0);
  typeBytes.copy(chunk, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(checksumInput), 8 + data.length);
  return chunk;
}

function syntheticPng(width = 200, height = 200) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;

  const row = Buffer.alloc(1 + width * 4);
  row[0] = 0;
  for (let x = 0; x < width; x += 1) row[1 + x * 4 + 3] = 255;
  const pixels = Buffer.alloc(row.length * height);
  for (let y = 0; y < height; y += 1) row.copy(pixels, y * row.length);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(pixels)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

async function createRequestFixture(context: SellMobileRouteContext): Promise<RequestFixture> {
  const readiness = context.readinessFixtures;
  if (!readiness) throw new Error("Sell Mobile readiness fixtures are not initialized.");

  const customer = await context.factory.createCustomer();
  const valuation = await context.factory.createValuation(readiness.catalog);
  const verification = await context.factory.createPhoneVerification(customer);
  const request = await context.factory.createRequest({
    customer,
    quote: valuation.quote,
    city: readiness.catalog.city,
    verification,
    serviceability: readiness.serviceability,
  });
  return { customer, request };
}

async function cookieFor(
  context: SellMobileRouteContext,
  user: SellMobileFixtureReference<"user">,
) {
  const { token } = await context.factory.createSession(user);
  return customerCookie(token);
}

async function registerNewStatusHistories(
  context: SellMobileRouteContext,
  request: SellMobileFixtureReference<"sellMobileRequest">,
) {
  const registeredIds = new Set(
    context.registry.getRecords()
      .filter(record => record.model === "sellMobileRequestStatusHistory")
      .map(record => record.id),
  );
  const histories = await prisma.sellMobileRequestStatusHistory.findMany({
    where: { requestId: request.id },
    select: { id: true, actorId: true },
  });
  for (const history of histories) {
    if (registeredIds.has(history.id)) continue;
    const actorRecord = context.registry.getRecords().find(
      record => record.model === "user" && record.id === history.actorId,
    );
    if (!actorRecord) throw new Error("A created status-history row has an unregistered actor.");
    const actor: SellMobileFixtureReference<"user"> = {
      runId: actorRecord.runId,
      model: "user",
      id: actorRecord.id,
    };
    context.registry.register("sellMobileRequestStatusHistory", history.id, [
      request,
      actor,
    ]);
    registeredIds.add(history.id);
  }
}

function registerInspection(
  context: SellMobileRouteContext,
  request: SellMobileFixtureReference<"sellMobileRequest">,
  inspector: SellMobileFixtureReference<"user">,
  id: unknown,
): SellMobileFixtureReference<"sellMobileInspection"> {
  if (typeof id !== "string" || !id) {
    throw new Error("The inspection response did not contain an inspection ID.");
  }
  const existing = context.registry.getRecords().find(
    record => record.model === "sellMobileInspection" && record.id === id,
  );
  if (existing?.model === "sellMobileInspection") {
    return { runId: existing.runId, model: "sellMobileInspection", id: existing.id };
  }
  return context.registry.register("sellMobileInspection", id, [request, inspector]);
}

function registerEvidence(
  context: SellMobileRouteContext,
  request: SellMobileFixtureReference<"sellMobileRequest">,
  uploader: SellMobileFixtureReference<"user">,
  inspection: SellMobileFixtureReference<"sellMobileInspection">,
  id: unknown,
) {
  if (typeof id !== "string" || !id) {
    throw new Error("The evidence response did not contain an evidence ID.");
  }
  return context.registry.register("sellMobileInspectionEvidence", id, [
    request,
    uploader,
    inspection,
  ]);
}

async function assignToStaff(
  context: SellMobileRouteContext,
  adminCookie: string,
  request: SellMobileFixtureReference<"sellMobileRequest">,
  staff: SellMobileFixtureReference<"user">,
) {
  const response = await context.api
    .patch(`/admin/requests/${request.id}/assignment`)
    .set("Cookie", adminCookie)
    .send({ assigneeId: staff.id });
  if (response.status === 200) {
    context.registry.addDependency(request, staff);
    await registerNewStatusHistories(context, request);
  }
  return response;
}

describe("Sell Mobile admin, staff, inspection, and evidence routes", () => {
  let context: SellMobileRouteContext | undefined;

  beforeEach(async () => {
    context = createSellMobileRouteContext();
    inMemorySellMobileTestState.evidence.clear();
    await enableSellMobileJourney(context);
  });

  afterEach(async () => {
    try {
      await cleanupRouteContext(context);
    } finally {
      context = undefined;
      inMemorySellMobileTestState.evidence.clear();
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  });

  it("enforces roles and limits staff to assigned requests across reassignment", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const first = await createRequestFixture(context);
    const second = await createRequestFixture(context);
    const admin = await context.factory.createAdmin();
    const staffA = await context.factory.createStaff();
    const staffB = await context.factory.createStaff();
    const adminCookie = await cookieFor(context, admin);
    const staffACookie = await cookieFor(context, staffA);
    const staffBCookie = await cookieFor(context, staffB);
    const customerCookieHeader = await cookieFor(context, first.customer);

    expect((await context.api.get("/admin/requests")).status).toBe(401);
    expect((await context.api.get("/admin/requests")
      .set("Cookie", customerCookieHeader)).status).toBe(403);
    expect((await context.api.post(`/admin/requests/${first.request.id}/inspection`)
      .set("Cookie", customerCookieHeader)
      .send({})).status).toBe(403);
    expect((await context.api.patch(`/admin/requests/${first.request.id}/assignment`)
      .set("Cookie", staffACookie)
      .send({ assigneeId: staffA.id })).status).toBe(403);

    const invalidAssignment = await context.api
      .patch(`/admin/requests/${first.request.id}/assignment`)
      .set("Cookie", adminCookie)
      .send({ assigneeId: first.customer.id });
    expect(invalidAssignment.status).toBe(400);
    expect(invalidAssignment.body.error.code).toBe("INVALID_ASSIGNEE");
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: first.request.id },
      select: { assigneeId: true, status: true },
    })).toMatchObject({ assigneeId: null, status: "NEW" });

    const assignedFirst = await assignToStaff(context, adminCookie, first.request, staffA);
    const assignedSecond = await assignToStaff(context, adminCookie, second.request, staffB);
    expect(assignedFirst.status).toBe(200);
    expect(assignedSecond.status).toBe(200);
    expect(await prisma.sellMobileRequest.findMany({
      where: { id: { in: [first.request.id, second.request.id] } },
      select: { id: true, assigneeId: true, status: true },
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.request.id, assigneeId: staffA.id, status: "IN_PROGRESS" }),
      expect.objectContaining({ id: second.request.id, assigneeId: staffB.id, status: "IN_PROGRESS" }),
    ]));

    expect((await context.api.get(`/admin/requests/${first.request.id}`)
      .set("Cookie", staffACookie)).status).toBe(200);
    const staffAList = await context.api.get("/admin/requests").set("Cookie", staffACookie);
    expect(staffAList.status).toBe(200);
    expect(staffAList.body.data.map((item: { id: string }) => item.id)).toEqual([first.request.id]);
    expect((await context.api.get(`/admin/requests/${second.request.id}`)
      .set("Cookie", staffACookie)).status).toBe(403);
    expect((await context.api.get(`/admin/requests/${first.request.id}`)
      .set("Cookie", staffBCookie)).status).toBe(403);
    expect((await context.api.post(`/admin/requests/${first.request.id}/inspection`)
      .set("Cookie", staffBCookie)
      .send({
        actualAnswers: { screen: "good" },
        repairCostInPaise: 0,
        logisticsCostInPaise: 0,
        evidence: [],
      })).status).toBe(403);

    const reassigned = await assignToStaff(context, adminCookie, first.request, staffB);
    expect(reassigned.status).toBe(200);
    expect(reassigned.body.data).toMatchObject({
      id: first.request.id,
      assigneeId: staffB.id,
      status: "IN_PROGRESS",
    });
    expect((await context.api.get(`/admin/requests/${first.request.id}`)
      .set("Cookie", staffACookie)).status).toBe(403);
    expect((await context.api.get(`/admin/requests/${first.request.id}`)
      .set("Cookie", staffBCookie)).status).toBe(200);
    expect(await prisma.sellMobileRequestStatusHistory.count({
      where: { requestId: first.request.id, toStatus: "IN_PROGRESS" },
    })).toBe(1);
  });

  it("creates and updates inspections, rejects invalid states, and keeps concurrent results consistent", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const fixture = await createRequestFixture(context);
    const admin = await context.factory.createAdmin();
    const staff = await context.factory.createStaff();
    const adminCookie = await cookieFor(context, admin);
    const staffCookie = await cookieFor(context, staff);
    const assigned = await assignToStaff(context, adminCookie, fixture.request, staff);
    expect(assigned.status).toBe(200);

    const validInspection = {
      actualAnswers: { screen: "damaged" },
      notes: "Synthetic inspection notes.",
      repairCostInPaise: 2500,
      logisticsCostInPaise: 700,
      evidence: [],
    };
    const invalidShape = await context.api
      .post(`/admin/requests/${fixture.request.id}/inspection`)
      .set("Cookie", staffCookie)
      .send({ ...validInspection, repairCostInPaise: -1 });
    expect(invalidShape.status).toBe(400);
    expect(invalidShape.body.error.code).toBe("VALIDATION_ERROR");

    const invalidAnswer = await context.api
      .post(`/admin/requests/${fixture.request.id}/inspection`)
      .set("Cookie", staffCookie)
      .send({ ...validInspection, actualAnswers: { screen: "unknown-condition" } });
    expect(invalidAnswer.status).toBe(400);
    expect(await prisma.sellMobileInspection.findUnique({
      where: { requestId: fixture.request.id },
    })).toBeNull();
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: fixture.request.id },
      select: { status: true },
    })).toMatchObject({ status: "IN_PROGRESS" });

    const created = await context.api
      .post(`/admin/requests/${fixture.request.id}/inspection`)
      .set("Cookie", staffCookie)
      .send(validInspection);
    expect(created.status).toBe(201);
    const inspection = registerInspection(
      context,
      fixture.request,
      staff,
      created.body.data.id,
    );
    const createdRecord = await prisma.sellMobileInspection.findUnique({
      where: { requestId: fixture.request.id },
    });
    expect(createdRecord).toMatchObject({
      id: inspection.id,
      requestId: fixture.request.id,
      inspectorId: staff.id,
      actualAnswers: validInspection.actualAnswers,
      notes: validInspection.notes,
      repairCostInPaise: validInspection.repairCostInPaise,
      logisticsCostInPaise: validInspection.logisticsCostInPaise,
    });
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: fixture.request.id },
      select: { status: true },
    })).toMatchObject({ status: "INSPECTION_PENDING" });
    await registerNewStatusHistories(context, fixture.request);

    const updated = await context.api
      .post(`/admin/requests/${fixture.request.id}/inspection`)
      .set("Cookie", staffCookie)
      .send({
        ...validInspection,
        actualAnswers: { screen: "good" },
        notes: "Updated synthetic inspection.",
        repairCostInPaise: 1200,
      });
    expect(updated.status).toBe(201);
    registerInspection(context, fixture.request, staff, updated.body.data.id);
    expect(await prisma.sellMobileInspection.findUnique({
      where: { requestId: fixture.request.id },
    })).toMatchObject({
      id: inspection.id,
      actualAnswers: { screen: "good" },
      notes: "Updated synthetic inspection.",
      repairCostInPaise: 1200,
    });
    expect(await prisma.sellMobileRequestStatusHistory.count({
      where: { requestId: fixture.request.id, toStatus: "INSPECTION_PENDING" },
    })).toBe(1);

    await prisma.sellMobileRequest.update({
      where: { id: fixture.request.id },
      data: { status: "CANCELLED" },
    });
    const invalidTransition = await context.api
      .post(`/admin/requests/${fixture.request.id}/inspection`)
      .set("Cookie", staffCookie)
      .send(validInspection);
    expect(invalidTransition.status).toBe(409);
    expect(invalidTransition.body.error.code).toBe("INVALID_REQUEST_STATE");
    expect(await prisma.sellMobileInspection.findUnique({
      where: { requestId: fixture.request.id },
    })).toMatchObject({ notes: "Updated synthetic inspection.", repairCostInPaise: 1200 });
  });

  it("rolls back a losing concurrent inspection transition without duplicate inspection or history rows", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const fixture = await createRequestFixture(context);
    const admin = await context.factory.createAdmin();
    const staff = await context.factory.createStaff();
    const adminCookie = await cookieFor(context, admin);
    const staffCookie = await cookieFor(context, staff);
    expect((await assignToStaff(context, adminCookie, fixture.request, staff)).status).toBe(200);

    const inputs = [
      {
        actualAnswers: { screen: "good" },
        notes: "Concurrent inspection one.",
        repairCostInPaise: 1100,
        logisticsCostInPaise: 400,
        evidence: [],
      },
      {
        actualAnswers: { screen: "damaged" },
        notes: "Concurrent inspection two.",
        repairCostInPaise: 2200,
        logisticsCostInPaise: 800,
        evidence: [],
      },
    ];
    const responses = await Promise.all(inputs.map(input =>
      context!.api
        .post(`/admin/requests/${fixture.request.id}/inspection`)
        .set("Cookie", staffCookie)
        .send(input),
    ));

    expect(responses.some(response => response.status === 201)).toBe(true);
    expect(
      responses.every(response => [201, 409].includes(response.status)),
      JSON.stringify(responses.map(response => ({
        status: response.status,
        code: response.body?.error?.code,
        prismaCode: response.text?.match(/\bP\d{4}\b/)?.[0] ?? null,
        errorType: response.text?.match(/PrismaClient[A-Za-z]+Error/)?.[0] ?? null,
        transactionConflict: /deadlock|serialization/i.test(response.text ?? ""),
      }))),
    ).toBe(true);
    const successfulResponse = responses.find(response => response.status === 201)!;
    const inspection = registerInspection(
      context,
      fixture.request,
      staff,
      successfulResponse.body.data.id,
    );
    const persistedInspection = await prisma.sellMobileInspection.findUnique({
      where: { requestId: fixture.request.id },
    });
    expect(persistedInspection).toMatchObject({
      id: inspection.id,
      notes: successfulResponse.body.data.notes,
      repairCostInPaise: successfulResponse.body.data.repairCostInPaise,
    });
    const inspectionTransitions = await prisma.sellMobileRequestStatusHistory.count({
      where: { requestId: fixture.request.id, toStatus: "INSPECTION_PENDING" },
    });
    expect(inspectionTransitions).toBe(1);
    await registerNewStatusHistories(context, fixture.request);

    const conflictIndex = responses.findIndex(response => response.status === 409);
    if (conflictIndex >= 0) {
      const committedInput = inputs[responses.findIndex(response => response.status === 201)];
      expect(persistedInspection?.notes).toBe(committedInput.notes);
    } else {
      expect(inputs.some(input => input.notes === persistedInspection?.notes)).toBe(true);
    }
  });

  it("uploads, persists, attaches, and restricts access to evidence metadata", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const fixture = await createRequestFixture(context);
    const admin = await context.factory.createAdmin();
    const staff = await context.factory.createStaff();
    const otherStaff = await context.factory.createStaff();
    const adminCookie = await cookieFor(context, admin);
    const staffCookie = await cookieFor(context, staff);
    const otherStaffCookie = await cookieFor(context, otherStaff);
    const customerCookieHeader = await cookieFor(context, fixture.customer);
    expect((await assignToStaff(context, adminCookie, fixture.request, staff)).status).toBe(200);

    const initialInspection = await context.api
      .post(`/admin/requests/${fixture.request.id}/inspection`)
      .set("Cookie", staffCookie)
      .send({
        actualAnswers: { screen: "good" },
        notes: "Initial inspection before evidence.",
        repairCostInPaise: 0,
        logisticsCostInPaise: 0,
        evidence: [],
      });
    expect(initialInspection.status).toBe(201);
    const inspection = registerInspection(
      context,
      fixture.request,
      staff,
      initialInspection.body.data.id,
    );
    await registerNewStatusHistories(context, fixture.request);

    const provider = getSellMobileEvidenceStorageProvider();
    if (!provider) throw new Error("The in-memory evidence provider was not installed.");
    vi.spyOn(provider, "getTemporaryAccessUrl").mockImplementation(async storageKey => ({
      url: `https://sell-mobile-evidence.test/${encodeURIComponent(storageKey)}`,
      expiresAt: new Date(Date.now() + 60_000),
    }));

    const uploaded = await context.api
      .post(`/admin/requests/${fixture.request.id}/evidence`)
      .set("Cookie", staffCookie)
      .field("kind", "SCREEN")
      .attach("image", syntheticPng(), { filename: "screen.png", contentType: "image/png" });
    expect(uploaded.status).toBe(201);
    const evidence = registerEvidence(
      context,
      fixture.request,
      staff,
      inspection,
      uploaded.body.data.id,
    );
    const persistedEvidence = await prisma.sellMobileInspectionEvidence.findUnique({
      where: { id: evidence.id },
    });
    expect(persistedEvidence).toMatchObject({
      id: evidence.id,
      requestId: fixture.request.id,
      inspectionId: null,
      uploadedById: staff.id,
      kind: "SCREEN",
      provider: provider.name,
    });
    expect(persistedEvidence?.storageKey).toMatch(/^sell-mobile-test\//);

    expect((await context.api.get(
      `/admin/requests/${fixture.request.id}/evidence/${evidence.id}/access`,
    ).set("Cookie", otherStaffCookie)).status).toBe(403);
    expect((await context.api.get(
      `/admin/requests/${fixture.request.id}/evidence/${evidence.id}/access`,
    ).set("Cookie", customerCookieHeader)).status).toBe(403);
    const access = await context.api.get(
      `/admin/requests/${fixture.request.id}/evidence/${evidence.id}/access`,
    ).set("Cookie", staffCookie);
    expect(access.status).toBe(302);
    expect(access.headers.location).toMatch(/^https:\/\/sell-mobile-evidence\.test\//);

    const updatedInspection = await context.api
      .post(`/admin/requests/${fixture.request.id}/inspection`)
      .set("Cookie", staffCookie)
      .send({
        actualAnswers: { screen: "good" },
        notes: "Inspection with attached evidence.",
        repairCostInPaise: 0,
        logisticsCostInPaise: 0,
        evidence: [{ id: evidence.id, kind: "SCREEN" }],
      });
    expect(updatedInspection.status).toBe(201);
    registerInspection(context, fixture.request, staff, updatedInspection.body.data.id);
    expect(await prisma.sellMobileInspectionEvidence.findUnique({
      where: { id: evidence.id },
      select: { requestId: true, inspectionId: true, uploadedById: true },
    })).toMatchObject({
      requestId: fixture.request.id,
      inspectionId: inspection.id,
      uploadedById: staff.id,
    });
    await registerNewStatusHistories(context, fixture.request);
  });

  it("rejects unauthorized, invalid, and failed evidence uploads without metadata rows", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const fixture = await createRequestFixture(context);
    const admin = await context.factory.createAdmin();
    const staff = await context.factory.createStaff();
    const otherStaff = await context.factory.createStaff();
    const adminCookie = await cookieFor(context, admin);
    const staffCookie = await cookieFor(context, staff);
    const otherStaffCookie = await cookieFor(context, otherStaff);
    expect((await assignToStaff(context, adminCookie, fixture.request, staff)).status).toBe(200);

    const provider = getSellMobileEvidenceStorageProvider();
    if (!provider) throw new Error("The in-memory evidence provider was not installed.");
    const upload = vi.spyOn(provider, "upload").mockRejectedValue(
      new Error("Synthetic evidence storage failure."),
    );
    const initialCount = await prisma.sellMobileInspectionEvidence.count({
      where: { requestId: fixture.request.id },
    });

    const unauthorized = await context.api
      .post(`/admin/requests/${fixture.request.id}/evidence`)
      .set("Cookie", otherStaffCookie);
    expect(unauthorized.status).toBe(403);
    expect(upload).not.toHaveBeenCalled();

    const invalidMetadata = await context.api
      .post(`/admin/requests/${fixture.request.id}/evidence`)
      .set("Cookie", staffCookie)
      .field("kind", "UNSUPPORTED_KIND")
      .attach("image", syntheticPng(), { filename: "invalid-kind.png", contentType: "image/png" });
    expect(invalidMetadata.status).toBe(400);
    expect(invalidMetadata.body.error.code).toBe("VALIDATION_ERROR");
    expect(upload).not.toHaveBeenCalled();

    const failedStorage = await context.api
      .post(`/admin/requests/${fixture.request.id}/evidence`)
      .set("Cookie", staffCookie)
      .field("kind", "FRONT")
      .attach("image", syntheticPng(), { filename: "storage-failure.png", contentType: "image/png" });
    expect(failedStorage.status).toBe(502);
    expect(failedStorage.body.error.code).toBe("EVIDENCE_STORAGE_FAILED");
    expect(upload).toHaveBeenCalledTimes(1);
    expect(await prisma.sellMobileInspectionEvidence.count({
      where: { requestId: fixture.request.id },
    })).toBe(initialCount);
    expect(inMemorySellMobileTestState.evidence.size).toBe(0);
  });
});
