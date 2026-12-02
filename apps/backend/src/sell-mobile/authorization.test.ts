import { describe, expect, it } from "vitest";
import { toEffectiveSellMobileFeatureState } from "./authorization.js";

describe("Sell Mobile feature gate", () => {
  it("defaults both customer journey and numerical valuation to disabled when no row exists", () => {
    expect(toEffectiveSellMobileFeatureState(null)).toEqual({
      customerJourneyEnabled: false,
      numericValuationEnabled: false,
    });
  });

  it("keeps numerical valuation disabled even if a stored flag is unexpectedly true", () => {
    expect(toEffectiveSellMobileFeatureState({ customerJourneyEnabled: true })).toEqual({
      customerJourneyEnabled: true,
      numericValuationEnabled: false,
    });
  });
});
