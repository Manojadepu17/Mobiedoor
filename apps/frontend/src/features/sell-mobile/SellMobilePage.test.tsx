import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { filterSellMobileBrands, QuoteResult } from "./SellMobilePage";

describe("Sell Mobile customer result", () => {
  it("filters only the supplied supported brand records", () => {
    const brands = [{ name: "Apple" }, { name: "Samsung" }, { name: "OnePlus" }];
    expect(filterSellMobileBrands(brands, "sam")).toEqual([{ name: "Samsung" }]);
    expect(filterSellMobileBrands(brands, "  ")).toEqual(brands);
  });

  it("shows manual assessment without presenting a numerical valuation", () => {
    const markup = renderToStaticMarkup(createElement(QuoteResult, {
      quote: {
        id: "quote-test",
        status: "MANUAL_ASSESSMENT_REQUIRED",
        estimatedResaleInPaise: null,
        offerLowInPaise: null,
        offerHighInPaise: null,
        manualAssessmentRequired: true,
        manualAssessmentReason: "AUTHORIZED_EVIDENCE_UNAVAILABLE",
        expiresAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        finalInspectionOfferInPaise: null,
      },
    }));

    expect(markup).toContain("Manual assessment required");
    expect(markup).toContain("Not available");
    expect(markup).toContain("no approved market evidence");
    expect(markup).toContain("Final offer follows inspection");
    expect(markup).not.toContain("₹");
  });

  it("displays numerical estimates only with approved-evidence metadata", () => {
    const markup = renderToStaticMarkup(createElement(QuoteResult, {
      brandName: "Apple",
      modelName: "iPhone 15",
      variantLabel: "6 GB RAM · 128 GB storage",
      cityName: "Hyderabad",
      conditionSummary: ["Touchscreen: Yes"],
      defects: ["Scratches or dents on body"],
      quote: {
        id: "quote-with-evidence",
        status: "ESTIMATE_AVAILABLE",
        estimatedResaleInPaise: 1_000_000,
        offerLowInPaise: 800_000,
        offerHighInPaise: 900_000,
        manualAssessmentRequired: false,
        manualAssessmentReason: null,
        expiresAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        finalInspectionOfferInPaise: null,
        evidenceAsOf: "2026-11-29T12:00:00.000Z",
        evidenceCount: 4,
        evidencePriceLowInPaise: 900_000,
        evidencePriceHighInPaise: 1_100_000,
        evidenceConfidence: 92,
        evidenceFreshness: {
          freshnessDays: 30,
          oldestObservedAt: "2026-11-20T12:00:00.000Z",
          newestObservedAt: "2026-11-29T12:00:00.000Z",
          cutoffAt: "2026-10-30T12:00:00.000Z",
        },
        evidenceSources: ["Verified local source", "MobieDoor completed sales"],
        evidenceKinds: ["COMPLETED_SALE", "MOBIEDOOR_SALE"],
      },
    }));

    expect(markup).toContain("₹9,000 – ₹11,000");
    expect(markup).toContain("₹8,000 – ₹9,000");
    expect(markup).toContain("Evidence median: ₹10,000");
    expect(markup).toContain("Apple iPhone 15");
    expect(markup).toContain("Scratches or dents on body");
    expect(markup).toContain("92%");
    expect(markup).toContain("Approved observations");
    expect(markup).toContain("Verified local source, MobieDoor completed sales");
    expect(markup).toContain("Within 30 days");
    expect(markup).toContain("Continue to inspection request");
  });

  it("falls back to manual assessment if evidence metadata is absent", () => {
    const markup = renderToStaticMarkup(createElement(QuoteResult, {
      quote: {
        id: "quote-without-evidence",
        status: "ESTIMATE_AVAILABLE",
        estimatedResaleInPaise: 1_000_000,
        offerLowInPaise: null,
        offerHighInPaise: null,
        manualAssessmentRequired: false,
        manualAssessmentReason: null,
        expiresAt: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        finalInspectionOfferInPaise: null,
      },
    }));

    expect(markup).toContain("Manual assessment required");
    expect(markup).not.toContain("₹10,000");
  });
});
