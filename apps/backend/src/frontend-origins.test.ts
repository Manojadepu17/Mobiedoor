import { describe, expect, it } from "vitest";
import { resolveFrontendOrigins } from "./frontend-origins.js";

describe("frontend origin configuration", () => {
  it("allows exactly the configured Production origin and canonical www origin", () => {
    const result = resolveFrontendOrigins("https://mobiedoor.vercel.app/", "production", true, undefined);

    expect(result.frontendUrl).toBe("https://mobiedoor.vercel.app");
    expect(result.frontendOrigins).toEqual([
      "https://mobiedoor.vercel.app",
      "https://www.mobedoor.com",
    ]);
  });

  it("does not automatically allow apex, Preview, or lookalike origins in Production", () => {
    const result = resolveFrontendOrigins("https://mobiedoor.vercel.app", "production", true, undefined);

    expect(result.frontendOrigins).not.toContain("https://mobedoor.com");
    expect(result.frontendOrigins).not.toContain("https://preview.example.test");
    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com.attacker.invalid");
  });

  it("does not add Production origins in Preview even with a production Node runtime", () => {
    const result = resolveFrontendOrigins(
      "https://mobiedoor-stable-preview.example",
      "preview",
      true,
      "https://mobiedoor-branch-preview.example",
    );

    expect(result.frontendOrigins).toEqual([
      "https://mobiedoor-stable-preview.example",
      "https://mobiedoor-branch-preview.example",
    ]);
    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com");
    expect(result.frontendOrigins).not.toContain("https://mobedoor.com");
    expect(result.frontendOrigins).not.toContain("https://mobiedoor.vercel.app");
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
    expect(() => resolveFrontendOrigins(
      "https://preview.example.test",
      "preview",
      true,
      "https://www.mobedoor.com",
    )).toThrow("Preview frontend origins must not include a Production origin.");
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
});
