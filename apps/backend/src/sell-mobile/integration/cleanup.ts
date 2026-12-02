import type { Prisma, PrismaClient } from "@prisma/client";
import {
  type SellMobileFixtureModel,
  type SellMobileFixtureRecord,
  SellMobileFixtureRegistry,
} from "./fixtures.js";

export interface SellMobileFixtureCleanupStore {
  deleteMany(model: SellMobileFixtureModel, identifiers: readonly string[]): Promise<number>;
  findExistingIdentifiers(
    model: SellMobileFixtureModel,
    identifiers: readonly string[],
  ): Promise<string[]>;
}

export interface SellMobileFixtureCleanupDatabase {
  readonly store: SellMobileFixtureCleanupStore;
  transaction<T>(
    operation: (store: SellMobileFixtureCleanupStore) => Promise<T>,
  ): Promise<T>;
}

type FixturePrismaDelegates = Pick<Prisma.TransactionClient, SellMobileFixtureModel>;

function createPrismaCleanupStore(
  client: FixturePrismaDelegates,
): SellMobileFixtureCleanupStore {
  return {
    async deleteMany(model, identifiers) {
      const ids = [...identifiers];
      switch (model) {
        case "user": return (await client.user.deleteMany({ where: { id: { in: ids } } })).count;
        case "session": return (await client.session.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileBrand": return (await client.sellMobileBrand.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileModel": return (await client.sellMobileModel.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileVariant": return (await client.sellMobileVariant.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileCity": return (await client.sellMobileCity.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileQuestionnaireVersion": return (await client.sellMobileQuestionnaireVersion.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileValuationSession": return (await client.sellMobileValuationSession.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileQuote": return (await client.sellMobileQuote.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileServiceabilityPin": return (await client.sellMobileServiceabilityPin.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobilePhoneVerification": return (await client.sellMobilePhoneVerification.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileRequest": return (await client.sellMobileRequest.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileInspection": return (await client.sellMobileInspection.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileInspectionEvidence": return (await client.sellMobileInspectionEvidence.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileRequestOffer": return (await client.sellMobileRequestOffer.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileRequestStatusHistory": return (await client.sellMobileRequestStatusHistory.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileHandover": return (await client.sellMobileHandover.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileMarketObservation": return (await client.sellMobileMarketObservation.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobilePricingPolicy": return (await client.sellMobilePricingPolicy.deleteMany({ where: { id: { in: ids } } })).count;
        case "sellMobileFeatureState": return (await client.sellMobileFeatureState.deleteMany({ where: { key: { in: ids } } })).count;
      }
    },
    async findExistingIdentifiers(model, identifiers) {
      const ids = [...identifiers];
      switch (model) {
        case "user": return (await client.user.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "session": return (await client.session.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileBrand": return (await client.sellMobileBrand.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileModel": return (await client.sellMobileModel.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileVariant": return (await client.sellMobileVariant.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileCity": return (await client.sellMobileCity.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileQuestionnaireVersion": return (await client.sellMobileQuestionnaireVersion.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileValuationSession": return (await client.sellMobileValuationSession.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileQuote": return (await client.sellMobileQuote.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileServiceabilityPin": return (await client.sellMobileServiceabilityPin.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobilePhoneVerification": return (await client.sellMobilePhoneVerification.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileRequest": return (await client.sellMobileRequest.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileInspection": return (await client.sellMobileInspection.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileInspectionEvidence": return (await client.sellMobileInspectionEvidence.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileRequestOffer": return (await client.sellMobileRequestOffer.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileRequestStatusHistory": return (await client.sellMobileRequestStatusHistory.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileHandover": return (await client.sellMobileHandover.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileMarketObservation": return (await client.sellMobileMarketObservation.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobilePricingPolicy": return (await client.sellMobilePricingPolicy.findMany({ where: { id: { in: ids } }, select: { id: true } })).map(row => row.id);
        case "sellMobileFeatureState": return (await client.sellMobileFeatureState.findMany({ where: { key: { in: ids } }, select: { key: true } })).map(row => row.key);
      }
    },
  };
}

export function createSellMobileFixtureCleanupDatabase(
  prisma: PrismaClient,
): SellMobileFixtureCleanupDatabase {
  return {
    store: createPrismaCleanupStore(prisma),
    transaction: operation =>
      prisma.$transaction(transaction =>
        operation(createPrismaCleanupStore(transaction)),
      ),
  };
}

export async function cleanupSellMobileFixtures(
  database: SellMobileFixtureCleanupDatabase,
  registry: SellMobileFixtureRegistry,
) {
  const cleanupOrder = registry.sealForCleanup();
  if (cleanupOrder.length === 0) return;

  await database.transaction(async store => {
    for (const record of cleanupOrder) {
      await store.deleteMany(record.model, [record.id]);
    }
  });

  for (const record of cleanupOrder) {
    const remaining = await database.store.findExistingIdentifiers(
      record.model,
      [record.id],
    );
    if (remaining.length > 0) {
      throw new Error(
        `Sell Mobile cleanup could not verify removal of a registered ${record.model} fixture.`,
      );
    }
  }
}
