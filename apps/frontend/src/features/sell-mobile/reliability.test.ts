import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api-client";
import { sellMobileApi } from "./api";
import {
  sellMobileErrorPresentation,
  sellMobileQueryRetry,
  sellMobileQueryRetryDelay,
} from "./reliability";

const queryClients: QueryClient[] = [];

afterEach(() => {
  for (const client of queryClients.splice(0)) client.clear();
  vi.unstubAllGlobals();
});

describe("Sell Mobile request reliability", () => {
  it("retries temporary backend failures, but not missing database schema or client errors", () => {
    expect(sellMobileQueryRetry(0, new TypeError("Network unavailable"))).toBe(true);
    expect(sellMobileQueryRetry(1, new ApiError("Try again", 503, "DATABASE_UNAVAILABLE"))).toBe(true);
    expect(sellMobileQueryRetry(0, new ApiError("Schema missing", 503, "DATABASE_SCHEMA_UNAVAILABLE"))).toBe(false);
    expect(sellMobileQueryRetry(0, new ApiError("Not found", 404))).toBe(false);
    expect(sellMobileQueryRetry(2, new TypeError("Network unavailable"))).toBe(false);
  });

  it("honors Retry-After when scheduling the next safe GET attempt", () => {
    expect(sellMobileQueryRetryDelay(0, new ApiError("Busy", 503, "SERVICE_UNAVAILABLE", 3))).toBe(3000);
  });

  it("recovers a failed state GET after one temporary network interruption", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
    queryClients.push(client);
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError("Temporary network interruption"))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        data: { customerJourneyEnabled: false, numericValuationEnabled: false },
      }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);
    const observer = new QueryObserver(client, {
      queryKey: ["sell-mobile", "state-retry-test"],
      queryFn: () => sellMobileApi.getFeatureState(),
      retry: sellMobileQueryRetry,
      retryDelay: 0,
    });

    await expect(observer.refetch()).resolves.toMatchObject({
      data: { customerJourneyEnabled: false, numericValuationEnabled: false },
      isError: false,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    observer.destroy();
  });

  it("distinguishes backend, database, and schema setup failures for Retry UI", () => {
    expect(sellMobileErrorPresentation(new TypeError("Failed to fetch")).heading).toBe("Backend unavailable");
    expect(sellMobileErrorPresentation(new ApiError("Unavailable", 503, "DATABASE_UNAVAILABLE")).heading)
      .toBe("Database unavailable");
    expect(sellMobileErrorPresentation(new ApiError("Missing", 503, "DATABASE_SCHEMA_UNAVAILABLE")).heading)
      .toBe("Database setup required");
  });

  it("identifies an unregistered Sell Mobile API route instead of reporting a generic outage", () => {
    const failure = sellMobileErrorPresentation(new ApiError("Request failed", 404));
    expect(failure.heading).toBe("Sell Mobile API route not found");
    expect(failure.message).toContain("deployed Render revision");
    expect(failure.message).toContain("Vercel /api rewrite");
  });
});
