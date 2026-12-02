import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import {
  createChildEnvironment,
  validateLauncherEnvironment,
} from "./run-sell-mobile-integration.mjs";

const backendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const launcherPath = resolve(
  backendRoot,
  "scripts/run-sell-mobile-integration.mjs",
);

describe("Sell Mobile integration launcher", () => {
  it("uses only the dedicated variable and preserves the parent environment", () => {
    const parentEnvironment = {
      SELL_MOBILE_TEST_DATABASE_URL:
        "mysql://127.0.0.1:3306/mobiedoor_sell_test",
      DATABASE_URL: "inherited-database-url",
      TEST_DATABASE_URL: "inherited-test-database-url",
      NODE_ENV: "development",
    };

    assert.throws(
      () =>
        validateLauncherEnvironment({
          DATABASE_URL: "mysql://127.0.0.1/mobiedoor_sell_test",
          TEST_DATABASE_URL: "mysql://127.0.0.1/mobiedoor_test",
        }),
      /SELL_MOBILE_TEST_DATABASE_URL is required/,
    );

    const childEnvironment = createChildEnvironment(
      validateLauncherEnvironment(parentEnvironment),
      parentEnvironment,
    );

    assert.equal(
      childEnvironment.DATABASE_URL,
      "mysql://127.0.0.1:3306/mobiedoor_sell_test",
    );
    assert.equal(childEnvironment.TEST_DATABASE_URL, undefined);
    assert.equal(
      childEnvironment.SELL_MOBILE_TEST_DATABASE_URL,
      "mysql://127.0.0.1:3306/mobiedoor_sell_test",
    );
    assert.equal(parentEnvironment.DATABASE_URL, "inherited-database-url");
    assert.equal(parentEnvironment.TEST_DATABASE_URL, "inherited-test-database-url");
  });

  it("fails closed without printing credentials or starting Vitest", () => {
    const username = "private-launch-user";
    const password = "private-launch-password";
    const environment = { ...process.env };
    environment.SELL_MOBILE_TEST_DATABASE_URL = "invalid-test-database-url";
    environment.DATABASE_URL =
      `mysql://${username}:${password}@127.0.0.1/mobiedoor_sell_test`;
    environment.TEST_DATABASE_URL =
      `mysql://${username}:${password}@127.0.0.1/mobiedoor_test`;

    const result = spawnSync(process.execPath, [launcherPath], {
      cwd: backendRoot,
      env: environment,
      encoding: "utf8",
      windowsHide: true,
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /SELL_MOBILE_TEST_DATABASE_URL is missing or invalid/);
    assert.doesNotMatch(result.stdout, /RUN v/);
    assert.ok(!result.stderr.includes(username));
    assert.ok(!result.stderr.includes(password));
    assert.ok(!result.stderr.includes(environment.DATABASE_URL));
    assert.ok(!result.stderr.includes(environment.TEST_DATABASE_URL));
  });

  it("restricts Vitest to the dedicated integration files and setup", async () => {
    const { default: config } = await import(
      "../vitest.sell-mobile.integration.config.ts"
    );

    assert.deepEqual(config.test?.include, [
      "src/sell-mobile/integration/**/*.integration.test.ts",
    ]);
    assert.deepEqual(config.test?.setupFiles, [
      "src/sell-mobile/integration/setup.ts",
    ]);
    assert.equal(config.test?.fileParallelism, false);
  });
});
