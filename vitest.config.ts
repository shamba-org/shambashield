import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "packages/*/test/**/*.test.ts",
      "apps/*/test/**/*.test.ts",
    ],
    exclude: [...configDefaults.exclude, "**/*.integration.test.ts"],
    passWithNoTests: true,
  },
});
