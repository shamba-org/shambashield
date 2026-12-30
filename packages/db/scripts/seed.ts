import { fileURLToPath } from "node:url";
import { seedFakeData } from "../src/seed.ts";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when DATABASE_URL comes from the process environment.
}

const result = await seedFakeData();
console.log(JSON.stringify({ seeded: true, ...result }));
