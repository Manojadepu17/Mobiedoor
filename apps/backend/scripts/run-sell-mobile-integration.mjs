import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register } from "tsx/esm/api";
import { config as loadDotenv } from "dotenv";

register();

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
loadDotenv({ path: resolve(backendRoot, ".env") });

const { validateSellMobileTestDatabaseUrl } = await import(
  "../src/sell-mobile/integration/database-url.ts"
);
const require = createRequire(import.meta.url);

export function validateLauncherEnvironment(environment) {
  return validateSellMobileTestDatabaseUrl(
    environment.SELL_MOBILE_TEST_DATABASE_URL,
  );
}

export function createChildEnvironment(validatedUrl, parentEnvironment) {
  const childEnvironment = { ...parentEnvironment };
  delete childEnvironment.DATABASE_URL;
  delete childEnvironment.TEST_DATABASE_URL;
  childEnvironment.SELL_MOBILE_TEST_DATABASE_URL = validatedUrl;
  childEnvironment.DATABASE_URL = validatedUrl;
  return childEnvironment;
}

export function runSellMobileIntegration(environment = process.env) {
  let validatedUrl;
  try {
    validatedUrl = validateLauncherEnvironment(environment);
  } catch {
    console.error(
      "Sell Mobile integration launch blocked: SELL_MOBILE_TEST_DATABASE_URL is missing or invalid.",
    );
    return 1;
  }

  let vitestCli;
  try {
    vitestCli = require.resolve("vitest/vitest.mjs");
  } catch {
    console.error("Sell Mobile integration launch blocked: Vitest is unavailable.");
    return 1;
  }

  const configPath = resolve(
    backendRoot,
    "vitest.sell-mobile.integration.config.ts",
  );
  const child = spawnSync(
    process.execPath,
    [vitestCli, "run", "--config", configPath],
    {
      cwd: backendRoot,
      env: createChildEnvironment(validatedUrl, environment),
      stdio: "inherit",
      windowsHide: true,
    },
  );

  if (child.error) {
    console.error("Sell Mobile integration test process could not be started.");
    return 1;
  }

  return child.status ?? 1;
}

const invokedPath = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : undefined;

if (invokedPath === import.meta.url) {
  loadDotenv({ path: resolve(backendRoot, ".env") });
  process.exitCode = runSellMobileIntegration();
}
