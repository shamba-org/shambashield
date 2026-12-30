import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  dbCredentials: {
    url:
      process.env["DATABASE_URL"] ??
      "postgres://shambashield:shambashield@localhost:5432/shambashield",
  },
  strict: true,
  verbose: true,
});
