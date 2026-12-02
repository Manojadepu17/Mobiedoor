import { z } from "zod";

export interface AiMarketValuationEvidence {
  id: string;
  kind: "COMPLETED_SALE" | "MOBIEDOOR_SALE";
  sourceName: string;
  observedAt: string;
  priceInPaise: number;
  confidence: number;
}

export interface AiValuationRequest {
  brand: string;
  model: string;
  ramGb: number;
  storageGb: number;
  regionCode: string;
  cityCode: string;
  questionnaireAnswers: Record<string, string | boolean>;
  defects: string[];
  evidence: AiMarketValuationEvidence[];
}

const aiValuationResponseSchema = z.object({
  status: z.enum(["ESTIMATE_AVAILABLE", "MANUAL_ASSESSMENT_REQUIRED"]),
  marketLowInPaise: z.number().int().min(1).max(2_147_483_647).optional(),
  marketMidpointInPaise: z.number().int().min(1).max(2_147_483_647).optional(),
  marketHighInPaise: z.number().int().min(1).max(2_147_483_647).optional(),
  confidence: z.number().int().min(0).max(100).optional(),
  explanation: z.string().trim().min(1).max(1000),
  excludedEvidenceIds: z.array(z.string().trim().min(1).max(191)).max(1000).optional(),
  reason: z.string().trim().max(120).optional(),
}).strict().superRefine((value, context) => {
  if (value.status === "ESTIMATE_AVAILABLE") {
    if (value.marketLowInPaise === undefined ||
        value.marketMidpointInPaise === undefined ||
        value.marketHighInPaise === undefined ||
        value.confidence === undefined ||
        value.marketLowInPaise > value.marketMidpointInPaise ||
        value.marketMidpointInPaise > value.marketHighInPaise) {
      context.addIssue({ code: "custom", message: "A complete ordered valuation range is required." });
    }
  }
});

export type AiValuationResponse = z.infer<typeof aiValuationResponseSchema>;

export interface AiMarketValuationProvider {
  readonly name: string;
  analyze(input: AiValuationRequest): Promise<unknown>;
}

let aiMarketValuationProvider: AiMarketValuationProvider | undefined;

export function configureAiMarketValuationProvider(provider: AiMarketValuationProvider | undefined) {
  aiMarketValuationProvider = provider;
}

export function getAiMarketValuationProvider() {
  return aiMarketValuationProvider;
}

export function validateAiMarketValuationResponse(value: unknown): AiValuationResponse {
  return aiValuationResponseSchema.parse(value);
}

export class HttpAiMarketValuationProvider implements AiMarketValuationProvider {
  readonly name = "configured-http-ai";

  constructor(
    private readonly endpointUrl: string,
    private readonly apiKey: string,
    private readonly model: string,
    private readonly fetchImplementation: typeof fetch = fetch,
  ) {}

  async analyze(input: AiValuationRequest): Promise<unknown> {
    const url = new URL(this.endpointUrl);
    if (url.protocol !== "https:") throw new Error("AI valuation endpoint must use HTTPS.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await this.fetchImplementation(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({ model: this.model, valuationRequest: input }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("AI market valuation provider request failed.");
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }
}
