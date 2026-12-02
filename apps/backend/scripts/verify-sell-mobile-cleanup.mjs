import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { register } from "tsx/esm/api";

register();

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
config({ path: resolve(backendRoot, ".env") });

const { validateSellMobileTestDatabaseUrl } = await import(
  "../src/sell-mobile/integration/database-url.ts"
);

const requiredTables = [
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

let prisma;

try {
  const validatedUrl = validateSellMobileTestDatabaseUrl(
    process.env.SELL_MOBILE_TEST_DATABASE_URL,
  );

  process.env.DATABASE_URL = validatedUrl;
  prisma = new PrismaClient();

  const identity = await prisma.$queryRaw`
    SELECT DATABASE() AS databaseName
  `;

  if (
    identity.length !== 1 ||
    identity[0].databaseName !== "mobiedoor_sell_test"
  ) {
    throw new Error("Database identity check failed. Verification stopped.");
  }

  console.log("Database identity: mobiedoor_sell_test");

  const tableRows = await prisma.$queryRaw`
    SELECT TABLE_NAME AS tableName
    FROM information_schema.TABLES
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_TYPE = 'BASE TABLE'
  `;

  const actualTables = new Set(tableRows.map(row => row.tableName));
  const missingTables = requiredTables.filter(
    table => !actualTables.has(table),
  );

  if (missingTables.length > 0) {
    throw new Error(
      `Required tables are missing: ${missingTables.join(", ")}`,
    );
  }

  console.log(`Table verification: ${requiredTables.length}/19 present`);
  console.log("");
  console.log("Sell Mobile table record counts:");

  let totalRows = 0n;
  let tablesWithRows = 0;

  for (const table of requiredTables) {
    const result = await prisma.$queryRawUnsafe(
      `SELECT COUNT(*) AS rowCount FROM \`${table}\``,
    );

    const count = BigInt(result[0].rowCount.toString());
    totalRows += count;

    if (count > 0n) {
      tablesWithRows += 1;
    }

    console.log(`${table}: ${count.toString()}`);
  }

  console.log("");
  console.log(`Tables containing records: ${tablesWithRows}/19`);
  console.log(`Total Sell Mobile records: ${totalRows.toString()}`);

  if (totalRows === 0n) {
    console.log("RESULT: PASS — all 19 Sell Mobile tables are empty.");
  } else {
    console.log("RESULT: REVIEW — records remain in one or more tables.");
  }
} catch (error) {
  console.error(
    "RESULT: VERIFICATION FAILED —",
    error instanceof Error ? error.message : "Unknown error",
  );
  process.exitCode = 1;
} finally {
  if (prisma) {
    await prisma.$disconnect();
  }
}
