import { describe, expect, it } from "vitest";
import { resolveFrontendOrigins } from "./frontend-origins.js";

describe("frontend origin configuration", () => {
  it("allows the exact canonical Production origin and preserves the configured origin", () => {
    const result = resolveFrontendOrigins("https://mobiedoor.vercel.app", true);

    expect(result.frontendUrl).toBe("https://mobiedoor.vercel.app");
    expect(result.frontendOrigins).toEqual([
      "https://mobiedoor.vercel.app",
      "https://www.mobedoor.com",
    ]);
  });

  it("does not automatically allow apex, Preview, or lookalike origins", () => {
    const result = resolveFrontendOrigins("https://mobiedoor.vercel.app", true);

    expect(result.frontendOrigins).not.toContain("https://mobedoor.com");
    expect(result.frontendOrigins).not.toContain("https://preview.example.test");
    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com.attacker.invalid");
  });

  it("does not allow the canonical Production origin outside Production", () => {
    const result = resolveFrontendOrigins("http://localhost:5173", false);

    expect(result.frontendOrigins).not.toContain("https://www.mobedoor.com");
    expect(result.frontendOrigins).toContain("http://localhost:5173");
    expect(result.frontendOrigins).toContain("http://127.0.0.1:5173");
  });

  it("rejects wildcard frontend URLs", () => {
    expect(() => resolveFrontendOrigins("https://*.example.test", true)).toThrow(
      "FRONTEND_URL must use an exact HTTP or HTTPS origin.",
    );
  });

  it("preserves the HTTPS requirement for Production frontend URLs", () => {
    expect(() => resolveFrontendOrigins("http://mobiedoor.vercel.app", true)).toThrow(
      "FRONTEND_URL must use HTTPS in production.",
    );
  });
});
