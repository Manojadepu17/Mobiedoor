import { describe, expect, it } from "vitest";
import { validateQuestionnaireAnswers } from "./quote-service.js";
import { SellMobileError } from "./errors.js";

const definition = {
  title: "Phone condition",
  questions: [
    {
      id: "screen",
      label: "Screen condition",
      type: "single_select",
      required: true,
      options: [{ value: "good", label: "Good" }, { value: "damaged", label: "Damaged" }],
    },
    {
      id: "powers_on",
      label: "Does the phone power on?",
      type: "boolean",
      required: true,
      options: [],
    },
  ],
};

describe("Sell Mobile questionnaire answers", () => {
  it("accepts only answers belonging to the selected published questionnaire shape", () => {
    expect(() => validateQuestionnaireAnswers(definition, { screen: "good", powers_on: true })).not.toThrow();
    expect(() => validateQuestionnaireAnswers(definition, { screen: "unknown", powers_on: true })).toThrow(SellMobileError);
    expect(() => validateQuestionnaireAnswers(definition, { screen: "good" })).toThrow(SellMobileError);
    expect(() => validateQuestionnaireAnswers(definition, { screen: "good", powers_on: "yes" })).toThrow(SellMobileError);
    expect(() => validateQuestionnaireAnswers(definition, { screen: "good", powers_on: true, extra: "value" })).toThrow(SellMobileError);
  });
});
