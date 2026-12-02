import { Router, type ErrorRequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { fileTypeFromBuffer } from "file-type";
import { imageSize } from "image-size";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import {
  requireSellMobileAdmin,
  requireSellMobileCustomer,
  requireSellMobileJourney,
  requireSellMobileStaff,
  getSellMobileFeatureState,
} from "./authorization.js";
import * as catalog from "./catalog-service.js";
import { asyncRoute, SellMobileError } from "./errors.js";
import {
  adminRequestListSchema,
  approvalSchema,
  assignmentSchema,
  brandCreateSchema,
  brandUpdateSchema,
  cityCreateSchema,
  cityUpdateSchema,
  featureStateUpdateSchema,
  handoverSchema,
  inspectionSchema,
  idempotencyKeySchema,
  marketObservationCreateSchema,
  modelCreateSchema,
  modelUpdateSchema,
  offerCreateSchema,
  offerResponseSchema,
  paymentCreateSchema,
  phoneVerificationConfirmSchema,
  phoneVerificationCreateSchema,
  pricingPolicySchema,
  questionnaireCreateSchema,
  quoteCreateSchema,
  recordIdParamSchema,
  searchSchema,
  modelSearchSchema,
  serviceabilityAdminCreateSchema,
  serviceabilityAdminQuerySchema,
  serviceabilityAdminUpdateSchema,
  serviceabilityPinCreateSchema,
  serviceabilityPinUpdateSchema,
  serviceabilitySchema,
  sellingRequestCreateSchema,
  variantCreateSchema,
  variantUpdateSchema,
} from "./schemas.js";
import { createManualQuote } from "./quote-service.js";
import { createSellingRequest } from "./request-service.js";
import * as lifecycle from "./lifecycle-service.js";
import { getSellMobileEvidenceStorageProvider } from "./provider-adapters.js";

export const sellMobileRouter = Router();

const publicReadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many Sell Mobile requests. Please try again later." } },
});
const publicMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many submissions. Please try again later." } },
});
const adminMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMITED", message: "Too many Sell Mobile changes. Please try again later." } },
});
const questionnaireQuerySchema = z.object({
  variantId: z.string().trim().min(1).max(191),
}).strict();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } });

sellMobileRouter.get("/state", publicReadLimiter, asyncRoute(async (_request, response) => {
  response.json({ data: await getSellMobileFeatureState() });
}));

sellMobileRouter.get("/brands", publicReadLimiter, requireSellMobileJourney, asyncRoute(async (request, response) => {
  const query = searchSchema.parse(request.query);
  response.json({ data: await catalog.listBrands(query.search) });
}));

sellMobileRouter.get("/brands/:brandId/models", publicReadLimiter, requireSellMobileJourney, asyncRoute(async (request, response) => {
  const brandId = recordIdParamSchema.shape.id.parse(request.params.brandId);
  const query = modelSearchSchema.parse(request.query);
  response.json({ data: await catalog.listModels(brandId, query.search, query.offset, query.limit) });
}));

sellMobileRouter.get("/models/:modelId/variants", publicReadLimiter, requireSellMobileJourney, asyncRoute(async (request, response) => {
  const modelId = recordIdParamSchema.shape.id.parse(request.params.modelId);
  response.json({ data: await catalog.listVariants(modelId) });
}));

sellMobileRouter.get("/cities", publicReadLimiter, requireSellMobileJourney, asyncRoute(async (request, response) => {
  const query = searchSchema.parse(request.query);
  response.json({ data: await catalog.listCities(query.search) });
}));

sellMobileRouter.get("/questionnaires", publicReadLimiter, requireSellMobileJourney, asyncRoute(async (request, response) => {
  const query = questionnaireQuerySchema.parse(request.query);
  response.json({ data: await catalog.getPublishedQuestionnaire(query.variantId) });
}));

sellMobileRouter.post("/quotes", publicMutationLimiter, requireSellMobileJourney, asyncRoute(async (request, response) => {
  const input = quoteCreateSchema.parse(request.body);
  const quote = await createManualQuote(input);
  response.status(201).json({ data: quote });
}));

sellMobileRouter.post("/serviceability", publicReadLimiter, requireSellMobileJourney, asyncRoute(async (request, response) => {
  const input = serviceabilitySchema.parse(request.body);
  response.json({ data: await lifecycle.checkServiceability(input.cityId, input.pinCode) });
}));

sellMobileRouter.post("/phone-verifications", publicMutationLimiter, requireSellMobileJourney, ...requireSellMobileCustomer, asyncRoute(async (request, response) => {
  const input = phoneVerificationCreateSchema.parse(request.body);
  response.status(201).json({ data: await lifecycle.createPhoneVerification(request.user!.id, input.phoneNumber) });
}));

sellMobileRouter.post("/phone-verifications/:id/confirm", publicMutationLimiter, requireSellMobileJourney, ...requireSellMobileCustomer, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = phoneVerificationConfirmSchema.parse(request.body);
  response.json({ data: await lifecycle.confirmPhoneVerification(request.user!.id, id, input.code) });
}));

sellMobileRouter.get("/requests/mine", publicReadLimiter, ...requireSellMobileCustomer, asyncRoute(async (request, response) => {
  response.json({ data: await lifecycle.listCustomerRequests(request.user!.id) });
}));

sellMobileRouter.get("/requests/:id", publicReadLimiter, ...requireSellMobileCustomer, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  response.json({ data: await lifecycle.getCustomerRequest(request.user!.id, id) });
}));

sellMobileRouter.post("/requests", publicMutationLimiter, requireSellMobileJourney, ...requireSellMobileCustomer, asyncRoute(async (request, response) => {
  const input = sellingRequestCreateSchema.parse(request.body);
  const idempotencyKey = idempotencyKeySchema.parse(request.get("Idempotency-Key"));
  const result = await createSellingRequest(input, idempotencyKey, request.user!.id);
  response.status(result.duplicate ? 200 : 201).json({
    data: result.request,
    message: "Your Sell Mobile pickup request has been received.",
  });
}));

// Request servicing is available to staff, but users can only see/work their assignments.
sellMobileRouter.get("/admin/requests", ...requireSellMobileStaff, asyncRoute(async (request, response) => {
  const query = adminRequestListSchema.parse(request.query);
  response.json({ data: await lifecycle.listAdminRequests(request.user!, query.status) });
}));

sellMobileRouter.get("/admin/requests/:id", ...requireSellMobileStaff, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  response.json({ data: await lifecycle.getAdminRequest(request.user!, id) });
}));

sellMobileRouter.patch("/admin/requests/:id/assignment", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = assignmentSchema.parse(request.body);
  response.json({ data: await lifecycle.assignRequest(request.user!, id, input.assigneeId) });
}));

sellMobileRouter.post("/admin/requests/:id/inspection", adminMutationLimiter, ...requireSellMobileStaff, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = inspectionSchema.parse(request.body);
  const inspection = await lifecycle.recordInspection(request.user!, id, input);
  response.status(201).json({
    data: {
      ...inspection,
      evidence: inspection.evidence.map(({ id: evidenceId, kind, createdAt }) => ({ id: evidenceId, kind, createdAt })),
    },
  });
}));

sellMobileRouter.post("/admin/requests/:id/offers", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = offerCreateSchema.parse(request.body);
  response.status(201).json({ data: await lifecycle.createRevisedOffer(request.user!, id, new Date(input.expiresAt)) });
}));

sellMobileRouter.post("/requests/:id/offers/:offerId/respond", publicMutationLimiter, ...requireSellMobileCustomer, asyncRoute(async (request, response) => {
  const { id, offerId } = z.object({ id: z.string().trim().min(1).max(191), offerId: z.string().trim().min(1).max(191) }).strict().parse(request.params);
  const input = offerResponseSchema.parse(request.body);
  response.json({ data: await lifecycle.respondToOffer(request.user!.id, id, offerId, input.decision) });
}));

sellMobileRouter.post("/admin/requests/:id/handover", adminMutationLimiter, ...requireSellMobileStaff, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = handoverSchema.parse(request.body);
  response.status(201).json({ data: await lifecycle.recordHandover(request.user!, id, input.imei, input.deviceReceived) });
}));

sellMobileRouter.post("/admin/requests/:id/payments", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = paymentCreateSchema.parse(request.body);
  response.status(201).json({ data: await lifecycle.recordAdminPayment(request.user!, id, input) });
}));

sellMobileRouter.get("/admin/cities/:cityId/serviceability-pins", ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const cityId = recordIdParamSchema.parse({ id: request.params.cityId }).id;
  response.json({ data: await lifecycle.listServiceabilityPins(cityId) });
}));

sellMobileRouter.post("/admin/cities/:cityId/serviceability-pins", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const cityId = recordIdParamSchema.parse({ id: request.params.cityId }).id;
  const input = serviceabilityPinCreateSchema.omit({ cityId: true }).parse(request.body);
  response.status(201).json({ data: await lifecycle.createServiceabilityPin(cityId, input.pinCode, input.isActive) });
}));

sellMobileRouter.patch("/admin/cities/:cityId/serviceability-pins/:id", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const { cityId, id } = z.object({
    cityId: z.string().trim().min(1).max(191),
    id: z.string().trim().min(1).max(191),
  }).strict().parse(request.params);
  const input = serviceabilityPinUpdateSchema.parse(request.body);
  response.json({ data: await lifecycle.updateServiceabilityPin(id, input.isActive, cityId) });
}));

sellMobileRouter.get("/admin/serviceability", ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const query = serviceabilityAdminQuerySchema.parse(request.query);
  const pins = await lifecycle.listServiceabilityPins(query.cityId);
  response.json({
    data: pins.map(pin => ({
      id: pin.id,
      cityId: pin.cityId,
      pinCode: pin.pinCode,
      isServiceable: pin.isActive,
      createdAt: pin.createdAt,
      updatedAt: pin.updatedAt,
    })),
  });
}));

sellMobileRouter.post("/admin/serviceability", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const input = serviceabilityAdminCreateSchema.parse(request.body);
  const pin = await lifecycle.createServiceabilityPin(input.cityId, input.pinCode, input.isServiceable);
  response.status(201).json({
    data: {
      id: pin.id,
      cityId: pin.cityId,
      pinCode: pin.pinCode,
      isServiceable: pin.isActive,
      createdAt: pin.createdAt,
      updatedAt: pin.updatedAt,
    },
  });
}));

sellMobileRouter.patch("/admin/serviceability/:id", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = serviceabilityAdminUpdateSchema.parse(request.body);
  const pin = await lifecycle.updateServiceabilityPin(id, input.isServiceable);
  response.json({
    data: {
      id: pin.id,
      cityId: pin.cityId,
      pinCode: pin.pinCode,
      isServiceable: pin.isActive,
      createdAt: pin.createdAt,
      updatedAt: pin.updatedAt,
    },
  });
}));

sellMobileRouter.get("/admin/market-observations", ...requireSellMobileAdmin, asyncRoute(async (_request, response) => {
  response.json({ data: await lifecycle.listMarketObservations() });
}));

sellMobileRouter.post("/admin/market-observations", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const input = marketObservationCreateSchema.parse(request.body);
  response.status(201).json({ data: await lifecycle.createMarketObservation(request.user!, input) });
}));

sellMobileRouter.patch("/admin/market-observations/:id/approval", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = approvalSchema.parse(request.body);
  response.json({ data: await lifecycle.approveMarketObservation(request.user!, id, input.decision, input.reason) });
}));

sellMobileRouter.get("/admin/pricing-policy", ...requireSellMobileAdmin, asyncRoute(async (_request, response) => {
  response.json({ data: await lifecycle.getPricingPolicy() });
}));

sellMobileRouter.put("/admin/pricing-policy", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const input = pricingPolicySchema.parse(request.body);
  response.json({ data: await lifecycle.updatePricingPolicy(request.user!, input) });
}));

sellMobileRouter.patch("/admin/pricing-policy/approval", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const input = approvalSchema.parse(request.body);
  response.json({ data: await lifecycle.approvePricingPolicy(request.user!, input.decision, input.reason) });
}));

sellMobileRouter.get("/admin/serviceability-pins", ...requireSellMobileAdmin, asyncRoute(async (_request, response) => {
  response.json({ data: await lifecycle.listServiceabilityPins() });
}));

sellMobileRouter.post("/admin/serviceability-pins", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const input = serviceabilityPinCreateSchema.parse(request.body);
  response.status(201).json({ data: await lifecycle.createServiceabilityPin(input.cityId, input.pinCode, input.isActive) });
}));

sellMobileRouter.patch("/admin/serviceability-pins/:id", adminMutationLimiter, ...requireSellMobileAdmin, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = serviceabilityPinUpdateSchema.parse(request.body);
  response.json({ data: await lifecycle.updateServiceabilityPin(id, input.isActive) });
}));

sellMobileRouter.get("/admin/evidence-upload-capability", ...requireSellMobileStaff, (_request, response) => {
  const provider = getSellMobileEvidenceStorageProvider();
  response.json({
    data: {
      enabled: Boolean(provider),
      provider: provider?.name ?? null,
      maxFileSizeInBytes: 8 * 1024 * 1024,
      acceptedTypes: ["image/jpeg", "image/png", "image/webp"],
      privateDelivery: Boolean(provider),
    },
  });
});

sellMobileRouter.post("/admin/requests/:id/evidence",
  adminMutationLimiter,
  ...requireSellMobileStaff,
  asyncRoute(async (request, _response, next) => {
    const id = recordIdParamSchema.parse(request.params).id;
    await lifecycle.assertCanUploadInspectionEvidence(request.user!, id);
    next();
  }),
  upload.single("image"),
  asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const file = request.file;
  if (!file) throw new SellMobileError(400, "IMAGE_REQUIRED", "Select an inspection evidence image to upload.");
  const input = z.object({
    kind: z.enum(["FRONT", "BACK", "SCREEN", "IMEI_LABEL", "DAMAGE", "OTHER"]).default("OTHER"),
  }).strict().parse(request.body);
  const detected = await fileTypeFromBuffer(file.buffer);
  const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
  if (!detected || !allowedTypes.has(detected.mime)) {
    throw new SellMobileError(400, "UNSUPPORTED_IMAGE", "Only JPG, PNG, and WebP inspection images are supported.");
  }
  const dimensions = imageSize(file.buffer);
  if (!dimensions.width || !dimensions.height ||
      dimensions.width < 200 || dimensions.height < 200 ||
      dimensions.width > 10000 || dimensions.height > 10000) {
    throw new SellMobileError(400, "INVALID_IMAGE_DIMENSIONS", "Image dimensions must be between 200px and 10,000px.");
  }
  const provider = getSellMobileEvidenceStorageProvider();
  if (!provider) {
    throw new SellMobileError(503, "EVIDENCE_UPLOAD_DISABLED", "Private inspection evidence storage is not configured.");
  }
  let stored: { storageKey: string };
  try {
    stored = await provider.upload({
      requestId: id,
      kind: input.kind,
      fileName: file.originalname,
      contentType: detected.mime,
      bytes: file.buffer,
    });
  } catch {
    throw new SellMobileError(502, "EVIDENCE_STORAGE_FAILED", "Private inspection evidence could not be stored.");
  }
  const evidence = await lifecycle.persistInspectionEvidence(request.user!, id, stored.storageKey, provider.name, input.kind);
  response.status(201).json({ data: evidence });
}));

sellMobileRouter.get("/admin/requests/:id/evidence/:evidenceId/access",
  ...requireSellMobileStaff,
  asyncRoute(async (request, response) => {
    const id = recordIdParamSchema.parse({ id: request.params.id }).id;
    const evidenceId = z.string().trim().min(1).max(191).parse(request.params.evidenceId);
    const access = await lifecycle.getInspectionEvidenceAccessUrl(request.user!, id, evidenceId);
    response.redirect(302, access.url);
  }));

sellMobileRouter.use("/admin", ...requireSellMobileAdmin);

sellMobileRouter.get("/admin/feature-state", asyncRoute(async (_request, response) => {
  response.json({ data: await getSellMobileFeatureState() });
}));

sellMobileRouter.patch("/admin/feature-state", adminMutationLimiter, asyncRoute(async (request, response) => {
  const input = featureStateUpdateSchema.parse(request.body);
  if (input.customerJourneyEnabled) await lifecycle.assertCustomerJourneyReady();
  await prisma.sellMobileFeatureState.upsert({
    where: { key: "global" },
    create: { key: "global", customerJourneyEnabled: input.customerJourneyEnabled, numericValuationEnabled: false },
    update: { customerJourneyEnabled: input.customerJourneyEnabled },
  });
  response.json({ data: await getSellMobileFeatureState() });
}));

sellMobileRouter.get("/admin/brands", asyncRoute(async (_request, response) => {
  response.json({ data: await catalog.listAdminBrands() });
}));

sellMobileRouter.post("/admin/brands", adminMutationLimiter, asyncRoute(async (request, response) => {
  const input = brandCreateSchema.parse(request.body);
  response.status(201).json({ data: await catalog.createBrand(input) });
}));

sellMobileRouter.patch("/admin/brands/:id", adminMutationLimiter, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = brandUpdateSchema.parse(request.body);
  response.json({ data: await catalog.updateBrand(id, input) });
}));

sellMobileRouter.get("/admin/brands/:brandId/models", asyncRoute(async (request, response) => {
  const brandId = recordIdParamSchema.shape.id.parse(request.params.brandId);
  response.json({ data: await catalog.listAdminModels(brandId) });
}));

sellMobileRouter.post("/admin/brands/:brandId/models", adminMutationLimiter, asyncRoute(async (request, response) => {
  const brandId = recordIdParamSchema.shape.id.parse(request.params.brandId);
  const input = modelCreateSchema.parse(request.body);
  response.status(201).json({ data: await catalog.createModel(brandId, input) });
}));

sellMobileRouter.patch("/admin/models/:id", adminMutationLimiter, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = modelUpdateSchema.parse(request.body);
  response.json({ data: await catalog.updateModel(id, input) });
}));

sellMobileRouter.get("/admin/models/:modelId/variants", asyncRoute(async (request, response) => {
  const modelId = recordIdParamSchema.shape.id.parse(request.params.modelId);
  response.json({ data: await catalog.listAdminVariants(modelId) });
}));

sellMobileRouter.post("/admin/models/:modelId/variants", adminMutationLimiter, asyncRoute(async (request, response) => {
  const modelId = recordIdParamSchema.shape.id.parse(request.params.modelId);
  const input = variantCreateSchema.parse(request.body);
  response.status(201).json({ data: await catalog.createVariant(modelId, input) });
}));

sellMobileRouter.patch("/admin/variants/:id", adminMutationLimiter, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = variantUpdateSchema.parse(request.body);
  response.json({ data: await catalog.updateVariant(id, input) });
}));

sellMobileRouter.get("/admin/cities", asyncRoute(async (_request, response) => {
  response.json({ data: await catalog.listAdminCities() });
}));

sellMobileRouter.post("/admin/cities", adminMutationLimiter, asyncRoute(async (request, response) => {
  const input = cityCreateSchema.parse(request.body);
  response.status(201).json({ data: await catalog.createCity(input) });
}));

sellMobileRouter.patch("/admin/cities/:id", adminMutationLimiter, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  const input = cityUpdateSchema.parse(request.body);
  response.json({ data: await catalog.updateCity(id, input) });
}));

sellMobileRouter.get("/admin/questionnaires", asyncRoute(async (_request, response) => {
  response.json({ data: await catalog.listAdminQuestionnaires() });
}));

sellMobileRouter.post("/admin/questionnaires", adminMutationLimiter, asyncRoute(async (request, response) => {
  const input = questionnaireCreateSchema.parse(request.body);
  response.status(201).json({ data: await catalog.createQuestionnaire(input) });
}));

sellMobileRouter.post("/admin/questionnaires/:id/publish", adminMutationLimiter, asyncRoute(async (request, response) => {
  const id = recordIdParamSchema.parse(request.params).id;
  response.json({ data: await catalog.publishQuestionnaire(id) });
}));

const sellMobileErrorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (error instanceof SellMobileError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      response.status(409).json({ error: { code: "DUPLICATE_RECORD", message: "A matching Sell Mobile record already exists." } });
      return;
    }
    if (error.code === "P2025") {
      response.status(404).json({ error: { code: "NOT_FOUND", message: "The Sell Mobile record was not found." } });
      return;
    }
  }
  next(error);
};

sellMobileRouter.use(sellMobileErrorHandler);
