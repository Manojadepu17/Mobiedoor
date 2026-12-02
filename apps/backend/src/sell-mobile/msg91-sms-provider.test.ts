import { describe, expect, it, vi } from "vitest";
import {
  Msg91SellMobileSmsProvider,
  normalizeMsg91Mobile,
} from "./msg91-sms-provider.js";

describe("normalizeMsg91Mobile", () => {
  it("adds India's country code to a local 10-digit mobile number", () => {
    expect(normalizeMsg91Mobile("9999999999")).toBe("919999999999");
  });

  it("accepts an Indian number with +91", () => {
    expect(normalizeMsg91Mobile("+919999999999")).toBe("919999999999");
  });

  it("accepts an international E.164 number", () => {
    expect(normalizeMsg91Mobile("+447911123456")).toBe("447911123456");
  });

  it("rejects ambiguous or invalid numbers", () => {
    expect(() => normalizeMsg91Mobile("1234567")).toThrow();
    expect(() => normalizeMsg91Mobile("999999999")).toThrow();
    expect(() => normalizeMsg91Mobile("9199999999999")).toThrow();
  });
});

describe("Msg91SellMobileSmsProvider", () => {
  const authKey = "test-auth-key-not-real";
  const templateId = "test-template-id";

  it("sends the custom OTP using the documented query parameters and auth header", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ type: "success", request_id: "test-request" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const provider = new Msg91SellMobileSmsProvider(authKey, templateId, fetchMock);

    await provider.sendVerification({
      phoneNumber: "+919999999999",
      code: "123456",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [requestUrl, requestOptions] = fetchMock.mock.calls[0]!;
    const url = new URL(String(requestUrl));
    const options = requestOptions as RequestInit;

    expect(url.origin + url.pathname).toBe("https://control.msg91.com/api/v5/otp");
    expect(url.searchParams.get("template_id")).toBe(templateId);
    expect(url.searchParams.get("mobile")).toBe("919999999999");
    expect(url.searchParams.get("otp")).toBe("123456");
    expect(url.searchParams.get("otp_length")).toBe("6");
    expect(url.searchParams.get("otp_expiry")).toBe("10");
    expect(new Headers(options.headers).get("authkey")).toBe(authKey);
    expect(options.method).toBe("POST");
    expect(options.cache).toBe("no-store");
  });

  it("passes through the abort signal", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ type: "success", request_id: "test-request" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const provider = new Msg91SellMobileSmsProvider(authKey, templateId, fetchMock);
    const controller = new AbortController();

    await provider.sendVerification({
      phoneNumber: "9999999999",
      code: "123456",
      signal: controller.signal,
    });

    expect(fetchMock.mock.calls[0]![1]?.signal).toBe(controller.signal);
  });

  it("rejects invalid OTPs without making a request", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const provider = new Msg91SellMobileSmsProvider(authKey, templateId, fetchMock);

    await expect(provider.sendVerification({
      phoneNumber: "9999999999",
      code: "12345",
    })).rejects.toThrow("six digits");

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects HTTP failures", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ type: "error" }), { status: 401 }),
    );
    const provider = new Msg91SellMobileSmsProvider(authKey, templateId, fetchMock);

    await expect(provider.sendVerification({
      phoneNumber: "9999999999",
      code: "123456",
    })).rejects.toThrow("did not confirm");
  });

  it("rejects HTTP 200 responses without a successful provider result", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ type: "error", message: "Rejected" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const provider = new Msg91SellMobileSmsProvider(authKey, templateId, fetchMock);

    await expect(provider.sendVerification({
      phoneNumber: "9999999999",
      code: "123456",
    })).rejects.toThrow("did not confirm");
  });

  it.each(["null", "[]"])("rejects non-object JSON responses: %s", async (body) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(body, {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const provider = new Msg91SellMobileSmsProvider(authKey, templateId, fetchMock);

    await expect(provider.sendVerification({
      phoneNumber: "9999999999",
      code: "123456",
    })).rejects.toThrow("invalid response");
  });

  it("rejects malformed provider responses without exposing response content", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("sensitive-provider-response", { status: 200 }),
    );
    const provider = new Msg91SellMobileSmsProvider(authKey, templateId, fetchMock);

    await expect(provider.sendVerification({
      phoneNumber: "9999999999",
      code: "123456",
    })).rejects.toThrow("invalid response");
  });

  it("rejects empty credentials or template IDs", () => {
    expect(() => new Msg91SellMobileSmsProvider("", templateId)).toThrow();
    expect(() => new Msg91SellMobileSmsProvider(authKey, " ")).toThrow();
  });
});
