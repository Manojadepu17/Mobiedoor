import { afterAll, beforeAll } from "vitest";
import { validateSellMobileTestDatabaseUrl } from "./database-url.js";

const expectedDatabaseName = "mobiedoor_sell_test";
const expectedMigrationNames = [
  "20261104110348_init",
  "20261104112747_add_contact_enquiries",
  "20261104120000_phase4_admin_security",
  "20261104124000_phase4_operations",
  "20261107170000_add_customer_role",
  "20261107173000_add_initial_setup_state",
  "20261110183000_add_stock_quantity_after_inventory_adjustment",
  "20261110194000_restrict_product_deletion_with_inventory_history",
  "20261129171500_sell_mobile_foundation",
  "20261129203000_sell_mobile_lifecycle",
];
const requiredTableNames = [
  "_prisma_migrations",
  "sell_mobile_brands",
  "sell_mobile_models",
  "sell_mobile_variants",
  "sell_mobile_cities",
  "sell_mobile_questionnaire_versions",
  "sell_mobile_valuation_sessions",
  "sell_mobile_quotes",
  "sell_mobile_requests",
  "sell_mobile_serviceability_pins",
  "sell_mobile_phone_verifications",
  "sell_mobile_inspections",
  "sell_mobile_inspection_evidence",
  "sell_mobile_request_offers",
  "sell_mobile_request_status_history",
  "sell_mobile_handovers",
  "sell_mobile_payments",
  "sell_mobile_market_observations",
  "sell_mobile_pricing_policies",
  "sell_mobile_feature_state",
];

const validatedUrl = validateSellMobileTestDatabaseUrl(
  process.env.SELL_MOBILE_TEST_DATABASE_URL,
);
if (process.env.DATABASE_URL !== validatedUrl) {
  throw new Error(
    "Sell Mobile integration tests require the launcher-validated database environment.",
  );
}

export const inMemorySellMobileTestState = {
  verificationCodes: new Map<string, string>(),
  smsFailuresRemaining: 0,
  evidence: new Map<
    string,
    { fileName: string; contentType: string; bytes: Buffer }
  >(),
};

let prisma:
  | typeof import("../../lib/prisma.js").prisma
  | undefined;
let resetProviders: (() => void) | undefined;

async function runReadOnlyPreflight(client: NonNullable<typeof prisma>) {
  let databaseIdentity: Array<{ databaseName: string | null }>;
  try {
    databaseIdentity = await client.$queryRaw<
      Array<{ databaseName: string | null }>
    >`SELECT DATABASE() AS databaseName`;
  } catch {
    throw new Error("Sell Mobile preflight could not verify database identity.");
  }

  if (
    databaseIdentity.length !== 1 ||
    databaseIdentity[0]?.databaseName !== expectedDatabaseName
  ) {
    throw new Error("Sell Mobile preflight selected an unapproved database.");
  }

  let tableRows: Array<{ tableName: string }>;
  try {
    tableRows = await client.$queryRaw<Array<{ tableName: string }>>`
      SELECT TABLE_NAME AS tableName
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'
    `;
  } catch {
    throw new Error("Sell Mobile preflight could not inspect database tables.");
  }

  const actualTableNames = new Set(tableRows.map(row => row.tableName));
  const missingTableNames = requiredTableNames.filter(
    tableName => !actualTableNames.has(tableName),
  );
  if (missingTableNames.length > 0) {
    throw new Error(
      `Sell Mobile preflight found missing required tables: ${missingTableNames.join(", ")}.`,
    );
  }

  let migrationRows: Array<{
    migrationName: string;
    finishedAt: Date | null;
    rolledBackAt: Date | null;
    logs: string | null;
  }>;
  try {
    migrationRows = await client.$queryRaw<
      Array<{
        migrationName: string;
        finishedAt: Date | null;
        rolledBackAt: Date | null;
        logs: string | null;
      }>
    >`
      SELECT
        migration_name AS migrationName,
        finished_at AS finishedAt,
        rolled_back_at AS rolledBackAt,
        logs
      FROM _prisma_migrations
      ORDER BY started_at, migration_name
    `;
  } catch {
    throw new Error("Sell Mobile preflight could not inspect migration history.");
  }

  const actualMigrationNames = migrationRows.map(row => row.migrationName);
  if (
    actualMigrationNames.length !== expectedMigrationNames.length ||
    actualMigrationNames.some(
      (migrationName, index) =>
        migrationName !== expectedMigrationNames[index],
    )
  ) {
    throw new Error(
      "Sell Mobile preflight found missing, duplicate, unexpected, or out-of-order migrations.",
    );
  }

  const unfinishedMigrations = migrationRows
    .filter(
      row =>
        row.finishedAt === null ||
        row.rolledBackAt !== null ||
        row.logs !== null,
    )
    .map(row => row.migrationName);
  if (unfinishedMigrations.length > 0) {
    throw new Error(
      `Sell Mobile preflight found failed, rolled-back, or unfinished migrations: ${unfinishedMigrations.join(", ")}.`,
    );
  }

  let featureStateRows: Array<{ key: string }>;
  let pricingPolicyRows: Array<{ id: string }>;
  try {
    [featureStateRows, pricingPolicyRows] = await Promise.all([
      client.$queryRaw<Array<{ key: string }>>`
        SELECT \`key\` FROM sell_mobile_feature_state WHERE \`key\` = 'global' LIMIT 1
      `,
      client.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM sell_mobile_pricing_policies WHERE id = 'global' LIMIT 1
      `,
    ]);
  } catch {
    throw new Error("Sell Mobile preflight could not inspect global singleton rows.");
  }

  if (featureStateRows.length > 0 || pricingPolicyRows.length > 0) {
    throw new Error(
      "Sell Mobile preflight found an existing global feature-state or pricing-policy row; refusing to alter existing data.",
    );
  }
}

beforeAll(async () => {
  const prismaModule = await import("../../lib/prisma.js");
  const providers = await import("../provider-adapters.js");
  prisma = prismaModule.prisma;
  await runReadOnlyPreflight(prisma);

  providers.configureSellMobileSmsProvider({
    name: "sell-mobile-integration-memory-sms",
    async sendVerification(input) {
      if (inMemorySellMobileTestState.smsFailuresRemaining > 0) {
        inMemorySellMobileTestState.smsFailuresRemaining -= 1;
        throw new Error("In-memory SMS delivery failure.");
      }
      inMemorySellMobileTestState.verificationCodes.set(
        input.phoneNumber,
        input.code,
      );
    },
  });
  providers.configureSellMobileEvidenceStorageProvider({
    name: "sell-mobile-integration-memory-evidence",
    async upload(input) {
      const storageKey = `sell-mobile-test/${inMemorySellMobileTestState.evidence.size + 1}`;
      inMemorySellMobileTestState.evidence.set(storageKey, {
        fileName: input.fileName,
        contentType: input.contentType,
        bytes: Buffer.from(input.bytes),
      });
      return { storageKey };
    },
    async getTemporaryAccessUrl(storageKey) {
      if (!inMemorySellMobileTestState.evidence.has(storageKey)) {
        throw new Error("Evidence is not present in the in-memory test provider.");
      }

      return {
        url: `memory://sell-mobile-evidence/${encodeURIComponent(storageKey)}`,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      };
    },
  });
  providers.configureSellMobileMarketDataProvider({
    name: "sell-mobile-integration-memory-market-data",
    async fetchObservations() {
      return [];
    },
  });
  providers.configureSellMobilePaymentProvider(undefined);

  resetProviders = () => {
    providers.configureSellMobileSmsProvider(undefined);
    providers.configureSellMobileEvidenceStorageProvider(undefined);
    providers.configureSellMobileMarketDataProvider(undefined);
    providers.configureSellMobilePaymentProvider(undefined);
    inMemorySellMobileTestState.verificationCodes.clear();
    inMemorySellMobileTestState.smsFailuresRemaining = 0;
    inMemorySellMobileTestState.evidence.clear();
  };
}, 30_000);

afterAll(async () => {
  resetProviders?.();
  if (prisma) {
    await prisma.$disconnect();
  }
});
