import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/sell-mobile/integration/**/*.integration.test.ts"],
    setupFiles: ["src/sell-mobile/integration/setup.ts"],
    fileParallelism: false,
    maxWorkers: 1,
    testTimeout: 30_000,
  },
});
