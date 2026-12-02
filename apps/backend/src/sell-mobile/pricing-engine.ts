import { SellMobileError } from "./errors.js";

const MAX_DATABASE_PRICE_IN_PAISE = 2_147_483_647;

export type PricingReadiness = {
  numericFeatureEnabled: boolean;
  hasAuthorizedMarketEvidence: boolean;
  meetsMinimumEvidence: boolean;
  pricingPolicyApproved: boolean;
};

export type OfferCalculationInputs = {
  resaleLowInPaise: number;
  resaleHighInPaise: number;
  repairLowInPaise: number;
  repairHighInPaise: number;
  logisticsLowInPaise: number;
  logisticsHighInPaise: number;
  operationsLowInPaise: number;
  operationsHighInPaise: number;
  riskLowInPaise: number;
  riskHighInPaise: number;
  marginLowInPaise: number;
  marginHighInPaise: number;
};

export type PricingOutcome =
  | { status: "MANUAL_ASSESSMENT_REQUIRED"; reason: string }
  | {
    status: "ESTIMATE_AVAILABLE";
    estimatedResaleLowInPaise: number;
    estimatedResaleHighInPaise: number;
    offerLowInPaise: number;
    offerHighInPaise: number;
  };

export type ApprovedPricingEvidence = {
  id: string;
  kind: string;
  sourceName: string;
  observedAt: Date;
  priceInPaise: number;
  confidence: number;
};

export type ApprovedPricingPolicy = {
  approvalStatus: string;
  repairCostInPaise: number;
  logisticsCostInPaise: number;
  businessMarginBasisPoints: number;
  conditionAdjustments: unknown;
  minimumEvidenceCount: number;
  minimumConfidence: number;
  freshnessDays: number;
};

export type EvidenceValuation =
  | { available: false; reason: string }
  | {
    available: true;
    estimatedResaleInPaise: number;
    offerInPaise: number;
    evidenceAsOf: string;
    evidenceCount: number;
    evidenceFreshness: {
      freshnessDays: number;
      oldestObservedAt: string;
      newestObservedAt: string;
      cutoffAt: string;
    };
    evidence: ApprovedPricingEvidence[];
    repairCostInPaise: number;
    logisticsCostInPaise: number;
    conditionDeductionBasisPoints: number;
  };

function validatePaise(value: number, field: string) {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_DATABASE_PRICE_IN_PAISE) {
    throw new SellMobileError(400, "INVALID_PRICE_INPUT", `${field} must be a non-negative integer amount in paise.`);
  }
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const midpoint = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[midpoint] : Math.floor((sorted[midpoint - 1] + sorted[midpoint]) / 2);
}

export function calculateEvidenceValuation(input: {
  numericFeatureEnabled: boolean;
  policy: ApprovedPricingPolicy | null;
  evidence: ApprovedPricingEvidence[];
  answers: Record<string, string | boolean>;
  repairCostOverrideInPaise?: number;
  logisticsCostOverrideInPaise?: number;
  now?: Date;
}): EvidenceValuation {
  if (!input.numericFeatureEnabled) return { available: false, reason: "NUMERICAL_VALUATION_DISABLED" };
  if (!input.policy || input.policy.approvalStatus !== "APPROVED") {
    return { available: false, reason: "APPROVED_PRICING_POLICY_UNAVAILABLE" };
  }
  if (!Number.isSafeInteger(input.policy.repairCostInPaise) ||
      input.policy.repairCostInPaise < 0 ||
      input.policy.repairCostInPaise > MAX_DATABASE_PRICE_IN_PAISE ||
      !Number.isSafeInteger(input.policy.logisticsCostInPaise) ||
      input.policy.logisticsCostInPaise < 0 ||
      input.policy.logisticsCostInPaise > MAX_DATABASE_PRICE_IN_PAISE ||
      !Number.isInteger(input.policy.minimumEvidenceCount) ||
      input.policy.minimumEvidenceCount < 1 ||
      !Number.isInteger(input.policy.minimumConfidence) ||
      input.policy.minimumConfidence < 0 ||
      input.policy.minimumConfidence > 100 ||
      !Number.isInteger(input.policy.freshnessDays) ||
      input.policy.freshnessDays < 1 ||
      input.policy.freshnessDays > 365) {
    return { available: false, reason: "INVALID_APPROVED_PRICING_POLICY" };
  }
  if (input.evidence.length < input.policy.minimumEvidenceCount) {
    return { available: false, reason: "INSUFFICIENT_EVIDENCE" };
  }
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - input.policy.freshnessDays * 24 * 60 * 60 * 1000);
  const minimumConfidence = input.policy.minimumConfidence;
  if (input.evidence.some(item =>
    !["COMPLETED_SALE", "MOBIEDOOR_SALE"].includes(item.kind) ||
    !Number.isFinite(item.observedAt.getTime()) || item.observedAt < cutoff || item.observedAt > now ||
    !Number.isSafeInteger(item.priceInPaise) || item.priceInPaise <= 0 ||
    !Number.isSafeInteger(item.confidence) || item.confidence < minimumConfidence || item.confidence > 100)) {
    return { available: false, reason: "INVALID_OR_STALE_APPROVED_EVIDENCE" };
  }
  const resale = median(input.evidence.map(item => item.priceInPaise));
  const configuredRepair = input.policy.repairCostInPaise;
  const configuredLogistics = input.policy.logisticsCostInPaise;
  const repairCostInPaise = Math.max(configuredRepair, input.repairCostOverrideInPaise ?? 0);
  const logisticsCostInPaise = Math.max(configuredLogistics, input.logisticsCostOverrideInPaise ?? 0);
  validatePaise(repairCostInPaise, "repairCostInPaise");
  validatePaise(logisticsCostInPaise, "logisticsCostInPaise");
  if (!Number.isInteger(input.policy.businessMarginBasisPoints) ||
      input.policy.businessMarginBasisPoints < 0 || input.policy.businessMarginBasisPoints > 10_000) {
    return { available: false, reason: "INVALID_APPROVED_PRICING_POLICY" };
  }

  let conditionDeductionBasisPoints = 0;
  if (Array.isArray(input.policy.conditionAdjustments)) {
    for (const adjustment of input.policy.conditionAdjustments) {
      if (!adjustment || typeof adjustment !== "object" || !("answerId" in adjustment) ||
          !("answerValue" in adjustment) || !("deductionBasisPoints" in adjustment)) continue;
      const { answerId, answerValue, deductionBasisPoints } = adjustment as {
        answerId: unknown;
        answerValue: unknown;
        deductionBasisPoints: unknown;
      };
      if (typeof answerId === "string" && input.answers[answerId] === answerValue &&
          typeof deductionBasisPoints === "number" && Number.isInteger(deductionBasisPoints) &&
          deductionBasisPoints >= 0 && deductionBasisPoints <= 10_000) {
        conditionDeductionBasisPoints += deductionBasisPoints;
      }
    }
  }
  conditionDeductionBasisPoints = Math.min(conditionDeductionBasisPoints, 10_000);
  const offerInPaise = Math.floor(resale *
    (10_000 - input.policy.businessMarginBasisPoints - conditionDeductionBasisPoints) / 10_000) -
    repairCostInPaise - logisticsCostInPaise;
  if (!Number.isSafeInteger(resale) || resale > MAX_DATABASE_PRICE_IN_PAISE ||
      !Number.isSafeInteger(offerInPaise) || offerInPaise <= 0 ||
      offerInPaise > MAX_DATABASE_PRICE_IN_PAISE) {
    return { available: false, reason: "PRICING_RANGE_REQUIRES_REVIEW" };
  }
  const orderedEvidence = [...input.evidence].sort((left, right) => left.observedAt.getTime() - right.observedAt.getTime());
  const evidenceAsOf = orderedEvidence[orderedEvidence.length - 1].observedAt.toISOString();
  return {
    available: true,
    estimatedResaleInPaise: resale,
    offerInPaise,
    evidenceAsOf,
    evidenceCount: orderedEvidence.length,
    evidenceFreshness: {
      freshnessDays: input.policy.freshnessDays,
      oldestObservedAt: orderedEvidence[0].observedAt.toISOString(),
      newestObservedAt: evidenceAsOf,
      cutoffAt: cutoff.toISOString(),
    },
    evidence: orderedEvidence,
    repairCostInPaise,
    logisticsCostInPaise,
    conditionDeductionBasisPoints,
  };
}

export function calculatePricingOutcome(
  readiness: PricingReadiness,
  inputs?: OfferCalculationInputs,
): PricingOutcome {
  if (!readiness.numericFeatureEnabled) {
    return { status: "MANUAL_ASSESSMENT_REQUIRED", reason: "NUMERICAL_VALUATION_DISABLED" };
  }
  if (!readiness.hasAuthorizedMarketEvidence) {
    return { status: "MANUAL_ASSESSMENT_REQUIRED", reason: "AUTHORIZED_EVIDENCE_UNAVAILABLE" };
  }
  if (!readiness.meetsMinimumEvidence) {
    return { status: "MANUAL_ASSESSMENT_REQUIRED", reason: "INSUFFICIENT_EVIDENCE" };
  }
  if (!readiness.pricingPolicyApproved || !inputs) {
    return { status: "MANUAL_ASSESSMENT_REQUIRED", reason: "APPROVED_PRICING_POLICY_UNAVAILABLE" };
  }

  for (const [field, value] of Object.entries(inputs)) validatePaise(value, field);
  if (inputs.resaleLowInPaise > inputs.resaleHighInPaise ||
      inputs.repairLowInPaise > inputs.repairHighInPaise ||
      inputs.logisticsLowInPaise > inputs.logisticsHighInPaise ||
      inputs.operationsLowInPaise > inputs.operationsHighInPaise ||
      inputs.riskLowInPaise > inputs.riskHighInPaise ||
      inputs.marginLowInPaise > inputs.marginHighInPaise) {
    throw new SellMobileError(400, "INVALID_PRICING_RANGE", "Pricing ranges must be ordered from low to high.");
  }

  const offerLowInPaise = inputs.resaleLowInPaise -
    inputs.repairHighInPaise -
    inputs.logisticsHighInPaise -
    inputs.operationsHighInPaise -
    inputs.riskHighInPaise -
    inputs.marginHighInPaise;
  const offerHighInPaise = inputs.resaleHighInPaise -
    inputs.repairLowInPaise -
    inputs.logisticsLowInPaise -
    inputs.operationsLowInPaise -
    inputs.riskLowInPaise -
    inputs.marginLowInPaise;

  if (offerLowInPaise < 0 || offerHighInPaise < 0 || offerLowInPaise > offerHighInPaise) {
    return { status: "MANUAL_ASSESSMENT_REQUIRED", reason: "PRICING_RANGE_REQUIRES_REVIEW" };
  }

  return {
    status: "ESTIMATE_AVAILABLE",
    estimatedResaleLowInPaise: inputs.resaleLowInPaise,
    estimatedResaleHighInPaise: inputs.resaleHighInPaise,
    offerLowInPaise,
    offerHighInPaise,
  };
}
