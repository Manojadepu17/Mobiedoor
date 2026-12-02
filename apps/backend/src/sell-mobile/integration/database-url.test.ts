import { describe, expect, it } from "vitest";
import { validateSellMobileTestDatabaseUrl } from "./database-url.js";

describe("Sell Mobile integration database URL validation", () => {
  it("requires SELL_MOBILE_TEST_DATABASE_URL", () => {
    expect(() => validateSellMobileTestDatabaseUrl(undefined)).toThrow(
      "SELL_MOBILE_TEST_DATABASE_URL is required for database integration tests.",
    );
    expect(() => validateSellMobileTestDatabaseUrl("")).toThrow(
      "SELL_MOBILE_TEST_DATABASE_URL is required for database integration tests.",
    );
    expect(() => validateSellMobileTestDatabaseUrl(" \t ")).toThrow(
      "SELL_MOBILE_TEST_DATABASE_URL is required for database integration tests.",
    );
  });

  it.each([
    ["default MySQL port", "mysql://127.0.0.1/mobiedoor_sell_test"],
    ["explicit MySQL port", "mysql://127.0.0.1:3306/mobiedoor_sell_test"],
    ["URL-encoded credentials", "mysql://test-user:p%40ssword@127.0.0.1:3306/mobiedoor_sell_test"],
  ])("accepts the approved local database URL with %s", (_description, connectionUrl) => {
    expect(validateSellMobileTestDatabaseUrl(connectionUrl)).toBe(connectionUrl);
  });

  it.each([
    ["malformed URL", "not-a-database-url"],
    ["malformed IPv6 authority", "mysql://[127.0.0.1/mobiedoor_sell_test"],
    ["missing authority", "mysql:///mobiedoor_sell_test"],
    ["missing database path", "mysql://127.0.0.1"],
    ["uppercase protocol", "MYSQL://127.0.0.1/mobiedoor_sell_test"],
    ["unsupported protocol", "postgresql://127.0.0.1/mobiedoor_sell_test"],
    ["unsupported MySQL protocol variant", "mysql+srv://127.0.0.1/mobiedoor_sell_test"],
  ])("rejects a %s", (_description, connectionUrl) => {
    expect(() => validateSellMobileTestDatabaseUrl(connectionUrl)).toThrow(
      "SELL_MOBILE_TEST_DATABASE_URL must target MySQL at 127.0.0.1/mobiedoor_sell_test using the default port or port 3306.",
    );
  });

  it.each([
    ["localhost", "localhost"],
    ["IPv6 loopback", "[::1]"],
    ["remote host", "db.example.com"],
    ["alternate loopback address", "127.0.0.2"],
    ["shortened IPv4 address", "127.1"],
    ["integer IPv4 address", "2130706433"],
    ["octal IPv4 address", "0177.0.0.1"],
    ["hexadecimal IPv4 address", "0x7f000001"],
    ["zero-padded IPv4 address", "127.000.000.001"],
    ["host with a trailing dot", "127.0.0.1."],
    ["hostname lookalike", "127.0.0.1.example.com"],
    ["host suffix lookalike", "127.0.0.1.evil"],
    ["user-info host lookalike", "127.0.0.1@evil.example"],
  ])("rejects %s", (_description, host) => {
    expect(() =>
      validateSellMobileTestDatabaseUrl(`mysql://${host}/mobiedoor_sell_test`),
    ).toThrow(
      "SELL_MOBILE_TEST_DATABASE_URL must target MySQL at 127.0.0.1/mobiedoor_sell_test using the default port or port 3306.",
    );
  });

  it.each(["3307", "33060", "80", "03306"])(
    "rejects unexpected port %s",
    port => {
      expect(() =>
        validateSellMobileTestDatabaseUrl(
          `mysql://127.0.0.1:${port}/mobiedoor_sell_test`,
        ),
      ).toThrow(
        "SELL_MOBILE_TEST_DATABASE_URL must target MySQL at 127.0.0.1/mobiedoor_sell_test using the default port or port 3306.",
      );
    },
  );

  it.each([
    ["mobiedoor_test", "/mobiedoor_test"],
    ["application database", "/mobiedoor"],
    ["production database", "/mobiedoor_prod"],
    ["other database", "/other_database"],
    ["percent-encoded name", "/mobiedoor_%73ell_test"],
    ["encoded slash", "/mobiedoor_sell_test%2Fother"],
    ["additional path segment", "/mobiedoor_sell_test/other"],
    ["trailing slash", "/mobiedoor_sell_test/"],
    ["dot segment", "/other/../mobiedoor_sell_test"],
  ])("rejects %s", (_description, path) => {
    expect(() =>
      validateSellMobileTestDatabaseUrl(`mysql://127.0.0.1${path}`),
    ).toThrow(
      "SELL_MOBILE_TEST_DATABASE_URL must target MySQL at 127.0.0.1/mobiedoor_sell_test using the default port or port 3306.",
    );
  });

  it.each([
    ["SSL query parameter", "?ssl-mode=REQUIRED"],
    ["connection query parameter", "?connection_limit=5"],
    ["empty query delimiter", "?"],
    ["fragment", "#database"],
    ["empty fragment delimiter", "#"],
  ])("rejects an unexpected %s", (_description, suffix) => {
    expect(() =>
      validateSellMobileTestDatabaseUrl(
        `mysql://127.0.0.1/mobiedoor_sell_test${suffix}`,
      ),
    ).toThrow(
      "SELL_MOBILE_TEST_DATABASE_URL must target MySQL at 127.0.0.1/mobiedoor_sell_test using the default port or port 3306.",
    );
  });

  it("does not include credentials or the supplied URL in validation errors", () => {
    const username = "private-test-user";
    const password = "private-test-password";
    const connectionUrl =
      `mysql://${username}:${password}@remote.example.com/mobiedoor_sell_test`;

    let validationError: unknown;
    try {
      validateSellMobileTestDatabaseUrl(connectionUrl);
    } catch (error) {
      validationError = error;
    }

    expect(validationError).toBeInstanceOf(Error);
    if (!(validationError instanceof Error)) {
      throw new Error("Expected URL validation to fail.");
    }

    const message = validationError.message;
    expect(message).not.toContain(username);
    expect(message).not.toContain(password);
    expect(message).not.toContain(connectionUrl);
  });
});
