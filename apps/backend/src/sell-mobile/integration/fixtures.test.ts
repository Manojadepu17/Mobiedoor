import { describe, expect, it, vi } from "vitest";
import {
  createAndRegisterFixture,
  SellMobileFixtureRegistry,
} from "./fixtures.js";

describe("Sell Mobile fixture registry", () => {
  it("adds runtime dependencies so cleanup keeps newly assigned users until requests are removed", () => {
    const registry = new SellMobileFixtureRegistry();
    const city = registry.register("sellMobileCity", "city-id");
    const request = registry.register("sellMobileRequest", "request-id", [city]);
    const staff = registry.register("user", "staff-id");

    registry.addDependency(request, staff);

    expect(registry.dependsOn(request, staff)).toBe(true);
    const order = registry.getCleanupOrder();
    const staffIndex = order.findIndex(
      record => record.model === "user" && record.id === staff.id,
    );
    const requestIndex = order.findIndex(
      record => record.model === "sellMobileRequest" && record.id === request.id,
    );
    expect(requestIndex).toBeLessThan(staffIndex);
  });
  it("creates a unique run identifier for each registry", () => {
    const first = new SellMobileFixtureRegistry();
    const second = new SellMobileFixtureRegistry();

    expect(first.runId).toMatch(/^sell-mobile-it-[0-9a-f-]{36}$/);
    expect(second.runId).not.toBe(first.runId);
  });

  it("registers the returned Prisma identifier immediately after creation", async () => {
    const registry = new SellMobileFixtureRegistry();
    const create = vi.fn().mockResolvedValue({ id: "created-user-id" });

    const user = await createAndRegisterFixture(registry, "user", create);

    expect(create).toHaveBeenCalledOnce();
    expect(user.id).toBe("created-user-id");
    expect(registry.getRecords()).toMatchObject([
      { model: "user", id: "created-user-id", runId: registry.runId },
    ]);
  });

  it("does not register an identifier when the mocked Prisma create fails", async () => {
    const registry = new SellMobileFixtureRegistry();
    const create = vi.fn().mockRejectedValue(new Error("create failed"));

    await expect(
      createAndRegisterFixture(registry, "user", create),
    ).rejects.toThrow("create failed");
    expect(registry.getRecords()).toHaveLength(0);
  });

  it("validates dependency ownership before invoking a mocked Prisma create", async () => {
    const registry = new SellMobileFixtureRegistry();
    const otherRegistry = new SellMobileFixtureRegistry();
    const externalUser = otherRegistry.register("user", "external-user");
    const create = vi.fn().mockResolvedValue({ id: "request-id" });

    await expect(
      createAndRegisterFixture(
        registry,
        "session",
        create,
        [externalUser],
      ),
    ).rejects.toThrow("Sell Mobile fixture dependency is not owned by this run.");
    expect(create).not.toHaveBeenCalled();
    expect(registry.getRecords()).toHaveLength(0);
  });

  it("rejects duplicate model and identifier registrations", () => {
    const registry = new SellMobileFixtureRegistry();
    registry.register("user", "same-id");

    expect(() => registry.register("user", "same-id")).toThrow(
      "Sell Mobile fixture user is already registered.",
    );
    expect(registry.getRecords()).toHaveLength(1);
  });

  it("requires dependencies to be registered and owned by this run", () => {
    const first = new SellMobileFixtureRegistry();
    const second = new SellMobileFixtureRegistry();
    const user = first.register("user", "customer-id");
    const externalCity = second.register("sellMobileCity", "city-id");

    expect(() =>
      first.register("sellMobileRequest", "request-id", [externalCity]),
    ).toThrow("Sell Mobile fixture dependency is not owned by this run.");
    expect(() =>
      first.register("sellMobileRequest", "request-id", [
        { ...user, model: "sellMobileCity" },
      ]),
    ).toThrow("Sell Mobile fixture dependency is not owned by this run.");
    expect(first.getRecords()).toHaveLength(1);
  });

  it("keeps records isolated between registries", () => {
    const first = new SellMobileFixtureRegistry();
    const second = new SellMobileFixtureRegistry();
    first.register("user", "same-database-id");

    expect(second.getRecords()).toHaveLength(0);
    expect(() =>
      second.register("sellMobileRequest", "request-id", [
        { runId: first.runId, model: "user", id: "same-database-id" },
      ]),
    ).toThrow("Sell Mobile fixture dependency is not owned by this run.");
  });
});
