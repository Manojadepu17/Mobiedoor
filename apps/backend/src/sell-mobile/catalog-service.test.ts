import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../lib/prisma.js";
import { getPublishedQuestionnaire } from "./catalog-service.js";

describe("Sell Mobile device-scoped questionnaires", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("uses the model questionnaire before falling back to a global version", async () => {
    vi.spyOn(prisma.sellMobileVariant, "findFirst").mockResolvedValue({
      id: "variant-1",
      modelId: "model-1",
    } as never);
    const modelQuestionnaire = {
      id: "questionnaire-model",
      version: 3,
      definition: { title: "Model questions", questions: [] },
    };
    const query = vi.spyOn(prisma.sellMobileQuestionnaireVersion, "findFirst")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(modelQuestionnaire as never);

    await expect(getPublishedQuestionnaire("variant-1")).resolves.toEqual(modelQuestionnaire);
    expect(query).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: expect.objectContaining({ variantId: "variant-1", status: "PUBLISHED" }),
    }));
    expect(query).toHaveBeenNthCalledWith(2, expect.objectContaining({
      where: expect.objectContaining({ modelId: "model-1", variantId: null, status: "PUBLISHED" }),
    }));
  });

  it("uses the global questionnaire only after variant and model scopes have no publication", async () => {
    vi.spyOn(prisma.sellMobileVariant, "findFirst").mockResolvedValue({
      id: "variant-1",
      modelId: "model-1",
    } as never);
    const globalQuestionnaire = {
      id: "questionnaire-global",
      version: 1,
      definition: { title: "Global questions", questions: [] },
    };
    const query = vi.spyOn(prisma.sellMobileQuestionnaireVersion, "findFirst")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(globalQuestionnaire as never);

    await expect(getPublishedQuestionnaire("variant-1")).resolves.toEqual(globalQuestionnaire);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query).toHaveBeenNthCalledWith(3, expect.objectContaining({
      where: expect.objectContaining({ modelId: null, variantId: null, status: "PUBLISHED" }),
    }));
  });
});
