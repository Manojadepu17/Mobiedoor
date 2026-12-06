const productionFrontendOrigin = "https://www.mobedoor.com";
const productionFrontendOrigins = new Set([
  "https://mobedoor.com",
  "https://mobiedoor.vercel.app",
  productionFrontendOrigin,
]);

function parseOrigin(value: string, settingName: string) {
  let url: URL;
  try {
    if (value.includes("*")) throw new Error();
    url = new URL(value);
  } catch {
    throw new Error(`${settingName} must contain valid HTTP or HTTPS origins.`);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${settingName} must contain valid HTTP or HTTPS origins.`);
  }
  return url;
}

export function resolveFrontendOrigins(
  frontendUrl: string,
  deploymentEnvironment: string,
  isProductionRuntime: boolean,
  additionalOrigins: string | undefined,
) {
  const primaryUrl = parseOrigin(frontendUrl, "FRONTEND_URL");
  const frontendOrigins = new Set([primaryUrl.origin]);

  if (isProductionRuntime && primaryUrl.protocol !== "https:") {
    throw new Error("FRONTEND_URL must use HTTPS in production.");
  }

  if (!isProductionRuntime && ["localhost", "127.0.0.1"].includes(primaryUrl.hostname)) {
    const loopbackAlias = new URL(primaryUrl);
    loopbackAlias.hostname = primaryUrl.hostname === "localhost" ? "127.0.0.1" : "localhost";
    frontendOrigins.add(loopbackAlias.origin);
  }

  if (deploymentEnvironment === "preview" && productionFrontendOrigins.has(primaryUrl.origin)) {
    throw new Error("Preview frontend origins must not use a Production origin.");
  }

  if (deploymentEnvironment === "production") {
    frontendOrigins.add(productionFrontendOrigin);
  }

  if (additionalOrigins?.trim()) {
    if (deploymentEnvironment !== "preview") {
      throw new Error("FRONTEND_ALLOWED_ORIGINS can only be configured for Preview deployments.");
    }

    for (const value of additionalOrigins.split(",")) {
      const originValue = value.trim();
      if (!originValue) {
        throw new Error("FRONTEND_ALLOWED_ORIGINS must contain only exact origins.");
      }
      const url = parseOrigin(originValue, "FRONTEND_ALLOWED_ORIGINS");
      if (url.pathname !== "/" || url.search || url.hash) {
        throw new Error("FRONTEND_ALLOWED_ORIGINS must contain exact origins without paths or queries.");
      }
      if (isProductionRuntime && url.protocol !== "https:") {
        throw new Error("FRONTEND_ALLOWED_ORIGINS must use HTTPS in production.");
      }
      if (productionFrontendOrigins.has(url.origin)) {
        throw new Error("Preview frontend origins must not include a Production origin.");
      }
      frontendOrigins.add(url.origin);
    }
  }

  return {
    frontendUrl: primaryUrl.origin,
    frontendOrigins: [...frontendOrigins],
  };
}
