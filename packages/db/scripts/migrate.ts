import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
  // .env is optional when DATABASE_URL comes from the process environment.
}

const connectionString =
  process.env["DATABASE_URL"] ??
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const migrationsFolder = fileURLToPath(new URL("../migrations", import.meta.url));
const pool = new Pool({ connectionString });

try {
  const db = drizzle(pool);
  await migrate(db, { migrationsFolder });
  console.log("Applied local PostgreSQL migrations.");
} finally {
  await pool.end();
}
