import { randomBytes } from "node:crypto";
import express from "express";
import type { ErrorRequestHandler } from "express";
import request from "supertest";
import { vi } from "vitest";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { sellMobileRouter } from "../router.js";
import {
  cleanupSellMobileFixtures,
  createSellMobileFixtureCleanupDatabase,
} from "./cleanup.js";
import {
  SellMobileFixtureFactory,
  SellMobileFixtureRegistry,
  type SellMobileCatalogFixtures,
  type SellMobileFixtureReference,
  type SellMobileServiceabilityPinFixture,
} from "./fixtures.js";

const testApp = express();
testApp.set("trust proxy", 1);
testApp.use(express.json());
testApp.use("/sell-mobile", sellMobileRouter);

export const sellMobileTestHostValidationErrorHandler: ErrorRequestHandler = (
  error,
  _request,
  response,
  next,
) => {
  if (error instanceof z.ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Please check the submitted details.",
        details: error.flatten().fieldErrors,
      },
    });
    return;
  }
  next(error);
};
testApp.use(sellMobileTestHostValidationErrorHandler);

let clientSequence = 0;

type SellMobileReadinessFixtures = Readonly<{
  catalog: SellMobileCatalogFixtures;
  serviceability: SellMobileServiceabilityPinFixture;
}>;

export function createSellMobileRouteContext() {
  const registry = new SellMobileFixtureRegistry();
  const factory = new SellMobileFixtureFactory(prisma, registry);
  clientSequence = (clientSequence % 200) + 1;
  const clientIp = `198.51.100.${clientSequence}`;

  return {
    registry,
    factory,
    clientIp,
    secret: "",
    readinessFixtures: undefined as SellMobileReadinessFixtures | undefined,
    api: {
      get: (path: string) =>
        request(testApp).get(`/sell-mobile${path}`).set("X-Forwarded-For", clientIp),
      post: (path: string) =>
        request(testApp).post(`/sell-mobile${path}`).set("X-Forwarded-For", clientIp),
      patch: (path: string) =>
        request(testApp).patch(`/sell-mobile${path}`).set("X-Forwarded-For", clientIp),
    },
  };
}

export type SellMobileRouteContext = ReturnType<typeof createSellMobileRouteContext>;

export async function enableSellMobileJourney(context: SellMobileRouteContext) {
  context.secret = randomBytes(32).toString("hex");
  vi.stubEnv("SELL_MOBILE_OTP_HMAC_SECRET", context.secret);

  const catalog = await context.factory.createCatalog();
  const serviceability = await context.factory.createServiceabilityPin(catalog.city);
  context.readinessFixtures = { catalog, serviceability };
  await context.factory.createFeatureState();
  const admin = await context.factory.createAdmin();
  const adminSession = await context.factory.createSession(admin);
  const response = await context.api
    .patch("/admin/feature-state")
    .set("Cookie", `mobiedoor_session=${adminSession.token}`)
    .send({ customerJourneyEnabled: true });

  if (response.status !== 200 || response.body?.data?.customerJourneyEnabled !== true) {
    throw new Error("The isolated Sell Mobile feature-state fixture could not be enabled.");
  }
}

export async function cleanupRouteContext(context: SellMobileRouteContext | undefined) {
  if (!context) return;
  await cleanupSellMobileFixtures(
    createSellMobileFixtureCleanupDatabase(prisma),
    context.registry,
  );
}

export async function registerIssuedVerification(
  context: SellMobileRouteContext,
  user: SellMobileFixtureReference<"user">,
  id: unknown,
) {
  if (typeof id !== "string" || !id) {
    throw new Error("The successful OTP issuance response did not contain a verification ID.");
  }
  return context.registry.register("sellMobilePhoneVerification", id, [user]);
}

export async function registerCreatedRequest(
  context: SellMobileRouteContext,
  id: unknown,
  dependencies: readonly SellMobileFixtureReference[],
) {
  if (typeof id !== "string" || !id) {
    throw new Error("The successful request response did not contain a request ID.");
  }

  const requestReference = context.registry.register(
    "sellMobileRequest",
    id,
    dependencies,
  );
  const histories = await prisma.sellMobileRequestStatusHistory.findMany({
    where: { requestId: id },
    select: { id: true, actorId: true },
  });
  for (const history of histories) {
    const actor = dependencies.find(
      reference => reference.model === "user" && reference.id === history.actorId,
    );
    if (!actor) {
      throw new Error("A created request history row has an unregistered actor.");
    }
    context.registry.register(
      "sellMobileRequestStatusHistory",
      history.id,
      [requestReference, actor],
    );
  }
  return requestReference;
}

export function customerCookie(token: string) {
  return `mobiedoor_session=${token}`;
}

export function nextSyntheticPhone(context: SellMobileRouteContext) {
  return `+919${String(context.registry.nextSequence()).padStart(9, "0")}`;
}
