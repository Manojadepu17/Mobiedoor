import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma.js";
import {
  cleanupRouteContext,
  createSellMobileRouteContext,
  customerCookie,
  enableSellMobileJourney,
  type SellMobileRouteContext,
} from "./route-test-support.js";
import type { SellMobileFixtureReference } from "./fixtures.js";

type RequestFixture = Readonly<{
  customer: SellMobileFixtureReference<"user">;
  customerCookie: string;
  request: SellMobileFixtureReference<"sellMobileRequest">;
}>;

type AdminPair = Readonly<{
  creator: SellMobileFixtureReference<"user">;
  reviewer: SellMobileFixtureReference<"user">;
  creatorCookie: string;
  reviewerCookie: string;
}>;

async function cookieFor(
  context: SellMobileRouteContext,
  user: SellMobileFixtureReference<"user">,
) {
  const { token } = await context.factory.createSession(user);
  return customerCookie(token);
}

async function createAdminPair(context: SellMobileRouteContext): Promise<AdminPair> {
  const creator = await context.factory.createAdmin();
  const reviewer = await context.factory.createAdmin();
  const creatorCookie = await cookieFor(context, creator);
  const reviewerCookie = await cookieFor(context, reviewer);
  return { creator, reviewer, creatorCookie, reviewerCookie };
}

async function createRequestFixture(
  context: SellMobileRouteContext,
  assignee?: SellMobileFixtureReference<"user">,
): Promise<RequestFixture> {
  const readiness = context.readinessFixtures;
  if (!readiness) throw new Error("Sell Mobile readiness fixtures are not initialized.");

  const customer = await context.factory.createCustomer();
  const customerCookieHeader = await cookieFor(context, customer);
  const valuation = await context.factory.createValuation(readiness.catalog);
  const verification = await context.factory.createPhoneVerification(customer);
  const request = await context.factory.createRequest({
    customer,
    quote: valuation.quote,
    city: readiness.catalog.city,
    verification,
    serviceability: readiness.serviceability,
    ...(assignee ? { assignee } : {}),
  });
  return { customer, customerCookie: customerCookieHeader, request };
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
) {
  if (typeof id !== "string" || !id) {
    throw new Error("The inspection response did not contain an inspection ID.");
  }
  const existing = context.registry.getRecords().find(
    record => record.model === "sellMobileInspection" && record.id === id,
  );
  if (existing?.model === "sellMobileInspection") {
    return { runId: existing.runId, model: "sellMobileInspection" as const, id: existing.id };
  }
  return context.registry.register("sellMobileInspection", id, [request, inspector]);
}

function registerOffer(
  context: SellMobileRouteContext,
  request: SellMobileFixtureReference<"sellMobileRequest">,
  creator: SellMobileFixtureReference<"user">,
  id: unknown,
) {
  if (typeof id !== "string" || !id) {
    throw new Error("The offer response did not contain an offer ID.");
  }
  const existing = context.registry.getRecords().find(
    record => record.model === "sellMobileRequestOffer" && record.id === id,
  );
  if (existing?.model === "sellMobileRequestOffer") {
    return { runId: existing.runId, model: "sellMobileRequestOffer" as const, id: existing.id };
  }
  return context.registry.register("sellMobileRequestOffer", id, [request, creator]);
}

async function createApprovedPricing(context: SellMobileRouteContext, admins: AdminPair) {
  const readiness = context.readinessFixtures;
  if (!readiness) throw new Error("Sell Mobile readiness fixtures are not initialized.");

  const policy = await context.factory.createPricingPolicy(admins.creator);
  const observation = await context.factory.createMarketObservation(
    readiness.catalog,
    admins.creator,
  );
  const approvedObservation = await context.api
    .patch(`/admin/market-observations/${observation.id}/approval`)
    .set("Cookie", admins.reviewerCookie)
    .send({ decision: "APPROVED", reason: "Synthetic approved test evidence." });
  expect(approvedObservation.status).toBe(200);
  context.registry.addDependency(observation, admins.reviewer);

  const approvedPolicy = await context.api
    .patch("/admin/pricing-policy/approval")
    .set("Cookie", admins.reviewerCookie)
    .send({ decision: "APPROVED", reason: "Synthetic approved test policy." });
  expect(approvedPolicy.status).toBe(200);
  context.registry.addDependency(policy, admins.reviewer);

  expect(await prisma.sellMobileMarketObservation.findUnique({
    where: { id: observation.id },
    select: { approvalStatus: true, approvedById: true },
  })).toMatchObject({ approvalStatus: "APPROVED", approvedById: admins.reviewer.id });
  expect(await prisma.sellMobilePricingPolicy.findUnique({
    where: { id: "global" },
    select: { approvalStatus: true, approvedById: true },
  })).toMatchObject({ approvalStatus: "APPROVED", approvedById: admins.reviewer.id });
  return { policy, observation };
}

async function createInspectedRequest(
  context: SellMobileRouteContext,
  actor: SellMobileFixtureReference<"user">,
  actorCookie: string,
  assignee?: SellMobileFixtureReference<"user">,
) {
  const fixture = await createRequestFixture(context, assignee);
  const inspectionResponse = await context.api
    .post(`/admin/requests/${fixture.request.id}/inspection`)
    .set("Cookie", actorCookie)
    .send({
      actualAnswers: { screen: "good" },
      notes: "Synthetic condition inspection.",
      repairCostInPaise: 100,
      logisticsCostInPaise: 200,
      evidence: [],
    });
  expect(inspectionResponse.status).toBe(201);
  const inspection = registerInspection(
    context,
    fixture.request,
    actor,
    inspectionResponse.body.data.id,
  );
  await registerNewStatusHistories(context, fixture.request);
  return { ...fixture, inspection };
}

async function createOffer(
  context: SellMobileRouteContext,
  request: SellMobileFixtureReference<"sellMobileRequest">,
  admins: AdminPair,
  expiresAt = new Date(Date.now() + 20 * 60 * 1000),
  extra: Record<string, unknown> = {},
) {
  const response = await context.api
    .post(`/admin/requests/${request.id}/offers`)
    .set("Cookie", admins.creatorCookie)
    .send({ expiresAt: expiresAt.toISOString(), ...extra });
  if (response.status === 201) {
    registerOffer(context, request, admins.creator, response.body.data.id);
    await registerNewStatusHistories(context, request);
  }
  return response;
}

describe("Sell Mobile offer and handover lifecycle", () => {
  let context: SellMobileRouteContext | undefined;

  beforeEach(async () => {
    context = createSellMobileRouteContext();
    vi.stubEnv("SELL_MOBILE_NUMERIC_VALUATION_ENABLED", "true");
    await enableSellMobileJourney(context);
  });

  afterEach(async () => {
    try {
      await cleanupRouteContext(context);
    } finally {
      context = undefined;
      vi.unstubAllEnvs();
    }
  });

  it("allows admins to create valid priced offers and rejects invalid amounts, expiry, and request states", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const admins = await createAdminPair(context);
    await createApprovedPricing(context, admins);
    const newRequest = await createRequestFixture(context);

    const invalidAmount = await createOffer(
      context,
      newRequest.request,
      admins,
      new Date(Date.now() + 10 * 60 * 1000),
      { amountInPaise: -1 },
    );
    expect(invalidAmount.status).toBe(400);
    expect(invalidAmount.body.error.code).toBe("VALIDATION_ERROR");

    const invalidExpiry = await createOffer(
      context,
      newRequest.request,
      admins,
      new Date(Date.now() - 1_000),
    );
    expect(invalidExpiry.status).toBe(400);
    expect(invalidExpiry.body.error.code).toBe("INVALID_OFFER_EXPIRY");

    const invalidState = await createOffer(
      context,
      newRequest.request,
      admins,
      new Date(Date.now() + 10 * 60 * 1000),
    );
    expect(invalidState.status).toBe(409);
    expect(invalidState.body.error.code).toBe("INVALID_REQUEST_STATE");
    expect(await prisma.sellMobileRequestOffer.count({
      where: { requestId: newRequest.request.id },
    })).toBe(0);
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: newRequest.request.id },
      select: { status: true },
    })).toMatchObject({ status: "NEW" });

    const staff = await context.factory.createStaff();
    const staffCookie = await cookieFor(context, staff);
    const offerable = await createInspectedRequest(
      context,
      admins.creator,
      admins.creatorCookie,
    );
    const staffAttempt = await context.api
      .post(`/admin/requests/${offerable.request.id}/offers`)
      .set("Cookie", staffCookie)
      .send({ expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString() });
    expect(staffAttempt.status).toBe(403);

    const expiry = new Date(Date.now() + 20 * 60 * 1000);
    const created = await createOffer(context, offerable.request, admins, expiry);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({
      requestId: offerable.request.id,
      revision: 1,
      status: "PENDING",
      estimatedResaleInPaise: 100_000,
      amountInPaise: 89_700,
    });
    expect(new Date(created.body.data.expiresAt).getTime()).toBe(expiry.getTime());

    const persistedOffer = await prisma.sellMobileRequestOffer.findUnique({
      where: { id: created.body.data.id },
    });
    expect(persistedOffer).toMatchObject({
      requestId: offerable.request.id,
      revision: 1,
      status: "PENDING",
      estimatedResaleInPaise: 100_000,
      amountInPaise: 89_700,
      expiresAt: expiry,
    });
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: offerable.request.id },
      select: { status: true },
    })).toMatchObject({ status: "OFFERED" });
    expect(await prisma.sellMobileRequestStatusHistory.count({
      where: { requestId: offerable.request.id, fromStatus: "INSPECTION_PENDING", toStatus: "OFFERED" },
    })).toBe(1);
  });

  it("accepts and rejects offers only for their customer and refuses duplicate decisions", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const admins = await createAdminPair(context);
    await createApprovedPricing(context, admins);
    const first = await createInspectedRequest(context, admins.creator, admins.creatorCookie);
    const second = await createInspectedRequest(context, admins.creator, admins.creatorCookie);
    const firstOffer = await createOffer(context, first.request, admins);
    const secondOffer = await createOffer(context, second.request, admins);
    expect(firstOffer.status).toBe(201);
    expect(secondOffer.status).toBe(201);

    const otherCustomer = await context.factory.createCustomer();
    const otherCustomerCookie = await cookieFor(context, otherCustomer);
    const staff = await context.factory.createStaff();
    const staffCookie = await cookieFor(context, staff);
    const firstOfferId = firstOffer.body.data.id as string;
    const secondOfferId = secondOffer.body.data.id as string;

    const crossCustomer = await context.api
      .post(`/requests/${first.request.id}/offers/${firstOfferId}/respond`)
      .set("Cookie", otherCustomerCookie)
      .send({ decision: "ACCEPTED" });
    expect(crossCustomer.status).toBe(404);
    expect(crossCustomer.body.error.code).toBe("OFFER_NOT_FOUND");

    const staffDecision = await context.api
      .post(`/requests/${first.request.id}/offers/${firstOfferId}/respond`)
      .set("Cookie", staffCookie)
      .send({ decision: "ACCEPTED" });
    expect(staffDecision.status).toBe(403);
    expect((await context.api
      .post(`/requests/${first.request.id}/offers/${firstOfferId}/respond`)
      .send({ decision: "ACCEPTED" })).status).toBe(401);

    const accepted = await context.api
      .post(`/requests/${first.request.id}/offers/${firstOfferId}/respond`)
      .set("Cookie", first.customerCookie)
      .send({ decision: "ACCEPTED" });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data).toMatchObject({
      id: firstOfferId,
      status: "ACCEPTED",
      requestStatus: "ACCEPTED",
    });
    const duplicateDecision = await context.api
      .post(`/requests/${first.request.id}/offers/${firstOfferId}/respond`)
      .set("Cookie", first.customerCookie)
      .send({ decision: "REJECTED" });
    expect(duplicateDecision.status).toBe(409);
    expect(duplicateDecision.body.error.code).toBe("OFFER_ALREADY_RESPONDED");

    const rejected = await context.api
      .post(`/requests/${second.request.id}/offers/${secondOfferId}/respond`)
      .set("Cookie", second.customerCookie)
      .send({ decision: "REJECTED" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data).toMatchObject({
      id: secondOfferId,
      status: "REJECTED",
      requestStatus: "DECLINED",
    });
    await registerNewStatusHistories(context, first.request);
    await registerNewStatusHistories(context, second.request);

    expect(await prisma.sellMobileRequestOffer.findUnique({
      where: { id: firstOfferId },
      select: { status: true, respondedAt: true },
    })).toMatchObject({ status: "ACCEPTED", respondedAt: expect.any(Date) });
    expect(await prisma.sellMobileRequestOffer.findUnique({
      where: { id: secondOfferId },
      select: { status: true, respondedAt: true },
    })).toMatchObject({ status: "REJECTED", respondedAt: expect.any(Date) });
    expect(await prisma.sellMobileRequest.findMany({
      where: { id: { in: [first.request.id, second.request.id] } },
      select: { id: true, status: true },
    })).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: first.request.id, status: "ACCEPTED" }),
      expect.objectContaining({ id: second.request.id, status: "DECLINED" }),
    ]));
  });

  it("persists expiry and prevents expired offers from being accepted or revived", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const admins = await createAdminPair(context);
    await createApprovedPricing(context, admins);
    const fixture = await createInspectedRequest(context, admins.creator, admins.creatorCookie);
    const created = await createOffer(context, fixture.request, admins);
    expect(created.status).toBe(201);
    const offerId = created.body.data.id as string;
    const expiry = new Date(Date.now() - 1_000);
    await prisma.sellMobileRequestOffer.update({
      where: { id: offerId },
      data: { expiresAt: expiry },
    });

    const expiredDecision = await context.api
      .post(`/requests/${fixture.request.id}/offers/${offerId}/respond`)
      .set("Cookie", fixture.customerCookie)
      .send({ decision: "ACCEPTED" });
    expect(expiredDecision.status).toBe(410);
    expect(expiredDecision.body.error.code).toBe("OFFER_EXPIRED");

    const persistedOffer = await prisma.sellMobileRequestOffer.findUnique({
      where: { id: offerId },
      select: { status: true, expiresAt: true, respondedAt: true },
    });
    expect(persistedOffer).toMatchObject({
      status: "EXPIRED",
      expiresAt: expiry,
      respondedAt: null,
    });
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: fixture.request.id },
      select: { status: true },
    })).toMatchObject({ status: "OFFERED" });

    const replay = await context.api
      .post(`/requests/${fixture.request.id}/offers/${offerId}/respond`)
      .set("Cookie", fixture.customerCookie)
      .send({ decision: "REJECTED" });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("OFFER_ALREADY_RESPONDED");
    expect(await prisma.sellMobileRequestStatusHistory.count({
      where: { requestId: fixture.request.id, fromStatus: "OFFERED" },
    })).toBe(0);
  });

  it("serializes concurrent duplicate offer creation with one pending revision and consistent request history", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const admins = await createAdminPair(context);
    await createApprovedPricing(context, admins);
    const fixture = await createInspectedRequest(context, admins.creator, admins.creatorCookie);
    const expiries = [
      new Date(Date.now() + 20 * 60 * 1000),
      new Date(Date.now() + 25 * 60 * 1000),
    ];
    const responses = await Promise.all(expiries.map(async expiresAt => {
      const response = await context!.api
        .post(`/admin/requests/${fixture.request.id}/offers`)
        .set("Cookie", admins.creatorCookie)
        .send({ expiresAt: expiresAt.toISOString() });
      if (response.status === 201) {
        registerOffer(context!, fixture.request, admins.creator, response.body.data.id);
      }
      return response;
    }));

    expect(responses.some(response => response.status === 201)).toBe(true);
    const outcomes = responses.map(response =>
      `${response.status}:${response.body?.error?.code ?? "none"}`,
    );
    expect(responses.every(response => [201, 409].includes(response.status)), outcomes.join(", ")).toBe(true);
    await registerNewStatusHistories(context, fixture.request);

    const offers = await prisma.sellMobileRequestOffer.findMany({
      where: { requestId: fixture.request.id },
      orderBy: { revision: "asc" },
    });
    expect(offers.length).toBe(responses.filter(response => response.status === 201).length);
    expect(offers.filter(offer => offer.status === "PENDING")).toHaveLength(1);
    expect(offers.filter(offer => offer.status === "SUPERSEDED").length).toBe(offers.length - 1);
    expect(offers.map(offer => offer.revision)).toEqual(
      Array.from({ length: offers.length }, (_, index) => index + 1),
    );
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: fixture.request.id },
      select: { status: true },
    })).toMatchObject({ status: "OFFERED" });
    expect(await prisma.sellMobileRequestStatusHistory.count({
      where: { requestId: fixture.request.id, fromStatus: "INSPECTION_PENDING", toStatus: "OFFERED" },
    })).toBe(1);
  });

  it("allows exactly one concurrent customer decision and keeps offer, request, and history consistent", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const admins = await createAdminPair(context);
    await createApprovedPricing(context, admins);
    const fixture = await createInspectedRequest(context, admins.creator, admins.creatorCookie);
    const created = await createOffer(context, fixture.request, admins);
    expect(created.status).toBe(201);
    const offerId = created.body.data.id as string;

    const responses = await Promise.all((["ACCEPTED", "REJECTED"] as const).map(decision =>
      context!.api
        .post(`/requests/${fixture.request.id}/offers/${offerId}/respond`)
        .set("Cookie", fixture.customerCookie)
        .send({ decision }),
    ));
    expect(responses.filter(response => response.status === 200)).toHaveLength(1);
    expect(responses.filter(response => response.status === 409)).toHaveLength(1);

    const persistedOffer = await prisma.sellMobileRequestOffer.findUnique({
      where: { id: offerId },
      select: { status: true, respondedAt: true },
    });
    const persistedRequest = await prisma.sellMobileRequest.findUnique({
      where: { id: fixture.request.id },
      select: { status: true },
    });
    expect(persistedOffer?.respondedAt).toBeInstanceOf(Date);
    expect(
      (persistedOffer?.status === "ACCEPTED" && persistedRequest?.status === "ACCEPTED") ||
      (persistedOffer?.status === "REJECTED" && persistedRequest?.status === "DECLINED"),
    ).toBe(true);
    await registerNewStatusHistories(context, fixture.request);
    expect(await prisma.sellMobileRequestStatusHistory.count({
      where: {
        requestId: fixture.request.id,
        fromStatus: "OFFERED",
        toStatus: { in: ["ACCEPTED", "DECLINED"] },
      },
    })).toBe(1);
  });

  it("requires an accepted offer for handover, authorizes the assigned staff, and prevents duplicate completion", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    vi.stubEnv("SELL_MOBILE_IMEI_HMAC_SECRET", "phase7f-handover-test-secret-0123456789");
    const admins = await createAdminPair(context);
    await createApprovedPricing(context, admins);
    const staff = await context.factory.createStaff();
    const staffCookie = await cookieFor(context, staff);
    const otherStaff = await context.factory.createStaff();
    const otherStaffCookie = await cookieFor(context, otherStaff);
    const fixture = await createInspectedRequest(
      context,
      staff,
      staffCookie,
      staff,
    );

    const premature = await context.api
      .post(`/admin/requests/${fixture.request.id}/handover`)
      .set("Cookie", staffCookie)
      .send({ imei: "490154203237518", deviceReceived: true });
    expect(premature.status).toBe(409);
    expect(premature.body.error.code).toBe("INVALID_REQUEST_STATE");

    const createdOffer = await createOffer(context, fixture.request, admins);
    expect(createdOffer.status).toBe(201);
    const offerId = createdOffer.body.data.id as string;
    const accepted = await context.api
      .post(`/requests/${fixture.request.id}/offers/${offerId}/respond`)
      .set("Cookie", fixture.customerCookie)
      .send({ decision: "ACCEPTED" });
    expect(accepted.status).toBe(200);
    await registerNewStatusHistories(context, fixture.request);

    const otherStaffAttempt = await context.api
      .post(`/admin/requests/${fixture.request.id}/handover`)
      .set("Cookie", otherStaffCookie)
      .send({ imei: "490154203237518", deviceReceived: true });
    expect(otherStaffAttempt.status).toBe(403);
    const customerAttempt = await context.api
      .post(`/admin/requests/${fixture.request.id}/handover`)
      .set("Cookie", fixture.customerCookie)
      .send({ imei: "490154203237518", deviceReceived: true });
    expect(customerAttempt.status).toBe(403);
    const invalidImei = await context.api
      .post(`/admin/requests/${fixture.request.id}/handover`)
      .set("Cookie", staffCookie)
      .send({ imei: "123456789012345", deviceReceived: true });
    expect(invalidImei.status).toBe(400);
    expect(invalidImei.body.error.code).toBe("INVALID_IMEI");

    const handoverResponse = await context.api
      .post(`/admin/requests/${fixture.request.id}/handover`)
      .set("Cookie", staffCookie)
      .send({ imei: "490154203237518", deviceReceived: true });
    expect(handoverResponse.status).toBe(201);
    const handoverId = handoverResponse.body.data.id as string;
    const handover = context.registry.register("sellMobileHandover", handoverId, [
      fixture.request,
      staff,
    ]);
    expect(await prisma.sellMobileHandover.findUnique({
      where: { id: handover.id },
      select: { requestId: true, recordedById: true, imeiHash: true, imeiLast4: true, deviceReceived: true },
    })).toMatchObject({
      requestId: fixture.request.id,
      recordedById: staff.id,
      imeiHash: expect.stringMatching(/^[a-f0-9]{64}$/),
      imeiLast4: "7518",
      deviceReceived: true,
    });
    expect(await prisma.sellMobileRequest.findUnique({
      where: { id: fixture.request.id },
      select: { status: true },
    })).toMatchObject({ status: "PURCHASED" });
    await registerNewStatusHistories(context, fixture.request);

    const repeated = await context.api
      .post(`/admin/requests/${fixture.request.id}/handover`)
      .set("Cookie", staffCookie)
      .send({ imei: "490154203237518", deviceReceived: true });
    expect(repeated.status).toBe(409);
    expect(repeated.body.error.code).toBe("INVALID_REQUEST_STATE");
    expect(await prisma.sellMobileHandover.count({
      where: { requestId: fixture.request.id },
    })).toBe(1);
    expect(await prisma.sellMobileRequestStatusHistory.count({
      where: { requestId: fixture.request.id, fromStatus: "ACCEPTED", toStatus: "PURCHASED" },
    })).toBe(1);
  });
});
