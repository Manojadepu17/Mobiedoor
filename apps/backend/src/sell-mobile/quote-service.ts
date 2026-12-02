import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { SellMobileError } from "./errors.js";
import { calculateEvidenceValuation } from "./pricing-engine.js";
import { questionnaireDefinitionSchema, type QuoteCreateInput } from "./schemas.js";
import { getPublishedQuestionnaire } from "./catalog-service.js";
import {
  getAiMarketValuationProvider,
  validateAiMarketValuationResponse,
} from "./ai-market-valuation.js";

export function validateQuestionnaireAnswers(definitionValue: unknown, answers: QuoteCreateInput["answers"]) {
  const definition = questionnaireDefinitionSchema.safeParse(definitionValue);
  if (!definition.success) {
    throw new SellMobileError(500, "QUESTIONNAIRE_INVALID", "The published questionnaire is not valid.");
  }
  const questions = new Map(definition.data.questions.map(question => [question.id, question]));
  for (const answerId of Object.keys(answers)) {
    if (!questions.has(answerId)) {
      throw new SellMobileError(400, "UNKNOWN_QUESTION", "An answer does not match the published questionnaire.");
    }
  }
  for (const question of definition.data.questions) {
    const answer = answers[question.id];
    if (question.required && answer === undefined) {
      throw new SellMobileError(400, "MISSING_ANSWER", "Please answer every required condition question.");
    }
    if (answer === undefined) continue;
    if (question.type === "boolean" && typeof answer !== "boolean") {
      throw new SellMobileError(400, "INVALID_ANSWER", "A condition answer has the wrong type.");
    }
    if (question.type === "single_select" &&
        (typeof answer !== "string" || !question.options.some(option => option.value === answer))) {
      throw new SellMobileError(400, "INVALID_ANSWER", "A condition answer is not an allowed option.");
    }
  }
}

export async function createManualQuote(input: QuoteCreateInput) {
  const [variant, city, questionnaire] = await Promise.all([
    prisma.sellMobileVariant.findFirst({
      where: {
        id: input.variantId,
        isActive: true,
        model: { isActive: true, brand: { isActive: true } },
      },
      select: { id: true, modelId: true, ramGb: true, storageGb: true, regionCode: true, model: { select: { name: true, brand: { select: { name: true } } } } },
    }),
    prisma.sellMobileCity.findFirst({ where: { id: input.cityId, isActive: true }, select: { id: true, code: true } }),
    prisma.sellMobileQuestionnaireVersion.findFirst({
      where: { id: input.questionnaireVersionId, questionnaireKey: "mobile-condition", status: "PUBLISHED" },
      select: { id: true, version: true, definition: true, modelId: true, variantId: true },
    }),
  ]);
  if (!variant) throw new SellMobileError(404, "VARIANT_NOT_FOUND", "The selected phone variant is unavailable.");
  if (!city) throw new SellMobileError(404, "CITY_NOT_FOUND", "The selected city is unavailable.");
  if (!questionnaire) throw new SellMobileError(404, "QUESTIONNAIRE_NOT_FOUND", "The selected questionnaire version is unavailable.");
  if (questionnaire.variantId !== null && questionnaire.variantId !== variant.id ||
      questionnaire.variantId === null && questionnaire.modelId !== null && questionnaire.modelId !== variant.modelId) {
    throw new SellMobileError(400, "QUESTIONNAIRE_SCOPE_MISMATCH", "The questionnaire is not available for the selected device.");
  }
  const effectiveQuestionnaire = await getPublishedQuestionnaire(variant.id);
  if (effectiveQuestionnaire.id !== questionnaire.id) {
    throw new SellMobileError(400, "QUESTIONNAIRE_NOT_CURRENT", "Use the currently published questionnaire for this device.");
  }
  validateQuestionnaireAnswers(questionnaire.definition, input.answers);

  const numericFeatureEnabled = process.env.SELL_MOBILE_NUMERIC_VALUATION_ENABLED === "true";
  const policy = numericFeatureEnabled
    ? await prisma.sellMobilePricingPolicy.findFirst({ where: { id: "global", approvalStatus: "APPROVED" } })
    : null;
  const now = new Date();
  const cutoff = policy ? new Date(now.getTime() - policy.freshnessDays * 24 * 60 * 60 * 1000) : now;
  const evidence = numericFeatureEnabled && policy
    ? await prisma.sellMobileMarketObservation.findMany({
      where: {
        variantId: variant.id,
        cityId: city.id,
        kind: { in: ["COMPLETED_SALE", "MOBIEDOOR_SALE"] },
        confidence: { gte: policy.minimumConfidence },
        approvalStatus: "APPROVED",
        observedAt: { gte: cutoff, lte: now },
      },
      orderBy: [{ observedAt: "desc" }, { id: "asc" }],
      select: { id: true, kind: true, sourceName: true, observedAt: true, priceInPaise: true, confidence: true },
    })
    : [];
  const outcome = calculateEvidenceValuation({
    numericFeatureEnabled,
    policy,
    evidence,
    answers: input.answers,
    now,
  });
  const available = outcome.available;
  let aiValuation: Prisma.InputJsonObject;
  const aiProvider = getAiMarketValuationProvider();
  if (aiProvider && available) {
    try {
      const providerResponse = await aiProvider.analyze({
        brand: variant.model.brand.name,
        model: variant.model.name,
        ramGb: variant.ramGb,
        storageGb: variant.storageGb,
        regionCode: variant.regionCode,
        cityCode: city.code,
        questionnaireAnswers: input.answers,
        defects: input.defects ?? [],
        evidence: outcome.evidence.map(item => ({
          id: item.id,
          kind: item.kind as "COMPLETED_SALE" | "MOBIEDOOR_SALE",
          sourceName: item.sourceName,
          observedAt: item.observedAt.toISOString(),
          priceInPaise: item.priceInPaise,
          confidence: item.confidence,
        })),
      });
      aiValuation = {
        provider: aiProvider.name,
        ...validateAiMarketValuationResponse(providerResponse),
      };
    } catch {
      aiValuation = {
        status: "MANUAL_ASSESSMENT_REQUIRED",
        explanation: "The configured AI valuation provider returned unusable or unavailable analysis.",
        reason: "AI_PROVIDER_ANALYSIS_UNAVAILABLE",
      };
    }
  } else {
    aiValuation = {
      status: "NOT_CONFIGURED",
      explanation: "No authorized AI market-valuation provider is configured. A provider is required before AI analysis is claimed.",
      reason: aiProvider ? "APPROVED_EVIDENCE_UNAVAILABLE" : "AI_PROVIDER_NOT_CONFIGURED",
    };
  }
  const calculationVersion = available ? "approved-evidence-pricing-v1" : "manual-assessment-v1";
  const snapshot = {
    variantId: variant.id,
    brand: variant.model.brand.name,
    model: variant.model.name,
    ramGb: variant.ramGb,
    storageGb: variant.storageGb,
    regionCode: variant.regionCode,
    cityId: city.id,
    cityCode: city.code,
    questionnaireVersionId: questionnaire.id,
    questionnaireVersion: questionnaire.version,
    answers: input.answers,
    defects: input.defects ?? [],
    calculationVersion,
    aiValuation,
    pricingOutcome: available
      ? {
        status: "ESTIMATE_AVAILABLE",
        estimatedResaleInPaise: outcome.estimatedResaleInPaise,
        offerInPaise: outcome.offerInPaise,
        evidenceAsOf: outcome.evidenceAsOf,
        evidenceCount: outcome.evidenceCount,
        evidenceFreshness: outcome.evidenceFreshness,
        evidence: outcome.evidence.map(item => ({
          id: item.id,
          kind: item.kind,
          sourceName: item.sourceName,
          observedAt: item.observedAt.toISOString(),
          priceInPaise: item.priceInPaise,
          confidence: item.confidence,
        })),
      }
      : { status: "MANUAL_ASSESSMENT_REQUIRED", reason: outcome.reason },
  } satisfies Prisma.InputJsonObject;

  const quote = await prisma.$transaction(async transaction => {
    const session = await transaction.sellMobileValuationSession.create({
      data: {
        variantId: variant.id,
        cityId: city.id,
        questionnaireVersionId: questionnaire.id,
        answers: input.answers,
      },
      select: { id: true },
    });
    return transaction.sellMobileQuote.create({
      data: {
        sessionId: session.id,
        revision: 1,
        status: available ? "ESTIMATE_AVAILABLE" : "MANUAL_ASSESSMENT_REQUIRED",
        estimatedResaleInPaise: available ? outcome.estimatedResaleInPaise : null,
        offerLowInPaise: available ? outcome.offerInPaise : null,
        offerHighInPaise: available ? outcome.offerInPaise : null,
        manualAssessmentReason: available ? null : outcome.reason,
        calculationVersion,
        snapshot,
        expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      },
      select: {
        id: true,
        status: true,
        estimatedResaleInPaise: true,
        offerLowInPaise: true,
        offerHighInPaise: true,
        manualAssessmentReason: true,
        expiresAt: true,
        createdAt: true,
      },
    });
  });

  return {
    id: quote.id,
    status: quote.status,
    estimatedResaleInPaise: quote.estimatedResaleInPaise,
    offerLowInPaise: quote.offerLowInPaise,
    offerHighInPaise: quote.offerHighInPaise,
    manualAssessmentRequired: !available,
    manualAssessmentReason: quote.manualAssessmentReason,
    expiresAt: quote.expiresAt,
    createdAt: quote.createdAt,
    finalInspectionOfferInPaise: null,
    evidenceAsOf: available ? outcome.evidenceAsOf : null,
    evidenceCount: available ? outcome.evidenceCount : 0,
    evidenceFreshness: available ? outcome.evidenceFreshness : null,
    evidencePriceLowInPaise: available
      ? Math.min(...outcome.evidence.map(item => item.priceInPaise))
      : null,
    evidencePriceHighInPaise: available
      ? Math.max(...outcome.evidence.map(item => item.priceInPaise))
      : null,
    evidenceConfidence: available
      ? Math.round(outcome.evidence.reduce((total, item) => total + item.confidence, 0) / outcome.evidence.length)
      : null,
    evidenceSources: available
      ? Array.from(new Set(outcome.evidence.map(item => item.sourceName)))
      : [],
    evidenceKinds: available
      ? Array.from(new Set(outcome.evidence.map(item => item.kind)))
          .filter((kind): kind is "COMPLETED_SALE" | "MOBIEDOOR_SALE" =>
            kind === "COMPLETED_SALE" || kind === "MOBIEDOOR_SALE")
      : [],
  };
}
