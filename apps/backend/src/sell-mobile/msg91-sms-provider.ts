import type { PhoneVerificationRequest, SellMobileSmsProvider } from "./provider-adapters.js";

const MSG91_OTP_ENDPOINT = "https://control.msg91.com/api/v5/otp";

export function normalizeMsg91Mobile(phoneNumber: string): string {
  const value = phoneNumber.trim();

  if (/^\+[1-9]\d{6,14}$/.test(value)) {
    return value.slice(1);
  }

  if (/^[6-9]\d{9}$/.test(value)) {
    return `91${value}`;
  }

  if (/^91[6-9]\d{9}$/.test(value)) {
    return value;
  }

  throw new Error("Phone number must be a valid Indian mobile number or international E.164 number.");
}

type Msg91Response = {
  type?: unknown;
  request_id?: unknown;
};

export class Msg91SellMobileSmsProvider implements SellMobileSmsProvider {
  readonly name = "msg91";

  constructor(
    private readonly authKey: string,
    private readonly templateId: string,
    private readonly fetchImplementation: typeof fetch = fetch,
  ) {
    if (!authKey.trim() || !templateId.trim()) {
      throw new Error("MSG91 credentials and OTP template ID are required.");
    }
  }

  async sendVerification(
    input: PhoneVerificationRequest & { signal?: AbortSignal },
  ): Promise<void> {
    const mobile = normalizeMsg91Mobile(input.phoneNumber);

    if (!/^\d{6}$/.test(input.code)) {
      throw new Error("OTP must contain exactly six digits.");
    }

    const url = new URL(MSG91_OTP_ENDPOINT);
    url.searchParams.set("template_id", this.templateId);
    url.searchParams.set("mobile", mobile);
    url.searchParams.set("otp", input.code);
    url.searchParams.set("otp_length", "6");
    url.searchParams.set("otp_expiry", "10");
    url.searchParams.set("realTimeResponse", "1");

    let response: Response;
    try {
      response = await this.fetchImplementation(url, {
        method: "POST",
        headers: {
          authkey: this.authKey,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: "{}",
        cache: "no-store",
        signal: input.signal,
      });
    } catch {
      throw new Error("MSG91 OTP delivery request failed.");
    }

    let payload: Msg91Response;
    try {
      const parsed: unknown = await response.json();
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        throw new Error("Invalid response shape.");
      }
      payload = parsed as Msg91Response;
    } catch {
      throw new Error("MSG91 returned an invalid response.");
    }

    if (
      !response.ok ||
      payload.type !== "success" ||
      typeof payload.request_id !== "string" ||
      payload.request_id.trim().length === 0
    ) {
      throw new Error("MSG91 did not confirm OTP delivery.");
    }
  }
}
