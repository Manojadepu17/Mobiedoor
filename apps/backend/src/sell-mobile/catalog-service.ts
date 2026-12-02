import { prisma } from "../lib/prisma.js";
import { SellMobileError } from "./errors.js";
import { questionnaireDefinitionSchema } from "./schemas.js";
import type {
  brandCreateSchema,
  brandUpdateSchema,
  cityCreateSchema,
  cityUpdateSchema,
  modelCreateSchema,
  modelUpdateSchema,
  questionnaireCreateSchema,
  variantCreateSchema,
  variantUpdateSchema,
} from "./schemas.js";
import type { z } from "zod";

type BrandCreate = z.infer<typeof brandCreateSchema>;
type BrandUpdate = z.infer<typeof brandUpdateSchema>;
type ModelCreate = z.infer<typeof modelCreateSchema>;
type ModelUpdate = z.infer<typeof modelUpdateSchema>;
type VariantCreate = z.infer<typeof variantCreateSchema>;
type VariantUpdate = z.infer<typeof variantUpdateSchema>;
type CityCreate = z.infer<typeof cityCreateSchema>;
type CityUpdate = z.infer<typeof cityUpdateSchema>;
type QuestionnaireCreate = z.infer<typeof questionnaireCreateSchema>;

function normalizedKey(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function listBrands(search?: string) {
  return prisma.sellMobileBrand.findMany({
    where: {
      isActive: true,
      models: {
        some: {
          isActive: true,
          variants: { some: { isActive: true } },
        },
      },
      ...(search ? { name: { contains: search } } : {}),
    },
    orderBy: { name: "asc" },
    take: 50,
    select: { id: true, name: true },
  });
}

export function listModels(brandId: string, search?: string, offset = 0, limit = 50) {
  return prisma.sellMobileModel.findMany({
    where: {
      brandId,
      isActive: true,
      brand: { isActive: true },
      variants: { some: { isActive: true } },
      ...(search ? { name: { contains: search } } : {}),
    },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    skip: offset,
    take: limit,
    select: { id: true, name: true, brandId: true },
  });
}

export function listVariants(modelId: string) {
  return prisma.sellMobileVariant.findMany({
    where: { modelId, isActive: true, model: { isActive: true, brand: { isActive: true } } },
    orderBy: [{ ramGb: "asc" }, { storageGb: "asc" }],
    select: { id: true, ramGb: true, storageGb: true, regionCode: true, modelId: true },
  });
}

export function listCities(search?: string) {
  return prisma.sellMobileCity.findMany({
    where: { isActive: true, ...(search ? { name: { contains: search } } : {}) },
    orderBy: [{ state: "asc" }, { name: "asc" }],
    take: 100,
    select: { id: true, code: true, name: true, state: true },
  });
}

export async function getPublishedQuestionnaire(variantId: string) {
  const variant = await prisma.sellMobileVariant.findFirst({
    where: { id: variantId, isActive: true, model: { isActive: true, brand: { isActive: true } } },
    select: { id: true, modelId: true },
  });
  if (!variant) throw new SellMobileError(404, "VARIANT_NOT_FOUND", "The selected phone variant is unavailable.");

  const questionnaireSelect = { id: true, version: true, definition: true } as const;
  const questionnaire = await prisma.sellMobileQuestionnaireVersion.findFirst({
    where: { questionnaireKey: "mobile-condition", status: "PUBLISHED", variantId: variant.id },
    orderBy: { version: "desc" },
    select: questionnaireSelect,
  }) ?? await prisma.sellMobileQuestionnaireVersion.findFirst({
    where: { questionnaireKey: "mobile-condition", status: "PUBLISHED", modelId: variant.modelId, variantId: null },
    orderBy: { version: "desc" },
    select: questionnaireSelect,
  }) ?? await prisma.sellMobileQuestionnaireVersion.findFirst({
    where: { questionnaireKey: "mobile-condition", status: "PUBLISHED", modelId: null, variantId: null },
    orderBy: { version: "desc" },
    select: questionnaireSelect,
  });
  if (!questionnaire) {
    throw new SellMobileError(404, "QUESTIONNAIRE_UNAVAILABLE", "The condition questionnaire is not available yet.");
  }
  return questionnaire;
}

export function listAdminBrands() {
  return prisma.sellMobileBrand.findMany({ orderBy: { name: "asc" } });
}

export function listAdminModels(brandId: string) {
  return prisma.sellMobileModel.findMany({ where: { brandId }, orderBy: { name: "asc" } });
}

export function listAdminVariants(modelId: string) {
  return prisma.sellMobileVariant.findMany({
    where: { modelId },
    orderBy: [{ ramGb: "asc" }, { storageGb: "asc" }],
  });
}

export function listAdminCities() {
  return prisma.sellMobileCity.findMany({ orderBy: [{ state: "asc" }, { name: "asc" }] });
}

export async function listAdminQuestionnaires() {
  const rows = await prisma.sellMobileQuestionnaireVersion.findMany({
    orderBy: [{ questionnaireKey: "asc" }, { version: "desc" }],
    take: 500,
    include: {
      model: { select: { id: true, name: true } },
      variant: { select: { id: true, ramGb: true, storageGb: true, model: { select: { id: true, name: true } } } },
    },
  });
  return rows.map(row => {
    const definition = questionnaireDefinitionSchema.safeParse(row.definition);
    return {
      id: row.id,
      questionnaireKey: row.questionnaireKey,
      version: row.version,
      status: row.status,
      model: row.model,
      variant: row.variant,
      publishedAt: row.publishedAt,
      createdAt: row.createdAt,
      definition: row.definition,
      definitionSummary: definition.success
        ? {
          title: definition.data.title,
          description: definition.data.description ?? null,
          questionCount: definition.data.questions.length,
        }
        : { title: null, description: null, questionCount: 0, invalid: true },
    };
  });
}

export async function createBrand(input: BrandCreate) {
  return prisma.sellMobileBrand.create({
    data: { name: input.name, normalizedKey: normalizedKey(input.name) },
  });
}

export async function updateBrand(id: string, input: BrandUpdate) {
  return prisma.sellMobileBrand.update({
    where: { id },
    data: {
      ...(input.name ? { name: input.name, normalizedKey: normalizedKey(input.name) } : {}),
      ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
    },
  });
}

export async function createModel(brandId: string, input: ModelCreate) {
  const brand = await prisma.sellMobileBrand.findFirst({ where: { id: brandId, isActive: true }, select: { id: true } });
  if (!brand) throw new SellMobileError(404, "BRAND_NOT_FOUND", "The selected brand is unavailable.");
  return prisma.sellMobileModel.create({
    data: { brandId, name: input.name, normalizedKey: normalizedKey(input.name) },
  });
}

export function updateModel(id: string, input: ModelUpdate) {
  return prisma.sellMobileModel.update({
    where: { id },
    data: {
      ...(input.name ? { name: input.name, normalizedKey: normalizedKey(input.name) } : {}),
      ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
    },
  });
}

export async function createVariant(modelId: string, input: VariantCreate) {
  const model = await prisma.sellMobileModel.findFirst({
    where: { id: modelId, isActive: true, brand: { isActive: true } },
    select: { id: true },
  });
  if (!model) throw new SellMobileError(404, "MODEL_NOT_FOUND", "The selected model is unavailable.");
  return prisma.sellMobileVariant.create({
    data: { modelId, ramGb: input.ramGb, storageGb: input.storageGb, regionCode: input.regionCode },
  });
}

export function updateVariant(id: string, input: VariantUpdate) {
  return prisma.sellMobileVariant.update({ where: { id }, data: { isActive: input.isActive } });
}

export function createCity(input: CityCreate) {
  return prisma.sellMobileCity.create({ data: input });
}

export function updateCity(id: string, input: CityUpdate) {
  return prisma.sellMobileCity.update({ where: { id }, data: input });
}

export async function createQuestionnaire(input: QuestionnaireCreate) {
  if (input.variantId) {
    const variant = await prisma.sellMobileVariant.findFirst({
      where: { id: input.variantId, isActive: true, model: { isActive: true, brand: { isActive: true } } },
      select: { id: true },
    });
    if (!variant) throw new SellMobileError(404, "VARIANT_NOT_FOUND", "The selected active variant was not found.");
  }
  if (input.modelId) {
    const model = await prisma.sellMobileModel.findFirst({
      where: { id: input.modelId, isActive: true, brand: { isActive: true } },
      select: { id: true },
    });
    if (!model) throw new SellMobileError(404, "MODEL_NOT_FOUND", "The selected active model was not found.");
  }
  return prisma.sellMobileQuestionnaireVersion.create({
    data: {
      questionnaireKey: "mobile-condition",
      version: input.version,
      scopeKey: input.variantId ? `variant:${input.variantId}` : input.modelId ? `model:${input.modelId}` : "global",
      modelId: input.modelId,
      variantId: input.variantId,
      definition: input.definition,
    },
  });
}

export async function publishQuestionnaire(id: string) {
  return prisma.$transaction(async transaction => {
    const target = await transaction.sellMobileQuestionnaireVersion.findUnique({
      where: { id },
      select: { id: true, status: true, modelId: true, variantId: true, scopeKey: true },
    });
    if (!target) throw new SellMobileError(404, "QUESTIONNAIRE_NOT_FOUND", "The questionnaire version was not found.");
    if (target.status !== "DRAFT") {
      throw new SellMobileError(409, "QUESTIONNAIRE_IMMUTABLE", "Only a draft questionnaire can be published.");
    }

    await transaction.sellMobileQuestionnaireVersion.updateMany({
      where: {
        questionnaireKey: "mobile-condition",
        status: "PUBLISHED",
        scopeKey: target.scopeKey,
      },
      data: { status: "RETIRED" },
    });
    return transaction.sellMobileQuestionnaireVersion.update({
      where: { id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
  });
}
