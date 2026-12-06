import { describe, expect, it } from "vitest";
import { resolveDeploymentEnvironment, resolveFrontendOrigins } from "./frontend-origins.js";

const productionDeploymentOrigin = "https://mobiedoor-lvf37fmf7-manojadepu17s-projects.vercel.app";
const previewDeploymentOrigin = "https://mobiedoor-git-fix-tidb-sell-mobil-c2626b-manojadepu17s-projects.vercel.app";

describe("frontend origin configuration", () => {
  it("allows the configured Production origin and the supplied Production deployment origin only", () => {
    const deploymentEnvironment = resolveDeploymentEnvironment("production", "production");
    const result = resolveFrontendOrigins("https://mobiedoor.vercel.app/", deploymentEnvironment, true, undefined);

    expect(result.frontendUrl).toBe("https://mobiedoor.vercel.app");
    expect(result.frontendOrigins).toEqual([
      "https://mobiedoor.vercel.app",
      productionDeploymentOrigin,
    ]);
  });

  it("does not automatically allow custom, apex, Preview, or lookalike origins in Production", () => {
    const result = resolveFrontendOrigins(
      "https://mobiedoor.vercel.app",
      resolveDeploymentEnvironment("production", "production"),
      true,
      undefined,
    );

    expect(result.frontendOrigins).not.toContain("https://mobedoor.com");
    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com");
    expect(result.frontendOrigins).not.toContain(previewDeploymentOrigin);
    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com.attacker.invalid");
  });

  it("does not add Production origins in Preview even with a production Node runtime", () => {
    const deploymentEnvironment = resolveDeploymentEnvironment("production", "preview");
    const result = resolveFrontendOrigins(
      previewDeploymentOrigin,
      deploymentEnvironment,
      true,
      "https://mobiedoor-preview-approved.example",
    );

    expect(result.frontendOrigins).toEqual([
      previewDeploymentOrigin,
      "https://mobiedoor-preview-approved.example",
    ]);
    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com");
    expect(result.frontendOrigins).not.toContain("https://mobedoor.com");
    expect(result.frontendOrigins).not.toContain("https://mobiedoor.vercel.app");
    expect(result.frontendOrigins).not.toContain(productionDeploymentOrigin);
  });

  it("allows only exact, explicitly configured Preview origins", () => {
    const result = resolveFrontendOrigins(
      "https://preview.example.test",
      "preview",
      true,
      "https://preview-branch.example.test",
    );

    expect(result.frontendOrigins).toEqual([
      "https://preview.example.test",
      "https://preview-branch.example.test",
    ]);
    expect(result.frontendOrigins).not.toContain("https://preview-branch.example.test.attacker.invalid");
  });

  it("rejects Production origins explicitly configured for Preview", () => {
    for (const productionOrigin of [
      "https://mobiedoor.vercel.app",
      productionDeploymentOrigin,
    ]) {
      expect(() => resolveFrontendOrigins(
        "https://preview.example.test",
        "preview",
        true,
        productionOrigin,
      )).toThrow("Preview frontend origins must not include a Production origin.");
      expect(() => resolveFrontendOrigins(
        productionOrigin,
        "preview",
        true,
        undefined,
      )).toThrow("Preview frontend origins must not use a Production origin.");
    }
  });

  it("preserves development localhost compatibility without Production origins", () => {
    const result = resolveFrontendOrigins("http://localhost:5173", "development", false, undefined);

    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com");
    expect(result.frontendOrigins).toContain("http://localhost:5173");
    expect(result.frontendOrigins).toContain("http://127.0.0.1:5173");
  });

  it("rejects wildcard frontend URLs", () => {
    expect(() => resolveFrontendOrigins("https://*.example.test", "production", true, undefined)).toThrow(
      "FRONTEND_URL must contain valid HTTP or HTTPS origins.",
    );
  });

  it("rejects malformed frontend URLs", () => {
    expect(() => resolveFrontendOrigins("not a url", "production", true, undefined)).toThrow(
      "FRONTEND_URL must contain valid HTTP or HTTPS origins.",
    );
  });

  it("rejects paths and queries in FRONTEND_URL", () => {
    expect(() => resolveFrontendOrigins("https://mobiedoor.vercel.app/path", "production", true, undefined)).toThrow(
      "FRONTEND_URL must contain an exact origin without paths or queries.",
    );
    expect(() => resolveFrontendOrigins("https://mobiedoor.vercel.app/?next=/account", "production", true, undefined)).toThrow(
      "FRONTEND_URL must contain an exact origin without paths or queries.",
    );
  });

  it("preserves the HTTPS requirement for Production frontend URLs", () => {
    expect(() => resolveFrontendOrigins("http://mobiedoor.vercel.app", "preview", true, undefined)).toThrow(
      "FRONTEND_URL must use HTTPS in production.",
    );
  });

  it("rejects Preview origin configuration outside the Preview deployment", () => {
    expect(() => resolveFrontendOrigins(
      "https://mobiedoor.vercel.app",
      "production",
      true,
      "https://preview.example.test",
    )).toThrow("FRONTEND_ALLOWED_ORIGINS can only be configured for Preview deployments.");
  });

  it("rejects malformed, wildcard, or path-bearing Preview origins", () => {
    expect(() => resolveFrontendOrigins(
      "https://preview.example.test",
      "preview",
      true,
      "https://*.example.test",
    )).toThrow("FRONTEND_ALLOWED_ORIGINS must contain valid HTTP or HTTPS origins.");
    expect(() => resolveFrontendOrigins(
      "https://preview.example.test",
      "preview",
      true,
      "not a url",
    )).toThrow("FRONTEND_ALLOWED_ORIGINS must contain valid HTTP or HTTPS origins.");
    expect(() => resolveFrontendOrigins(
      "https://preview.example.test",
      "preview",
      true,
      "https://preview-branch.example.test/path",
    )).toThrow("FRONTEND_ALLOWED_ORIGINS must contain exact origins without paths or queries.");
  });

  it("requires an explicit valid deployment environment for production runtime", () => {
    expect(() => resolveDeploymentEnvironment("production", undefined)).toThrow(
      "DEPLOYMENT_ENV is required when NODE_ENV=production.",
    );
    expect(() => resolveDeploymentEnvironment("production", "staging")).toThrow(
      "DEPLOYMENT_ENV must be development, test, preview, or production.",
    );
    expect(() => resolveDeploymentEnvironment("production", "development")).toThrow(
      "DEPLOYMENT_ENV must be preview or production when NODE_ENV=production.",
    );
    expect(() => resolveDeploymentEnvironment("development", "preview")).toThrow(
      "Preview and Production deployments must use NODE_ENV=production.",
    );
    expect(resolveDeploymentEnvironment("production", "preview")).toBe("preview");
    expect(resolveDeploymentEnvironment("production", "production")).toBe("production");
  });
});
