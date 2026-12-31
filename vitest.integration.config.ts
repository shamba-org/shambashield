import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "apps/api/test/**/*.integration.test.ts",
      "apps/worker/test/**/*.integration.test.ts",
      "tests/e2e/**/*.spec.ts",
    ],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
