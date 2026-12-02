const allowedHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);

function getRawHostname(authority: string) {
  const hostAndPort = authority.slice(authority.lastIndexOf("@") + 1);
  if (hostAndPort.startsWith("[")) {
    const closingBracket = hostAndPort.indexOf("]");
    return closingBracket === -1 ? "" : hostAndPort.slice(0, closingBracket + 1).toLowerCase();
  }

  const portSeparator = hostAndPort.lastIndexOf(":");
  return (portSeparator === -1 ? hostAndPort : hostAndPort.slice(0, portSeparator)).toLowerCase();
}

function validateLocalTestDatabaseUrl(value: string | undefined, variableName: string, databaseName: string) {
  const databasePath = `/${databaseName}`;
  if (!value?.trim()) {
    throw new Error(`${variableName} is required for database integration tests.`);
  }

  const url = value.trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`${variableName} must target local MySQL database ${databaseName}.`);
  }

  const urlParts = url.match(/^[a-z][a-z\d+.-]*:\/\/([^/?#]*)([^?#]*)/i);
  if (!urlParts) throw new Error(`${variableName} must target local MySQL database ${databaseName}.`);

  if (
    parsed.protocol !== "mysql:" ||
    !allowedHosts.has(getRawHostname(urlParts[1])) ||
    urlParts[2] !== databasePath ||
    parsed.pathname !== databasePath
  ) {
    throw new Error(`${variableName} must target local MySQL database ${databaseName}.`);
  }

  return url;
}

export function validateTestDatabaseUrl(value: string | undefined) {
  return validateLocalTestDatabaseUrl(value, "TEST_DATABASE_URL", "mobiedoor_test");
}

export function validateSellMobileTestDatabaseUrl(value: string | undefined) {
  return validateLocalTestDatabaseUrl(value, "SELL_MOBILE_TEST_DATABASE_URL", "mobiedoor_sell_test");
}
