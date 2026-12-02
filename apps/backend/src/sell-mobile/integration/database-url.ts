const databasePath = "/mobiedoor_sell_test";
const requiredVariableName = "SELL_MOBILE_TEST_DATABASE_URL";
const invalidUrlMessage =
  "SELL_MOBILE_TEST_DATABASE_URL must target MySQL at 127.0.0.1/mobiedoor_sell_test using the default port or port 3306.";

export function validateSellMobileTestDatabaseUrl(value: string | undefined): string {
  if (!value?.trim()) {
    throw new Error(`${requiredVariableName} is required for database integration tests.`);
  }

  const connectionUrl = value.trim();
  const parts = connectionUrl.match(/^mysql:\/\/([^/?#]*)([^?#]*)(\?[^#]*)?(#.*)?$/);
  if (!parts || parts[3] !== undefined || parts[4] !== undefined) {
    throw new Error(invalidUrlMessage);
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(connectionUrl);
  } catch {
    throw new Error(invalidUrlMessage);
  }

  const authority = parts[1];
  const hostAndPort = authority.slice(authority.lastIndexOf("@") + 1);
  const isApprovedHost =
    hostAndPort === "127.0.0.1" || hostAndPort === "127.0.0.1:3306";

  if (
    parsedUrl.protocol !== "mysql:" ||
    parsedUrl.hostname !== "127.0.0.1" ||
    (parsedUrl.port !== "" && parsedUrl.port !== "3306") ||
    !isApprovedHost ||
    parts[2] !== databasePath ||
    parsedUrl.pathname !== databasePath
  ) {
    throw new Error(invalidUrlMessage);
  }

  return connectionUrl;
}
