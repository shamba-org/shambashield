import { randomBytes } from "node:crypto";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client, Pool } from "pg";

const DEFAULT_DATABASE_URL =
  "postgres://shambashield:shambashield@localhost:5432/shambashield";
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../migrations", import.meta.url),
);
const EXPECTED_TABLES = [
  "audit_log",
  "auth_codes",
  "batch_resolutions",
  "cashout_requests",
  "chain_cursor",
  "chain_transactions",
  "claims",
  "consents",
  "cover_batches",
  "daily_reconciliations",
  "enrollments",
  "farmer_payout_accounts",
  "farmers",
  "login_attempts",
  "oracle_proposals",
  "ops_alerts",
  "org_members",
  "organizations",
  "users",
  "weather_observations",
  "webhook_events",
];

function parseLocalDatabaseUrl(value: string): URL {
  const url = new URL(value);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use the postgres or postgresql protocol.");
  }
  if (!LOCAL_HOSTS.has(url.hostname)) {
    throw new Error("Refusing to run the fresh-database migration check on a non-local Postgres host.");
  }
  return url;
}

async function main(): Promise<void> {
  const baseUrl = parseLocalDatabaseUrl(
    process.env["DATABASE_URL"] ?? DEFAULT_DATABASE_URL,
  );
  const databaseName = `shambashield_migration_check_${process.pid}_${randomBytes(4).toString("hex")}`;
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const checkUrl = new URL(baseUrl);
  checkUrl.pathname = `/${databaseName}`;

  const admin = new Client({ connectionString: adminUrl.toString() });
  await admin.connect();

  let checkPool: Pool | undefined;
  let created = false;
  try {
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;

    checkPool = new Pool({ connectionString: checkUrl.toString() });
    const db = drizzle(checkPool);
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });

    const tableResult = await checkPool.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name",
    );
    const actualTables = tableResult.rows.map((row) => row.table_name);
    const missing = EXPECTED_TABLES.filter((table) => !actualTables.includes(table));
    const extra = actualTables.filter((table) => !EXPECTED_TABLES.includes(table));
    if (missing.length > 0 || extra.length > 0) {
      throw new Error(
        `Table mismatch. Missing: ${missing.join(", ") || "none"}. Extra: ${extra.join(", ") || "none"}.`,
      );
    }

    const migrationResult = await checkPool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations",
    );
    const appliedCount = migrationResult.rows[0]?.count;
    const expectedCount = readdirSync(MIGRATIONS_FOLDER).filter((name) =>
      name.endsWith(".sql"),
    ).length;
    if (appliedCount !== expectedCount) {
      throw new Error(
        `Expected ${expectedCount} applied migrations, found ${String(appliedCount)}.`,
      );
    }

    console.log(
      `Applied the Drizzle migration to a fresh local database with ${actualTables.length} tables.`,
    );
  } finally {
    if (checkPool !== undefined) {
      await checkPool.end();
    }
    if (created) {
      await admin.query(`DROP DATABASE IF EXISTS "${databaseName}" WITH (FORCE)`);
    }
    await admin.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
