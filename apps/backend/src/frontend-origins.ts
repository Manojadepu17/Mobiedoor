const productionFrontendOrigin = "https://www.mobedoor.com";

export function resolveFrontendOrigins(frontendUrl: string, isProduction: boolean) {
  if (frontendUrl.includes("*")) {
    throw new Error("FRONTEND_URL must use an exact HTTP or HTTPS origin.");
  }

  const parsedFrontendUrl = new URL(frontendUrl);
  const frontendOrigins = new Set([parsedFrontendUrl.origin]);

  if (!["http:", "https:"].includes(parsedFrontendUrl.protocol)) {
    throw new Error("FRONTEND_URL must use http or https.");
  }
  if (!isProduction && ["localhost", "127.0.0.1"].includes(parsedFrontendUrl.hostname)) {
    const loopbackAlias = new URL(parsedFrontendUrl);
    loopbackAlias.hostname = parsedFrontendUrl.hostname === "localhost" ? "127.0.0.1" : "localhost";
    frontendOrigins.add(loopbackAlias.origin);
  }
  if (isProduction && parsedFrontendUrl.protocol !== "https:") {
    throw new Error("FRONTEND_URL must use HTTPS in production.");
  }
  if (isProduction) {
    frontendOrigins.add(productionFrontendOrigin);
  }

  return {
    frontendUrl: parsedFrontendUrl.origin,
    frontendOrigins: [...frontendOrigins],
  };
}
