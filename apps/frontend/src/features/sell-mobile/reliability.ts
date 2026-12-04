import { getApiErrorStatus, ApiError } from "../../api-client";
import { catalogueRetryCount, catalogueRetryDelay } from "../../catalogue-validation";

export function sellMobileQueryRetry(failureCount: number, error: unknown) {
  if (error instanceof ApiError && error.code === "DATABASE_SCHEMA_UNAVAILABLE") return false;
  return catalogueRetryCount(
    failureCount,
    getApiErrorStatus(error),
    error instanceof TypeError,
  );
}

export function sellMobileQueryRetryDelay(attempt: number, error: unknown) {
  const retryAfter = error instanceof ApiError ? error.retryAfterSeconds : undefined;
  return catalogueRetryDelay(attempt, retryAfter);
}

export function sellMobileErrorPresentation(error: unknown) {
  if (error instanceof ApiError && getApiErrorStatus(error) === 404 && !error.code) {
    return {
      heading: "Sell Mobile API route not found",
      message: "The backend returned HTTP 404 for a Sell Mobile endpoint. Check that the deployed Render revision includes the Sell Mobile routes and that the Vercel /api rewrite forwards the complete path, then retry.",
    };
  }
  if (error instanceof ApiError && error.code === "DATABASE_SCHEMA_UNAVAILABLE") {
    return {
      heading: "Database setup required",
      message: "The Sell Mobile database tables are not installed. Apply the approved local migrations, then retry.",
    };
  }
  if (error instanceof ApiError &&
      ["DATABASE_UNAVAILABLE", "SERVICE_UNAVAILABLE"].includes(error.code ?? "")) {
    return {
      heading: "Database unavailable",
      message: "The database dependency is not responding. Check the backend database connection, then retry.",
    };
  }
  if (error instanceof TypeError) {
    return {
      heading: "Backend unavailable",
      message: "The local API could not be reached. Start the backend service, then retry.",
    };
  }
  if (getApiErrorStatus(error) === 408) {
    return {
      heading: "Request timed out",
      message: "The Sell Mobile service took too long to respond. Retry when the service is available.",
    };
  }
  return {
    heading: "Sell Mobile service unavailable",
    message: "The Sell Mobile request could not be completed. Retry or check the backend logs.",
  };
}
