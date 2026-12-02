import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { sellMobileTestHostValidationErrorHandler } from "./route-test-support.js";

describe("Sell Mobile integration host validation errors", () => {
  it("maps Zod validation errors to the production 400 response shape", async () => {
    const app = express();
    const validation = z.object({
      addressLine1: z.string().trim().min(5),
    }).safeParse({ addressLine1: "" });
    if (validation.success) throw new Error("The invalid test input unexpectedly passed validation.");

    app.post("/", (_request, _response, next) => next(validation.error));
    app.use(sellMobileTestHostValidationErrorHandler);

    const response = await request(app).post("/");

    expect(response.status).toBe(400);
    expect(response.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Please check the submitted details.",
    });
    expect(response.body.error.details.addressLine1).toBeDefined();
  });

  it("passes non-validation errors to the next error handler", async () => {
    const app = express();
    app.get("/", (_request, _response, next) => next(new Error("sentinel")));
    app.use(sellMobileTestHostValidationErrorHandler);
    app.use((error: Error, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
      response.status(500).json({ message: error.message });
    });

    const response = await request(app).get("/");

    expect(response.status).toBe(500);
    expect(response.body.message).toBe("sentinel");
  });
});
