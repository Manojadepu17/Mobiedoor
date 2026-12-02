import { describe, expect, it, vi } from "vitest";
import {
  cleanupSellMobileFixtures,
  type SellMobileFixtureCleanupDatabase,
  type SellMobileFixtureCleanupStore,
} from "./cleanup.js";
import { SellMobileFixtureRegistry } from "./fixtures.js";

function createMockDatabase(initialRows: Record<string, string[]> = {}) {
  const rows = new Map(
    Object.entries(initialRows).map(([model, ids]) => [model, new Set(ids)]),
  );
  const calls: Array<{ operation: string; model: string; identifiers: string[] }> = [];
  let transactionCount = 0;
  const store: SellMobileFixtureCleanupStore = {
    async deleteMany(model, identifiers) {
      const ids = [...identifiers];
      calls.push({ operation: "delete", model, identifiers: ids });
      const modelRows = rows.get(model) ?? new Set<string>();
      for (const id of ids) modelRows.delete(id);
      rows.set(model, modelRows);
      return ids.length;
    },
    async findExistingIdentifiers(model, identifiers) {
      const ids = [...identifiers];
      calls.push({ operation: "verify", model, identifiers: ids });
      const modelRows = rows.get(model) ?? new Set<string>();
      return ids.filter(id => modelRows.has(id));
    },
  };
  const transaction = async <T>(
    operation: (transactionStore: SellMobileFixtureCleanupStore) => Promise<T>,
  ) => {
    transactionCount += 1;
    return operation(store);
  };

  return {
    database: { store, transaction } satisfies SellMobileFixtureCleanupDatabase,
    rows,
    calls,
    transactionCount: () => transactionCount,
    store,
  };
}

describe("Sell Mobile fixture cleanup", () => {
  it("deletes dependents before their parents and verifies tracked identifiers", async () => {
    const registry = new SellMobileFixtureRegistry();
    const user = registry.register("user", "customer-id");
    const session = registry.register("session", "session-id", [user]);
    const city = registry.register("sellMobileCity", "city-id");
    const request = registry.register("sellMobileRequest", "request-id", [
      user,
      city,
    ]);
    const inspection = registry.register("sellMobileInspection", "inspection-id", [
      request,
      user,
    ]);
    const evidence = registry.register(
      "sellMobileInspectionEvidence",
      "evidence-id",
      [request, user, inspection],
    );
    const mock = createMockDatabase({
      user: [user.id],
      session: [session.id],
      sellMobileCity: [city.id],
      sellMobileRequest: [request.id, "unregistered-request"],
      sellMobileInspection: [inspection.id],
      sellMobileInspectionEvidence: [evidence.id],
    });

    await cleanupSellMobileFixtures(mock.database, registry);

    const deletedModels = mock.calls
      .filter(call => call.operation === "delete")
      .map(call => call.model);
    const indexOf = (model: string) => deletedModels.indexOf(model);
    expect(indexOf("sellMobileInspectionEvidence")).toBeLessThan(
      indexOf("sellMobileInspection"),
    );
    expect(indexOf("sellMobileInspection")).toBeLessThan(
      indexOf("sellMobileRequest"),
    );
    expect(indexOf("sellMobileRequest")).toBeLessThan(
      indexOf("sellMobileCity"),
    );
    expect(indexOf("sellMobileRequest")).toBeLessThan(indexOf("user"));
    expect(indexOf("session")).toBeLessThan(indexOf("user"));
    expect(mock.rows.get("sellMobileRequest")?.has("unregistered-request")).toBe(true);
    expect(mock.calls.filter(call => call.operation === "verify")).toHaveLength(6);
    expect(mock.transactionCount()).toBe(1);
  });

  it("does not open a transaction for an empty registry", async () => {
    const mock = createMockDatabase();

    await cleanupSellMobileFixtures(
      mock.database,
      new SellMobileFixtureRegistry(),
    );

    expect(mock.transactionCount()).toBe(0);
    expect(mock.calls).toHaveLength(0);
  });

  it("propagates transactional cleanup failures without attempting verification", async () => {
    const registry = new SellMobileFixtureRegistry();
    registry.register("user", "registered-user");
    const failure = new Error("mocked Prisma delete failed");
    const store: SellMobileFixtureCleanupStore = {
      deleteMany: vi.fn().mockRejectedValue(failure),
      findExistingIdentifiers: vi.fn().mockResolvedValue([]),
    };
    const database: SellMobileFixtureCleanupDatabase = {
      store,
      transaction: async operation => operation(store),
    };

    await expect(cleanupSellMobileFixtures(database, registry)).rejects.toBe(failure);
    expect(store.deleteMany).toHaveBeenCalledWith("user", ["registered-user"]);
    expect(store.findExistingIdentifiers).not.toHaveBeenCalled();
  });

  it("reports failure when a registered identifier remains after cleanup", async () => {
    const registry = new SellMobileFixtureRegistry();
    registry.register("user", "registered-user");
    const store: SellMobileFixtureCleanupStore = {
      deleteMany: vi.fn().mockResolvedValue(0),
      findExistingIdentifiers: vi.fn().mockResolvedValue(["registered-user"]),
    };
    const database: SellMobileFixtureCleanupDatabase = {
      store,
      transaction: async operation => operation(store),
    };

    await expect(cleanupSellMobileFixtures(database, registry)).rejects.toThrow(
      "Sell Mobile cleanup could not verify removal of a registered user fixture.",
    );
    expect(store.findExistingIdentifiers).toHaveBeenCalledWith(
      "user",
      ["registered-user"],
    );
  });

  it("seals the registry when cleanup begins so it cannot acquire new IDs", async () => {
    const registry = new SellMobileFixtureRegistry();
    registry.register("user", "registered-user");
    const mock = createMockDatabase({ user: ["registered-user"] });

    await cleanupSellMobileFixtures(mock.database, registry);

    expect(() => registry.register("user", "late-user")).toThrow(
      "Sell Mobile fixture registry is sealed for cleanup.",
    );
  });
});
