import { describe, expect, it } from "vitest";
import { SellMobileError } from "./errors.js";
import { calculateEvidenceValuation, calculatePricingOutcome } from "./pricing-engine.js";

const ready = {
  numericFeatureEnabled: true,
  hasAuthorizedMarketEvidence: true,
  meetsMinimumEvidence: true,
  pricingPolicyApproved: true,
};

describe("Sell Mobile pricing foundation", () => {
  it("requires every pricing gate and defaults to manual assessment", () => {
    const result = calculatePricingOutcome({
      numericFeatureEnabled: false,
      hasAuthorizedMarketEvidence: false,
      meetsMinimumEvidence: false,
      pricingPolicyApproved: false,
    });
    expect(result).toEqual({
      status: "MANUAL_ASSESSMENT_REQUIRED",
      reason: "NUMERICAL_VALUATION_DISABLED",
    });
  });

  it("does not price with insufficient or unauthorized evidence", () => {
    expect(calculatePricingOutcome({ ...ready, hasAuthorizedMarketEvidence: false })).toMatchObject({
      status: "MANUAL_ASSESSMENT_REQUIRED",
      reason: "AUTHORIZED_EVIDENCE_UNAVAILABLE",
    });
    expect(calculatePricingOutcome({ ...ready, meetsMinimumEvidence: false })).toMatchObject({
      status: "MANUAL_ASSESSMENT_REQUIRED",
      reason: "INSUFFICIENT_EVIDENCE",
    });
  });

  it("deducts approved costs, risk and margin using integer-paise arithmetic", () => {
    const result = calculatePricingOutcome(ready, {
      resaleLowInPaise: 100000,
      resaleHighInPaise: 120000,
      repairLowInPaise: 1000,
      repairHighInPaise: 3000,
      logisticsLowInPaise: 500,
      logisticsHighInPaise: 1000,
      operationsLowInPaise: 500,
      operationsHighInPaise: 1000,
      riskLowInPaise: 1000,
      riskHighInPaise: 2000,
      marginLowInPaise: 1000,
      marginHighInPaise: 2000,
    });
    expect(result).toEqual({
      status: "ESTIMATE_AVAILABLE",
      estimatedResaleLowInPaise: 100000,
      estimatedResaleHighInPaise: 120000,
      offerLowInPaise: 91000,
      offerHighInPaise: 116000,
    });
  });

  it("rejects fractional and out-of-range money inputs", () => {
    expect(() => calculatePricingOutcome(ready, {
      resaleLowInPaise: 100000.5,
      resaleHighInPaise: 120000,
      repairLowInPaise: 0,
      repairHighInPaise: 0,
      logisticsLowInPaise: 0,
      logisticsHighInPaise: 0,
      operationsLowInPaise: 0,
      operationsHighInPaise: 0,
      riskLowInPaise: 0,
      riskHighInPaise: 0,
      marginLowInPaise: 0,
      marginHighInPaise: 0,
    })).toThrow(SellMobileError);
  });

  it("only prices with approved fresh evidence and emits transparent freshness metadata", () => {
    const now = new Date("2026-11-29T12:00:00.000Z");
    const policy = {
      approvalStatus: "APPROVED",
      repairCostInPaise: 100,
      logisticsCostInPaise: 200,
      businessMarginBasisPoints: 1000,
      conditionAdjustments: [{ answerId: "screen", answerValue: "damaged", deductionBasisPoints: 500 }],
      minimumEvidenceCount: 2,
      minimumConfidence: 50,
      freshnessDays: 30,
    };
    const evidence = [
      { id: "e1", kind: "COMPLETED_SALE", sourceName: "approved source one", observedAt: new Date("2026-11-20T00:00:00.000Z"), priceInPaise: 100_000, confidence: 90 },
      { id: "e2", kind: "MOBIEDOOR_SALE", sourceName: "MobieDoor sale", observedAt: new Date("2026-11-25T00:00:00.000Z"), priceInPaise: 120_000, confidence: 100 },
    ];
    const outcome = calculateEvidenceValuation({
      numericFeatureEnabled: true,
      policy,
      evidence,
      answers: { screen: "damaged" },
      now,
    });

    expect(outcome.available).toBe(true);
    if (!outcome.available) return;
    expect(outcome.estimatedResaleInPaise).toBe(110_000);
    expect(outcome.evidenceCount).toBe(2);
    expect(outcome.evidenceAsOf).toBe("2026-11-25T00:00:00.000Z");
    expect(outcome.evidenceFreshness.oldestObservedAt).toBe("2026-11-20T00:00:00.000Z");

    expect(calculateEvidenceValuation({
      numericFeatureEnabled: false,
      policy,
      evidence,
      answers: {},
      now,
    })).toMatchObject({ available: false, reason: "NUMERICAL_VALUATION_DISABLED" });
    expect(calculateEvidenceValuation({
      numericFeatureEnabled: true,
      policy: { ...policy, approvalStatus: "PENDING" },
      evidence,
      answers: {},
      now,
    })).toMatchObject({ available: false, reason: "APPROVED_PRICING_POLICY_UNAVAILABLE" });
    expect(calculateEvidenceValuation({
      numericFeatureEnabled: true,
      policy,
      evidence: evidence.map((item, index) => index === 0 ? { ...item, confidence: 49 } : item),
      answers: {},
      now,
    })).toMatchObject({ available: false, reason: "INVALID_OR_STALE_APPROVED_EVIDENCE" });
    expect(calculateEvidenceValuation({
      numericFeatureEnabled: true,
      policy,
      evidence: evidence.map((item, index) => index === 0 ? { ...item, kind: "LISTING" } : item),
      answers: {},
      now,
    })).toMatchObject({ available: false, reason: "INVALID_OR_STALE_APPROVED_EVIDENCE" });
  });
});
