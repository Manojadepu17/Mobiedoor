import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../../lib/prisma.js";
import {
  cleanupRouteContext,
  createSellMobileRouteContext,
  customerCookie,
  enableSellMobileJourney,
  nextSyntheticPhone,
  registerCreatedRequest,
  registerIssuedVerification,
  type SellMobileRouteContext,
} from "./route-test-support.js";
import { inMemorySellMobileTestState } from "./setup.js";

describe("Sell Mobile phone verification routes", () => {
  let context: SellMobileRouteContext | undefined;

  beforeEach(async () => {
    context = createSellMobileRouteContext();
    inMemorySellMobileTestState.verificationCodes.clear();
    inMemorySellMobileTestState.smsFailuresRemaining = 0;
    await enableSellMobileJourney(context);
  });

  afterEach(async () => {
    try {
      await cleanupRouteContext(context);
    } finally {
      inMemorySellMobileTestState.verificationCodes.clear();
      inMemorySellMobileTestState.smsFailuresRemaining = 0;
      context = undefined;
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
    }
  });

  async function createCustomer() {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const user = await context.factory.createCustomer();
    const session = await context.factory.createSession(user);
    return { user, session, cookie: customerCookie(session.token) };
  }

  async function issueVerification(userId: string, phoneNumber: string, cookie: string) {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const response = await context.api
      .post("/phone-verifications")
      .set("Cookie", cookie)
      .send({ phoneNumber });
    if (response.status === 201) {
      await registerIssuedVerification(context, { runId: context.registry.runId, model: "user", id: userId }, response.body.data.id);
    }
    return response;
  }

  function capturedCode(phoneNumber: string) {
    const code = inMemorySellMobileTestState.verificationCodes.get(phoneNumber);
    if (!code) throw new Error("The in-memory SMS provider did not capture a verification code.");
    return code;
  }

  async function registerFailedDeliveryRows(userId: string, phoneNumber: string) {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const rows = await prisma.sellMobilePhoneVerification.findMany({
      where: { userId, phoneNumber },
      select: { id: true },
    });
    for (const row of rows) {
      context.registry.register("sellMobilePhoneVerification", row.id, [
        { runId: context.registry.runId, model: "user", id: userId },
      ]);
    }
    return rows;
  }

  it("issues OTPs for an authenticated customer and confirms the correct code", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    expect(issued.status).toBe(201);
    expect(issued.body.data.status).toBe("PENDING");
    const code = capturedCode(phoneNumber);

    const confirmed = await context.api
      .post(`/phone-verifications/${issued.body.data.id}/confirm`)
      .set("Cookie", customer.cookie)
      .send({ code });
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.data.status).toBe("VERIFIED");
    expect(await prisma.sellMobilePhoneVerification.findUnique({
      where: { id: issued.body.data.id },
      select: { userId: true, phoneNumber: true, status: true, verifiedAt: true },
    })).toMatchObject({
      userId: customer.user.id,
      phoneNumber,
      status: "VERIFIED",
    });
  });

  it("rejects an incorrect code and increments the persisted attempt count", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const code = capturedCode(phoneNumber);
    const wrongCode = code === "000000" ? "000001" : "000000";

    const rejected = await context.api
      .post(`/phone-verifications/${issued.body.data.id}/confirm`)
      .set("Cookie", customer.cookie)
      .send({ code: wrongCode });
    expect(rejected.status).toBe(400);
    expect(rejected.body.error.code).toBe("INVALID_VERIFICATION_CODE");
    expect(await prisma.sellMobilePhoneVerification.findUnique({
      where: { id: issued.body.data.id },
      select: { attempts: true, status: true },
    })).toEqual({ attempts: 1, status: "PENDING" });
  });

  it("locks a verification after the maximum number of incorrect attempts", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const code = capturedCode(phoneNumber);
    const wrongCode = code === "000000" ? "000001" : "000000";

    const attempts = [];
    for (let attempt = 0; attempt < 5; attempt += 1) {
      attempts.push(await context.api
        .post(`/phone-verifications/${issued.body.data.id}/confirm`)
        .set("Cookie", customer.cookie)
        .send({ code: wrongCode }));
    }

    expect(attempts.every(response => response.status === 400)).toBe(true);
    expect(await prisma.sellMobilePhoneVerification.findUnique({
      where: { id: issued.body.data.id },
      select: { attempts: true, status: true },
    })).toEqual({ attempts: 5, status: "LOCKED" });
  });

  it("expires an OTP that is past its stored expiry time", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const code = capturedCode(phoneNumber);
    await prisma.sellMobilePhoneVerification.update({
      where: { id: issued.body.data.id },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const expired = await context.api
      .post(`/phone-verifications/${issued.body.data.id}/confirm`)
      .set("Cookie", customer.cookie)
      .send({ code });
    expect(expired.status).toBe(410);
    expect(expired.body.error.code).toBe("PHONE_VERIFICATION_EXPIRED");
    expect(await prisma.sellMobilePhoneVerification.findUnique({
      where: { id: issued.body.data.id },
      select: { status: true },
    })).toEqual({ status: "EXPIRED" });
  });

  it("rejects replay after a successful one-time verification", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const code = capturedCode(phoneNumber);
    const confirmation = () => context!.api
      .post(`/phone-verifications/${issued.body.data.id}/confirm`)
      .set("Cookie", customer.cookie)
      .send({ code });

    expect((await confirmation()).status).toBe(200);
    const replay = await confirmation();
    expect(replay.status).toBe(410);
    expect(replay.body.error.code).toBe("PHONE_VERIFICATION_EXPIRED");
  });

  it("consumes a verified phone record on request creation and refuses reuse", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const readinessFixtures = context.readinessFixtures;
    if (!readinessFixtures) throw new Error("Sell Mobile readiness fixtures are not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const code = capturedCode(phoneNumber);
    const confirmed = await context.api
      .post(`/phone-verifications/${issued.body.data.id}/confirm`)
      .set("Cookie", customer.cookie)
      .send({ code });
    expect(confirmed.status).toBe(200);

    const { catalog, serviceability } = readinessFixtures;
    const valuation = await context.factory.createValuation(catalog);
    const body = {
      quoteId: valuation.quote.id,
      customerName: "Synthetic OTP Customer",
      phoneNumber,
      email: "otp-customer@example.test",
      phoneVerificationId: issued.body.data.id,
      cityId: catalog.city.id,
      pinCode: serviceability.pinCode,
      addressLine1: "14 Synthetic OTP Road",
      pickupDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      pickupSlot: "10:00-12:00",
      consent: true,
    };
    const dependencies = [
      valuation.quote,
      catalog.city,
      customer.user,
      { runId: context.registry.runId, model: "sellMobilePhoneVerification" as const, id: issued.body.data.id },
      serviceability.pin,
    ];
    const created = await context.api
      .post("/requests")
      .set("Cookie", customer.cookie)
      .set("Idempotency-Key", `${context.registry.runId}-otp-request`)
      .send(body);
    expect(created.status).toBe(201);
    await registerCreatedRequest(context, created.body.data.id, dependencies);

    const reused = await context.api
      .post("/requests")
      .set("Cookie", customer.cookie)
      .set("Idempotency-Key", `${context.registry.runId}-otp-request-again`)
      .send(body);
    expect(reused.status).toBe(400);
    expect(reused.body.error.code).toBe("PHONE_NOT_VERIFIED");
    expect(await prisma.sellMobileRequest.count({
      where: { phoneVerificationId: issued.body.data.id },
    })).toBe(1);
  });

  it("throttles resend attempts and creates no second verification row", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const first = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const second = await issueVerification(customer.user.id, phoneNumber, customer.cookie);

    expect(first.status).toBe(201);
    expect(second.status).toBe(429);
    expect(second.body.error.code).toBe("PHONE_VERIFICATION_RATE_LIMITED");
    expect(await prisma.sellMobilePhoneVerification.count({
      where: { userId: customer.user.id, phoneNumber },
    })).toBe(1);
  });

  it("allows at most one concurrent correct verification attempt to succeed", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const code = capturedCode(phoneNumber);
    const responses = await Promise.all([1, 2].map(() =>
      context!.api
        .post(`/phone-verifications/${issued.body.data.id}/confirm`)
        .set("Cookie", customer.cookie)
        .send({ code }),
    ));

    expect(responses.filter(response => response.status === 200)).toHaveLength(1);
    expect(responses.every(response => response.status !== 200 || response.body.data.status === "VERIFIED")).toBe(true);
    expect(await prisma.sellMobilePhoneVerification.findUnique({
      where: { id: issued.body.data.id },
      select: { status: true },
    })).toEqual({ status: "VERIFIED" });
  });

  it("serializes concurrent issuance and sends only one code within the resend window", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const responses = await Promise.all([
      issueVerification(customer.user.id, phoneNumber, customer.cookie),
      issueVerification(customer.user.id, phoneNumber, customer.cookie),
    ]);

    expect(responses.map(response => response.status).sort()).toEqual([201, 429]);
    expect(await prisma.sellMobilePhoneVerification.count({
      where: { userId: customer.user.id, phoneNumber },
    })).toBe(1);
  });

  it("expires the persisted OTP when the in-memory SMS provider fails", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    inMemorySellMobileTestState.smsFailuresRemaining = 1;
    const failed = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
    const rows = await registerFailedDeliveryRows(customer.user.id, phoneNumber);

    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe("PHONE_VERIFICATION_DELIVERY_FAILED");
    expect(rows).toHaveLength(1);
    expect(await prisma.sellMobilePhoneVerification.findUnique({
      where: { id: rows[0].id },
      select: { status: true },
    })).toEqual({ status: "EXPIRED" });
    const unusable = await context.api
      .post(`/phone-verifications/${rows[0].id}/confirm`)
      .set("Cookie", customer.cookie)
      .send({ code: "123456" });
    expect(unusable.status).toBe(410);
  });

  it("does not emit the OTP or HMAC secret to console output", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const customer = await createCustomer();
    const phoneNumber = nextSyntheticPhone(context);
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "info").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
    ];

    try {
      const issued = await issueVerification(customer.user.id, phoneNumber, customer.cookie);
      expect(issued.status).toBe(201);
      const code = capturedCode(phoneNumber);
      const confirmed = await context.api
        .post(`/phone-verifications/${issued.body.data.id}/confirm`)
        .set("Cookie", customer.cookie)
        .send({ code });
      expect(confirmed.status).toBe(200);

      const consoleOutput = spies
        .flatMap(spy => spy.mock.calls.flat())
        .map(value => String(value))
        .join("\n");
      expect(consoleOutput.includes(code)).toBe(false);
      expect(consoleOutput.includes(context.secret)).toBe(false);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  });

  it("rejects OTP issuance without an authenticated customer session", async () => {
    if (!context) throw new Error("Sell Mobile test context is not initialized.");
    const response = await context.api
      .post("/phone-verifications")
      .send({ phoneNumber: nextSyntheticPhone(context) });
    expect(response.status).toBe(401);
  });
});
