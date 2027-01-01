var __defProp = Object.defineProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// src/main.ts
import { fileURLToPath } from "node:url";

// ../../packages/db/src/client.ts
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// ../../packages/db/src/schema/index.ts
var schema_exports = {};
__export(schema_exports, {
  auditActorType: () => auditActorType,
  auditLog: () => auditLog,
  authCodes: () => authCodes,
  batchResolutions: () => batchResolutions,
  batchStatus: () => batchStatus,
  cashoutRequests: () => cashoutRequests,
  cashoutStatus: () => cashoutStatus,
  chainCursor: () => chainCursor,
  chainTransactionStatus: () => chainTransactionStatus,
  chainTransactions: () => chainTransactions,
  claimStatus: () => claimStatus,
  claims: () => claims,
  consentMethod: () => consentMethod,
  consents: () => consents,
  coverBatches: () => coverBatches,
  dailyReconciliations: () => dailyReconciliations,
  enrollmentStatus: () => enrollmentStatus,
  enrollments: () => enrollments,
  farmerPayoutAccounts: () => farmerPayoutAccounts,
  farmerStatus: () => farmerStatus,
  farmers: () => farmers,
  observationStatus: () => observationStatus,
  opsAlertSeverity: () => opsAlertSeverity,
  opsAlerts: () => opsAlerts,
  oracleProposals: () => oracleProposals,
  orgMemberRole: () => orgMemberRole,
  orgMembers: () => orgMembers,
  organizationStatus: () => organizationStatus,
  organizations: () => organizations,
  payoutAccountStatus: () => payoutAccountStatus,
  reconciliationStatus: () => reconciliationStatus,
  resolutionMethod: () => resolutionMethod,
  resolutionOutcome: () => resolutionOutcome,
  userStatus: () => userStatus,
  users: () => users,
  weatherObservations: () => weatherObservations,
  weatherRole: () => weatherRole
});

// ../../packages/db/src/schema/organizations.ts
import {
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from "drizzle-orm/pg-core";
var organizationStatus = pgEnum("organization_status", [
  "invited",
  "active",
  "suspended"
]);
var organizations = pgTable(
  "organizations",
  {
    id: uuid("id").primaryKey(),
    name: text("name").notNull(),
    country: text("country").notNull(),
    region: text("region").notNull(),
    settlementAddress: text("settlement_address").notNull(),
    status: organizationStatus("status").notNull().default("invited"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex("organizations_settlement_address_uq").on(
      table.settlementAddress
    )
  ]
);

// ../../packages/db/src/schema/users.ts
import {
  index,
  pgEnum as pgEnum2,
  pgTable as pgTable2,
  text as text2,
  timestamp as timestamp2,
  uniqueIndex as uniqueIndex2,
  uuid as uuid2
} from "drizzle-orm/pg-core";
var userStatus = pgEnum2("user_status", ["invited", "active", "disabled"]);
var orgMemberRole = pgEnum2("org_member_role", ["org_admin", "org_agent"]);
var users = pgTable2(
  "users",
  {
    id: uuid2("id").primaryKey(),
    email: text2("email").notNull(),
    name: text2("name"),
    status: userStatus("status").notNull().default("invited"),
    createdAt: timestamp2("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp2("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [uniqueIndex2("users_email_uq").on(table.email)]
);
var orgMembers = pgTable2(
  "org_members",
  {
    id: uuid2("id").primaryKey(),
    userId: uuid2("user_id").notNull().references(() => users.id),
    orgId: uuid2("org_id").notNull().references(() => organizations.id),
    role: orgMemberRole("role").notNull(),
    createdAt: timestamp2("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex2("org_members_user_org_uq").on(table.userId, table.orgId),
    index("org_members_org_idx").on(table.orgId)
  ]
);

// ../../packages/db/src/schema/farmers.ts
import { sql } from "drizzle-orm";
import {
  index as index2,
  numeric,
  pgEnum as pgEnum3,
  pgTable as pgTable3,
  text as text3,
  timestamp as timestamp3,
  uniqueIndex as uniqueIndex3,
  uuid as uuid3
} from "drizzle-orm/pg-core";
var farmerStatus = pgEnum3("farmer_status", ["active", "inactive"]);
var payoutAccountStatus = pgEnum3("payout_account_status", [
  "active",
  "replaced"
]);
var farmers = pgTable3(
  "farmers",
  {
    id: uuid3("id").primaryKey(),
    orgId: uuid3("org_id").notNull().references(() => organizations.id),
    externalRef: text3("external_ref").notNull(),
    fullNameEnc: text3("full_name_enc").notNull(),
    phoneEnc: text3("phone_enc").notNull(),
    phoneHash: text3("phone_hash").notNull(),
    lat: numeric("lat", { precision: 8, scale: 6 }).notNull(),
    lon: numeric("lon", { precision: 9, scale: 6 }).notNull(),
    gridCellId: text3("grid_cell_id").notNull(),
    status: farmerStatus("status").notNull().default("active"),
    createdAt: timestamp3("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp3("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex3("farmers_org_external_ref_uq").on(
      table.orgId,
      table.externalRef
    ),
    index2("farmers_org_idx").on(table.orgId),
    index2("farmers_phone_hash_idx").on(table.phoneHash)
  ]
);
var farmerPayoutAccounts = pgTable3(
  "farmer_payout_accounts",
  {
    id: uuid3("id").primaryKey(),
    farmerId: uuid3("farmer_id").notNull().references(() => farmers.id),
    stellarAddress: text3("stellar_address").notNull(),
    provider: text3("provider").notNull(),
    status: payoutAccountStatus("status").notNull().default("active"),
    verifiedAt: timestamp3("verified_at", { withTimezone: true, mode: "date" }),
    replacedAt: timestamp3("replaced_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp3("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    index2("farmer_payout_accounts_farmer_idx").on(table.farmerId),
    uniqueIndex3("farmer_payout_accounts_active_uq").on(table.farmerId).where(sql`${table.status} = 'active'`)
  ]
);

// ../../packages/db/src/schema/consents.ts
import {
  pgEnum as pgEnum4,
  pgTable as pgTable4,
  text as text4,
  timestamp as timestamp4,
  uniqueIndex as uniqueIndex4,
  uuid as uuid4
} from "drizzle-orm/pg-core";
var consentMethod = pgEnum4("consent_method", [
  "oral",
  "written",
  "agent_assisted"
]);
var consents = pgTable4(
  "consents",
  {
    id: uuid4("id").primaryKey(),
    farmerId: uuid4("farmer_id").notNull().references(() => farmers.id),
    version: text4("version").notNull(),
    language: text4("language").notNull(),
    capturedBy: uuid4("captured_by").notNull().references(() => users.id),
    capturedAt: timestamp4("captured_at", { withTimezone: true, mode: "date" }).notNull(),
    method: consentMethod("method").notNull(),
    createdAt: timestamp4("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex4("consents_farmer_version_uq").on(
      table.farmerId,
      table.version
    )
  ]
);

// ../../packages/db/src/schema/batches.ts
import { sql as sql2 } from "drizzle-orm";
import {
  bigint,
  check,
  index as index3,
  integer,
  pgEnum as pgEnum5,
  pgTable as pgTable5,
  text as text5,
  timestamp as timestamp5,
  uniqueIndex as uniqueIndex5,
  uuid as uuid5
} from "drizzle-orm/pg-core";
var batchStatus = pgEnum5("batch_status", [
  "draft",
  "pending_chain",
  "active",
  "trigger_proposed",
  "disputed",
  "triggered",
  "expired",
  "chain_failed"
]);
var coverBatches = pgTable5(
  "cover_batches",
  {
    id: uuid5("id").primaryKey(),
    orgId: uuid5("org_id").notNull().references(() => organizations.id),
    onchainBatchId: bigint("onchain_batch_id", { mode: "bigint" }),
    seasonName: text5("season_name").notNull(),
    gridCellId: text5("grid_cell_id").notNull(),
    timezone: text5("timezone").notNull(),
    seasonStartTs: timestamp5("season_start_ts", {
      withTimezone: true,
      mode: "date"
    }).notNull(),
    seasonEndTs: timestamp5("season_end_ts", {
      withTimezone: true,
      mode: "date"
    }).notNull(),
    evaluationTs: timestamp5("evaluation_ts", {
      withTimezone: true,
      mode: "date"
    }).notNull(),
    thresholdMmX100: integer("threshold_mm_x100").notNull(),
    payoutAmountStroops: bigint("payout_amount_stroops", {
      mode: "bigint"
    }).notNull(),
    premiumStroops: bigint("premium_stroops", { mode: "bigint" }).notNull(),
    totalLiabilityStroops: bigint("total_liability_stroops", {
      mode: "bigint"
    }).notNull(),
    merkleRoot: text5("merkle_root"),
    status: batchStatus("status").notNull().default("draft"),
    txHash: text5("tx_hash"),
    createdAt: timestamp5("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp5("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex5("cover_batches_onchain_batch_id_uq").on(table.onchainBatchId),
    index3("cover_batches_org_status_idx").on(table.orgId, table.status),
    check(
      "cover_batches_payout_positive_ck",
      sql2`${table.payoutAmountStroops} > 0`
    ),
    check(
      "cover_batches_premium_non_negative_ck",
      sql2`${table.premiumStroops} >= 0`
    ),
    check(
      "cover_batches_threshold_non_negative_ck",
      sql2`${table.thresholdMmX100} >= 0`
    ),
    check(
      "cover_batches_liability_positive_ck",
      sql2`${table.totalLiabilityStroops} > 0`
    ),
    check(
      "cover_batches_dates_ordered_ck",
      sql2`${table.seasonStartTs} < ${table.seasonEndTs} AND ${table.seasonEndTs} < ${table.evaluationTs}`
    )
  ]
);

// ../../packages/db/src/schema/enrollments.ts
import { sql as sql3 } from "drizzle-orm";
import {
  check as check2,
  index as index4,
  integer as integer2,
  jsonb,
  pgEnum as pgEnum6,
  pgTable as pgTable6,
  text as text6,
  timestamp as timestamp6,
  uniqueIndex as uniqueIndex6,
  uuid as uuid6
} from "drizzle-orm/pg-core";
var enrollmentStatus = pgEnum6("enrollment_status", [
  "enrolled",
  "paid",
  "exception"
]);
var enrollments = pgTable6(
  "enrollments",
  {
    id: uuid6("id").primaryKey(),
    batchId: uuid6("batch_id").notNull().references(() => coverBatches.id),
    farmerId: uuid6("farmer_id").notNull().references(() => farmers.id),
    payoutAddress: text6("payout_address").notNull(),
    leafHash: text6("leaf_hash").notNull(),
    leafIndex: integer2("leaf_index").notNull(),
    merkleProof: jsonb("merkle_proof").$type().notNull(),
    status: enrollmentStatus("status").notNull().default("enrolled"),
    createdAt: timestamp6("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex6("enrollments_batch_farmer_uq").on(
      table.batchId,
      table.farmerId
    ),
    uniqueIndex6("enrollments_batch_payout_address_uq").on(
      table.batchId,
      table.payoutAddress
    ),
    uniqueIndex6("enrollments_batch_leaf_index_uq").on(
      table.batchId,
      table.leafIndex
    ),
    index4("enrollments_batch_status_idx").on(table.batchId, table.status),
    check2("enrollments_leaf_index_non_negative_ck", sql3`${table.leafIndex} >= 0`)
  ]
);

// ../../packages/db/src/schema/weather.ts
import { sql as sql4 } from "drizzle-orm";
import {
  check as check3,
  index as index5,
  integer as integer3,
  pgEnum as pgEnum7,
  pgTable as pgTable7,
  text as text7,
  timestamp as timestamp7,
  uniqueIndex as uniqueIndex7,
  uuid as uuid7
} from "drizzle-orm/pg-core";
var weatherRole = pgEnum7("weather_role", ["primary", "check"]);
var weatherObservations = pgTable7(
  "weather_observations",
  {
    id: uuid7("id").primaryKey(),
    batchId: uuid7("batch_id").notNull().references(() => coverBatches.id),
    role: weatherRole("role").notNull(),
    source: text7("source").notNull(),
    gridCellId: text7("grid_cell_id").notNull(),
    seasonStart: timestamp7("season_start", {
      withTimezone: true,
      mode: "date"
    }).notNull(),
    seasonEnd: timestamp7("season_end", {
      withTimezone: true,
      mode: "date"
    }).notNull(),
    rainfallMmX100: integer3("rainfall_mm_x100").notNull(),
    expectedDays: integer3("expected_days").notNull(),
    observedDays: integer3("observed_days").notNull(),
    rawUri: text7("raw_uri").notNull(),
    rawSha256: text7("raw_sha256").notNull(),
    datasetVersion: text7("dataset_version").notNull(),
    computedAt: timestamp7("computed_at", { withTimezone: true, mode: "date" }).notNull(),
    createdAt: timestamp7("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex7("weather_observations_batch_role_source_uq").on(
      table.batchId,
      table.role,
      table.source
    ),
    index5("weather_observations_batch_idx").on(table.batchId),
    check3(
      "weather_observations_rainfall_non_negative_ck",
      sql4`${table.rainfallMmX100} >= 0`
    ),
    check3(
      "weather_observations_expected_days_positive_ck",
      sql4`${table.expectedDays} > 0`
    ),
    check3(
      "weather_observations_coverage_ck",
      sql4`${table.observedDays} >= 0 AND ${table.observedDays} <= ${table.expectedDays}`
    )
  ]
);

// ../../packages/db/src/schema/proposals.ts
import {
  index as index6,
  integer as integer4,
  jsonb as jsonb2,
  pgEnum as pgEnum8,
  pgTable as pgTable8,
  text as text8,
  timestamp as timestamp8,
  uniqueIndex as uniqueIndex8,
  uuid as uuid8
} from "drizzle-orm/pg-core";
var observationStatus = pgEnum8("observation_status", [
  "proposed",
  "challenged",
  "finalized",
  "failed"
]);
var resolutionOutcome = pgEnum8("resolution_outcome", [
  "triggered",
  "expired"
]);
var resolutionMethod = pgEnum8("resolution_method", [
  "oracle_finalized",
  "admin_dispute",
  "admin_fallback"
]);
var oracleProposals = pgTable8(
  "oracle_proposals",
  {
    id: uuid8("id").primaryKey(),
    batchId: uuid8("batch_id").notNull().references(() => coverBatches.id),
    rainfallMmX100: integer4("rainfall_mm_x100").notNull(),
    dataHash: text8("data_hash").notNull(),
    observedAt: timestamp8("observed_at", {
      withTimezone: true,
      mode: "date"
    }).notNull(),
    signatures: jsonb2("signatures").$type().notNull(),
    txHash: text8("tx_hash"),
    proposedAt: timestamp8("proposed_at", {
      withTimezone: true,
      mode: "date"
    }),
    challengeDeadline: timestamp8("challenge_deadline", {
      withTimezone: true,
      mode: "date"
    }),
    status: observationStatus("status").notNull().default("proposed"),
    createdAt: timestamp8("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex8("oracle_proposals_batch_uq").on(table.batchId),
    index6("oracle_proposals_status_idx").on(table.status)
  ]
);
var batchResolutions = pgTable8(
  "batch_resolutions",
  {
    id: uuid8("id").primaryKey(),
    batchId: uuid8("batch_id").notNull().references(() => coverBatches.id),
    outcome: resolutionOutcome("outcome").notNull(),
    method: resolutionMethod("method").notNull(),
    evidenceHash: text8("evidence_hash").notNull(),
    resolvedBy: uuid8("resolved_by").references(() => users.id),
    txHash: text8("tx_hash"),
    createdAt: timestamp8("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex8("batch_resolutions_batch_uq").on(table.batchId),
    index6("batch_resolutions_outcome_idx").on(table.outcome)
  ]
);

// ../../packages/db/src/schema/claims.ts
import { sql as sql5 } from "drizzle-orm";
import {
  bigint as bigint2,
  check as check4,
  index as index7,
  integer as integer5,
  pgEnum as pgEnum9,
  pgTable as pgTable9,
  text as text9,
  timestamp as timestamp9,
  uniqueIndex as uniqueIndex9,
  uuid as uuid9
} from "drizzle-orm/pg-core";
var claimStatus = pgEnum9("claim_status", [
  "pending",
  "submitted",
  "confirmed",
  "failed"
]);
var claims = pgTable9(
  "claims",
  {
    id: uuid9("id").primaryKey(),
    batchId: uuid9("batch_id").notNull().references(() => coverBatches.id),
    enrollmentId: uuid9("enrollment_id").notNull().references(() => enrollments.id),
    wallet: text9("wallet").notNull(),
    amountStroops: bigint2("amount_stroops", { mode: "bigint" }).notNull(),
    status: claimStatus("status").notNull().default("pending"),
    attempts: integer5("attempts").notNull().default(0),
    txHash: text9("tx_hash"),
    paidAt: timestamp9("paid_at", { withTimezone: true, mode: "date" }),
    failureCode: text9("failure_code"),
    createdAt: timestamp9("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp9("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex9("claims_enrollment_uq").on(table.enrollmentId),
    index7("claims_batch_status_idx").on(table.batchId, table.status),
    check4("claims_amount_positive_ck", sql5`${table.amountStroops} > 0`),
    check4("claims_attempts_non_negative_ck", sql5`${table.attempts} >= 0`)
  ]
);

// ../../packages/db/src/schema/cashouts.ts
import { sql as sql6 } from "drizzle-orm";
import {
  bigint as bigint3,
  index as index8,
  pgEnum as pgEnum10,
  pgTable as pgTable10,
  text as text10,
  timestamp as timestamp10,
  uniqueIndex as uniqueIndex10,
  uuid as uuid10
} from "drizzle-orm/pg-core";
var cashoutStatus = pgEnum10("cashout_status", [
  "pending",
  "paid",
  "failed",
  "reversed"
]);
var cashoutRequests = pgTable10(
  "cashout_requests",
  {
    id: uuid10("id").primaryKey(),
    claimId: uuid10("claim_id").notNull().references(() => claims.id),
    provider: text10("provider").notNull(),
    externalId: text10("external_id"),
    status: cashoutStatus("status").notNull().default("pending"),
    amountLocal: bigint3("amount_local", { mode: "bigint" }),
    currency: text10("currency"),
    failureCode: text10("failure_code"),
    createdAt: timestamp10("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp10("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex10("cashout_requests_claim_uq").on(table.claimId),
    uniqueIndex10("cashout_requests_provider_external_uq").on(table.provider, table.externalId).where(sql6`${table.externalId} IS NOT NULL`),
    index8("cashout_requests_status_idx").on(table.status)
  ]
);

// ../../packages/db/src/schema/chain.ts
import { sql as sql7 } from "drizzle-orm";
import {
  bigint as bigint4,
  index as index9,
  pgEnum as pgEnum11,
  pgTable as pgTable11,
  primaryKey,
  text as text11,
  timestamp as timestamp11,
  uniqueIndex as uniqueIndex11,
  uuid as uuid11
} from "drizzle-orm/pg-core";
var chainTransactionStatus = pgEnum11("chain_transaction_status", [
  "pending",
  "submitted",
  "confirmed",
  "failed"
]);
var chainTransactions = pgTable11(
  "chain_transactions",
  {
    id: uuid11("id").primaryKey(),
    kind: text11("kind").notNull(),
    entityId: uuid11("entity_id"),
    idempotencyKey: text11("idempotency_key").notNull(),
    txHash: text11("tx_hash"),
    status: chainTransactionStatus("status").notNull().default("pending"),
    error: text11("error"),
    createdAt: timestamp11("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex11("chain_transactions_idempotency_key_uq").on(
      table.idempotencyKey
    ),
    index9("chain_transactions_entity_idx").on(table.entityId),
    index9("chain_transactions_status_idx").on(table.status)
  ]
);
var chainCursor = pgTable11(
  "chain_cursor",
  {
    network: text11("network").notNull(),
    contractId: text11("contract_id").notNull(),
    lastLedger: bigint4("last_ledger", { mode: "bigint" }).notNull().default(sql7`0`),
    lastEventCursor: text11("last_event_cursor"),
    updatedAt: timestamp11("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    primaryKey({
      columns: [table.network, table.contractId],
      name: "chain_cursor_pk"
    })
  ]
);

// ../../packages/db/src/schema/reconciliation.ts
import {
  bigint as bigint5,
  date,
  pgEnum as pgEnum12,
  pgTable as pgTable12,
  timestamp as timestamp12,
  uniqueIndex as uniqueIndex12,
  uuid as uuid12
} from "drizzle-orm/pg-core";
var reconciliationStatus = pgEnum12("reconciliation_status", [
  "matched",
  "difference"
]);
var dailyReconciliations = pgTable12(
  "daily_reconciliations",
  {
    id: uuid12("id").primaryKey(),
    date: date("date", { mode: "string" }).notNull(),
    chainBalance: bigint5("chain_balance", { mode: "bigint" }).notNull(),
    chainReserved: bigint5("chain_reserved", { mode: "bigint" }).notNull(),
    dbPaid: bigint5("db_paid", { mode: "bigint" }).notNull(),
    dbPending: bigint5("db_pending", { mode: "bigint" }).notNull(),
    difference: bigint5("difference", { mode: "bigint" }).notNull(),
    status: reconciliationStatus("status").notNull().default("matched"),
    createdAt: timestamp12("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex12("daily_reconciliations_date_uq").on(table.date)
  ]
);

// ../../packages/db/src/schema/alerts.ts
import {
  index as index10,
  pgEnum as pgEnum13,
  pgTable as pgTable13,
  text as text12,
  timestamp as timestamp13,
  uniqueIndex as uniqueIndex13,
  uuid as uuid13
} from "drizzle-orm/pg-core";
var opsAlertSeverity = pgEnum13("ops_alert_severity", [
  "info",
  "warning",
  "critical"
]);
var opsAlerts = pgTable13(
  "ops_alerts",
  {
    id: uuid13("id").primaryKey(),
    dedupeKey: text12("dedupe_key").notNull(),
    code: text12("code").notNull(),
    severity: opsAlertSeverity("severity").notNull(),
    entityId: text12("entity_id"),
    message: text12("message").notNull(),
    sentAt: timestamp13("sent_at", { withTimezone: true, mode: "date" }).notNull(),
    createdAt: timestamp13("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    updatedAt: timestamp13("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex13("ops_alerts_dedupe_key_uq").on(table.dedupeKey),
    index10("ops_alerts_code_idx").on(table.code)
  ]
);

// ../../packages/db/src/schema/auth.ts
import {
  index as index11,
  pgTable as pgTable14,
  text as text13,
  timestamp as timestamp14,
  uuid as uuid14
} from "drizzle-orm/pg-core";
var authCodes = pgTable14(
  "auth_codes",
  {
    id: uuid14("id").primaryKey(),
    userId: uuid14("user_id").notNull().references(() => users.id),
    codeHash: text13("code_hash").notNull(),
    expiresAt: timestamp14("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    usedAt: timestamp14("used_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp14("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    index11("auth_codes_user_idx").on(table.userId),
    index11("auth_codes_hash_idx").on(table.codeHash)
  ]
);

// ../../packages/db/src/schema/audit.ts
import { sql as sql8 } from "drizzle-orm";
import {
  index as index12,
  jsonb as jsonb3,
  pgEnum as pgEnum14,
  pgTable as pgTable15,
  text as text14,
  timestamp as timestamp15,
  uuid as uuid15
} from "drizzle-orm/pg-core";
var auditActorType = pgEnum14("audit_actor_type", [
  "user",
  "system",
  "worker"
]);
var auditLog = pgTable15(
  "audit_log",
  {
    id: uuid15("id").primaryKey(),
    actorType: auditActorType("actor_type").notNull(),
    actorId: text14("actor_id"),
    orgId: uuid15("org_id").references(() => organizations.id),
    action: text14("action").notNull(),
    entityType: text14("entity_type").notNull(),
    entityId: text14("entity_id").notNull(),
    metadata: jsonb3("metadata").$type().notNull().default(sql8`'{}'::jsonb`),
    createdAt: timestamp15("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow()
  },
  (table) => [
    index12("audit_log_org_created_idx").on(table.orgId, table.createdAt),
    index12("audit_log_entity_idx").on(table.entityType, table.entityId),
    index12("audit_log_created_idx").on(table.createdAt)
  ]
);

// ../../packages/db/src/client.ts
function createDb(connectionString) {
  const pool = new Pool({ connectionString });
  const db = drizzle(pool, { schema: schema_exports });
  return {
    db,
    pool,
    close: async () => {
      await pool.end();
    }
  };
}

// ../../packages/stellar/src/config.ts
function isContractId(value) {
  return /^C[A-Z2-7]{55}$/.test(value);
}

// ../../packages/stellar/src/network.ts
import { Networks } from "@stellar/stellar-sdk";
var LOCAL_NETWORK_PASSPHRASE = "Standalone Network ; February 2017";
function networkPassphraseFor(network) {
  switch (network) {
    case "testnet":
      return Networks.TESTNET;
    case "mainnet":
      return Networks.PUBLIC;
    case "local":
      return LOCAL_NETWORK_PASSPHRASE;
  }
}

// ../../packages/stellar/src/scval.ts
import { Address, xdr } from "@stellar/stellar-sdk";
var ScValDecodeError = class extends Error {
  constructor(message) {
    super(message);
    this.name = "ScValDecodeError";
  }
};
function readSymbol(value, label) {
  if (!(value instanceof xdr.ScValSymbol) || typeof value.value !== "string") {
    throw new ScValDecodeError(`${label} must be a symbol.`);
  }
  return value.value;
}
function readU32(value, label) {
  if (!(value instanceof xdr.ScValU32) || typeof value.value !== "number") {
    throw new ScValDecodeError(`${label} must be a u32.`);
  }
  return value.value;
}
function readU64(value, label) {
  if (!(value instanceof xdr.ScValU64) || typeof value.value !== "bigint") {
    throw new ScValDecodeError(`${label} must be a u64.`);
  }
  return value.value;
}
function readI128(value, label) {
  if (!(value instanceof xdr.ScValI128)) {
    throw new ScValDecodeError(`${label} must be an i128.`);
  }
  const { hi, lo } = value.value;
  if (typeof hi !== "bigint" || typeof lo !== "bigint") {
    throw new ScValDecodeError(`${label} must be an i128.`);
  }
  return (hi << 64n) + lo;
}
function readBool(value, label) {
  if (!(value instanceof xdr.ScValBool) || typeof value.value !== "boolean") {
    throw new ScValDecodeError(`${label} must be a bool.`);
  }
  return value.value;
}
function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
function readBytes(value, label) {
  if (!(value instanceof xdr.ScValBytes)) {
    throw new ScValDecodeError(`${label} must be bytes.`);
  }
  const wrapped = value.value;
  if (wrapped === null || wrapped === void 0) {
    throw new ScValDecodeError(`${label} must be bytes.`);
  }
  const bytes = wrapped.value;
  if (!(bytes instanceof Uint8Array)) {
    throw new ScValDecodeError(`${label} must be bytes.`);
  }
  return bytesToHex(bytes);
}
function readBytes32(value, label) {
  const hex = readBytes(value, label);
  if (hex.length !== 64) {
    throw new ScValDecodeError(`${label} must be 32 bytes.`);
  }
  return hex;
}
function readAddress(value, label) {
  if (!(value instanceof xdr.ScValAddress)) {
    throw new ScValDecodeError(`${label} must be an address.`);
  }
  try {
    return Address.fromScVal(value).toString();
  } catch {
    throw new ScValDecodeError(`${label} is not a valid address.`);
  }
}
function readVec(value, label) {
  if (!(value instanceof xdr.ScValVec)) {
    throw new ScValDecodeError(`${label} must be a vec.`);
  }
  const items = value.value;
  if (!Array.isArray(items)) {
    throw new ScValDecodeError(`${label} must be a vec.`);
  }
  return items;
}
function readMap(value, label) {
  if (!(value instanceof xdr.ScValMap)) {
    throw new ScValDecodeError(`${label} must be a map.`);
  }
  const entries = value.value;
  if (!Array.isArray(entries)) {
    throw new ScValDecodeError(`${label} must be a map.`);
  }
  const out = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    out.set(readSymbol(entry.key, `${label} key`), entry.val);
  }
  return out;
}
function needField(fields, name) {
  const value = fields.get(name);
  if (!value) {
    throw new ScValDecodeError(`missing ${name}.`);
  }
  return value;
}

// ../../packages/stellar/src/contract-client.ts
import { rpc } from "@stellar/stellar-sdk";

// ../../packages/stellar/src/bindings/cover-pool.ts
import { Address as Address2, nativeToScVal, xdr as xdr2 } from "@stellar/stellar-sdk";

// ../../packages/shared/src/constants.ts
var MAX_BATCH_SIZE = 2e3;
var MAX_PROOF_DEPTH = 32;
var CHALLENGE_WINDOW_SECS = 48 * 60 * 60;
var MANUAL_FALLBACK_GRACE_SECS = 7 * 24 * 60 * 60;
var MERKLE_LEAF_DOMAIN = "SHAMBA_LEAF_V1";

// ../../packages/shared/src/money.ts
function computeBatchLiability(payoutStroops, enrollmentCount) {
  if (payoutStroops <= 0n) {
    throw new RangeError("Payout amount must be greater than zero.");
  }
  if (!Number.isInteger(enrollmentCount) || enrollmentCount <= 0) {
    throw new RangeError("Enrollment count must be a positive integer.");
  }
  if (enrollmentCount > MAX_BATCH_SIZE) {
    throw new RangeError(`Enrollment count cannot exceed ${MAX_BATCH_SIZE}.`);
  }
  return payoutStroops * BigInt(enrollmentCount);
}

// ../../packages/shared/src/time.ts
function toUnixSeconds(date2) {
  const millis = date2.getTime();
  if (!Number.isFinite(millis)) {
    throw new RangeError("Invalid date.");
  }
  return Math.floor(millis / 1e3);
}
function isValidIanaTimeZone(value) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

// ../../packages/shared/src/merkle.ts
var HEX32_PATTERN = /^[0-9a-f]{64}$/;
var I128_MIN = -(1n << 127n);
var I128_MAX = (1n << 127n) - 1n;
var I128_MOD = 1n << 128n;
function isHex32(value) {
  return HEX32_PATTERN.test(value);
}
function assertHex32(value, label = "hash") {
  if (!isHex32(value)) {
    throw new RangeError(`${label} must be 64 lowercase hex characters.`);
  }
  return value;
}
function hexToBytes(hex) {
  const bytes = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}
function bytesToHex2(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function sha256(data) {
  const copy = new Uint8Array(data);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", copy);
  return bytesToHex2(new Uint8Array(digest));
}
function encodeI128BE(value) {
  if (value < I128_MIN || value > I128_MAX) {
    throw new RangeError("payoutAmountStroops must fit in a signed 128-bit integer.");
  }
  const out = new Uint8Array(new ArrayBuffer(16));
  let remaining = value < 0n ? value + I128_MOD : value;
  for (let i = 15; i >= 0; i -= 1) {
    out[i] = Number(remaining & 0xffn);
    remaining >>= 8n;
  }
  return out;
}
function concatBytes(...parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}
function encodeLeafPreimage(input) {
  if (input.batchUuid.length !== 32) {
    throw new RangeError("batchUuid must be 32 bytes.");
  }
  if (input.walletBytes.length !== 32) {
    throw new RangeError("walletBytes must be 32 bytes.");
  }
  const domain = new TextEncoder().encode(MERKLE_LEAF_DOMAIN);
  return concatBytes(
    Uint8Array.of(0),
    domain,
    input.batchUuid,
    input.walletBytes,
    encodeI128BE(input.payoutAmountStroops)
  );
}
function uuidToLeafBytes(batchId) {
  const hex = batchId.replaceAll("-", "").toLowerCase();
  if (!/^[0-9a-f]{32}$/.test(hex)) {
    throw new RangeError("batchId must be a UUID.");
  }
  if (/^0{32}$/.test(hex)) {
    throw new RangeError("batchId must not be the zero UUID.");
  }
  const out = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 16; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}
function uuidToLeafHex(batchId) {
  return Array.from(
    uuidToLeafBytes(batchId),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");
}
async function hashLeaf(input) {
  return sha256(encodeLeafPreimage(input));
}
async function hashNode(left, right) {
  assertHex32(left, "left");
  assertHex32(right, "right");
  const [first, second] = left < right ? [left, right] : [right, left];
  return sha256(concatBytes(Uint8Array.of(1), hexToBytes(first), hexToBytes(second)));
}
async function computeMerkleRoot(leaf, proof) {
  assertHex32(leaf, "leaf");
  if (proof.length > MAX_PROOF_DEPTH) {
    throw new RangeError(`Merkle proof depth cannot exceed ${MAX_PROOF_DEPTH}.`);
  }
  let current = leaf;
  for (const sibling of proof) {
    current = await hashNode(current, sibling);
  }
  return current;
}
async function verifyMerkleProof(input) {
  const computed = await computeMerkleRoot(input.leaf, input.proof);
  return computed === assertHex32(input.root, "root");
}
async function buildMerkleTree(inputs) {
  if (inputs.length === 0) {
    throw new RangeError("Merkle tree needs at least one leaf.");
  }
  const leaves = await Promise.all(inputs.map(hashLeaf));
  const levels = [leaves];
  while (true) {
    const previous = levels[levels.length - 1];
    if (previous === void 0) {
      throw new RangeError("Merkle tree level is missing.");
    }
    if (previous.length <= 1) {
      break;
    }
    const next = [];
    for (let i = 0; i < previous.length; i += 2) {
      const left = previous[i];
      if (left === void 0) {
        throw new RangeError("Merkle tree node is missing.");
      }
      const right = i + 1 < previous.length ? previous[i + 1] ?? left : left;
      next.push(await hashNode(left, right));
    }
    levels.push(next);
  }
  const proofs = leaves.map((_, leafIndex) => {
    const proof = [];
    let index13 = leafIndex;
    for (let level = 0; level < levels.length - 1; level += 1) {
      const nodes = levels[level];
      if (nodes === void 0) {
        throw new RangeError("Merkle tree level is missing.");
      }
      const siblingIndex = index13 % 2 === 0 ? index13 + 1 : index13 - 1;
      const sibling = siblingIndex < nodes.length ? nodes[siblingIndex] : nodes[index13];
      if (sibling === void 0) {
        throw new RangeError("Merkle proof sibling is missing.");
      }
      proof.push(sibling);
      index13 = Math.floor(index13 / 2);
    }
    if (proof.length > MAX_PROOF_DEPTH) {
      throw new RangeError(`Merkle proof depth cannot exceed ${MAX_PROOF_DEPTH}.`);
    }
    return proof;
  });
  const topLevel = levels[levels.length - 1];
  const root = topLevel?.[0];
  if (root === void 0) {
    throw new RangeError("Merkle root is missing.");
  }
  return { root, leaves, levels, proofs };
}

// ../../packages/shared/src/refs.ts
var ORG_REF_DOMAIN = "SHAMBA_ORG_V1";
var GRID_REF_DOMAIN = "SHAMBA_GRID_V1";
async function sha256Hex(data) {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(data)
  );
  return Array.from(
    new Uint8Array(digest),
    (byte) => byte.toString(16).padStart(2, "0")
  ).join("");
}
async function orgRefFor(orgId) {
  const normalized = orgId.trim().toLowerCase();
  if (!normalized) {
    throw new RangeError("orgId must be non-empty.");
  }
  return sha256Hex(ORG_REF_DOMAIN + normalized);
}
async function gridRefFor(gridCellId) {
  if (!gridCellId || gridCellId.trim() === "") {
    throw new RangeError("gridCellId must be non-empty.");
  }
  return sha256Hex(GRID_REF_DOMAIN + gridCellId);
}

// ../../packages/shared/src/schemas/common.ts
import { z } from "zod";
var uuidSchema = z.uuid();
var isoUtcTimestampSchema = z.string().refine(
  (value) => value.endsWith("Z") && !Number.isNaN(Date.parse(value)),
  "Must be an ISO 8601 UTC timestamp."
);
var uintStringSchema = z.string().regex(/^(0|[1-9]\d*)$/, "Must be an unsigned integer string.");
var nonNegativeStroopsSchema = uintStringSchema;
var positiveStroopsSchema = uintStringSchema.refine(
  (value) => BigInt(value) > 0n,
  "Amount must be greater than zero."
);
var hex32Schema = z.string().regex(/^[0-9a-f]{64}$/, "Must be 64 lowercase hex characters.");
var stellarAccountAddressSchema = z.string().regex(/^G[A-Z2-7]{55}$/, "Must be a Stellar account address.");
var phoneE164Schema = z.string().regex(/^\+[1-9]\d{7,14}$/, "Must be an E.164 phone number.");

// ../../packages/shared/src/schemas/farmer.ts
import { z as z2 } from "zod";
var farmerStatusSchema = z2.enum(["active", "inactive"]);
var consentMethodSchema = z2.enum(["oral", "written", "agent_assisted"]);
var payoutAccountStatusSchema = z2.enum(["active", "replaced"]);
var coordinatesSchema = z2.object({
  lat: z2.number().finite().min(-90).max(90),
  lon: z2.number().finite().min(-180).max(180)
});
var farmerConsentInputSchema = z2.object({
  version: z2.string().min(1).max(32),
  language: z2.string().min(2).max(32),
  method: consentMethodSchema,
  capturedAt: isoUtcTimestampSchema
});
var farmerInputSchema = z2.object({
  externalRef: z2.string().trim().min(1).max(64),
  fullName: z2.string().trim().min(1).max(200),
  phone: phoneE164Schema,
  lat: coordinatesSchema.shape.lat,
  lon: coordinatesSchema.shape.lon,
  payoutAddress: stellarAccountAddressSchema,
  payoutProvider: z2.string().trim().min(1).max(64),
  consent: farmerConsentInputSchema
});
var farmerSchema = z2.object({
  id: uuidSchema,
  orgId: uuidSchema,
  externalRef: z2.string(),
  fullNameEnc: z2.string(),
  phoneEnc: z2.string(),
  phoneHash: z2.string(),
  lat: z2.string(),
  lon: z2.string(),
  gridCellId: z2.string(),
  status: farmerStatusSchema,
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema
});
var farmerMaskedSchema = z2.object({
  id: uuidSchema,
  orgId: uuidSchema,
  externalRef: z2.string(),
  displayName: z2.string(),
  maskedPhone: z2.string(),
  gridCellId: z2.string(),
  payoutAddress: stellarAccountAddressSchema,
  payoutProvider: z2.string(),
  status: farmerStatusSchema
});

// ../../packages/shared/src/schemas/batch.ts
import { z as z3 } from "zod";
var batchStatusSchema = z3.enum([
  "draft",
  "pending_chain",
  "active",
  "trigger_proposed",
  "disputed",
  "triggered",
  "expired",
  "chain_failed"
]);
var batchInputSchema = z3.object({
  orgId: uuidSchema,
  seasonName: z3.string().trim().min(1).max(80),
  gridCellId: z3.string().trim().min(1).max(64),
  timezone: z3.string().refine(isValidIanaTimeZone, "Must be an IANA timezone."),
  seasonStart: isoUtcTimestampSchema,
  seasonEnd: isoUtcTimestampSchema,
  evaluationAt: isoUtcTimestampSchema,
  thresholdMmX100: z3.number().int().min(1).max(1e7),
  payoutAmountStroops: positiveStroopsSchema,
  premiumStroops: nonNegativeStroopsSchema.default("0")
}).superRefine((value, ctx) => {
  const start = Date.parse(value.seasonStart);
  const end = Date.parse(value.seasonEnd);
  const evaluation = Date.parse(value.evaluationAt);
  if (!(start < end && end < evaluation)) {
    ctx.addIssue({
      code: "custom",
      path: ["evaluationAt"],
      message: "Evaluation date must be after the season end date, and season end must be after season start."
    });
  }
});
var coverBatchSchema = z3.object({
  id: uuidSchema,
  orgId: uuidSchema,
  onchainBatchId: uintStringSchema.nullable(),
  seasonName: z3.string(),
  gridCellId: z3.string(),
  timezone: z3.string(),
  seasonStart: isoUtcTimestampSchema,
  seasonEnd: isoUtcTimestampSchema,
  evaluationAt: isoUtcTimestampSchema,
  thresholdMmX100: z3.number().int().min(1),
  payoutAmountStroops: positiveStroopsSchema,
  premiumStroops: nonNegativeStroopsSchema,
  totalLiabilityStroops: positiveStroopsSchema,
  merkleRoot: hex32Schema.nullable(),
  status: batchStatusSchema,
  txHash: z3.string().nullable(),
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema
});

// ../../packages/shared/src/schemas/weather.ts
import { z as z4 } from "zod";
var weatherRoleSchema = z4.enum(["primary", "check"]);
var observationStatusSchema = z4.enum(["proposed", "challenged", "finalized", "failed"]);
var weatherObservationSchema = z4.object({
  id: uuidSchema,
  batchId: uuidSchema,
  role: weatherRoleSchema,
  source: z4.string().min(1).max(64),
  gridCellId: z4.string().min(1).max(64),
  seasonStart: isoUtcTimestampSchema,
  seasonEnd: isoUtcTimestampSchema,
  rainfallMmX100: z4.number().int().min(0),
  expectedDays: z4.number().int().min(1),
  observedDays: z4.number().int().min(0),
  rawUri: z4.string().min(1),
  rawSha256: hex32Schema,
  datasetVersion: z4.string().min(1).max(64),
  computedAt: isoUtcTimestampSchema,
  createdAt: isoUtcTimestampSchema
}).refine((value) => value.observedDays <= value.expectedDays, {
  path: ["observedDays"],
  message: "Observed days cannot exceed expected days."
});
var oracleProposalSchema = z4.object({
  id: uuidSchema,
  batchId: uuidSchema,
  rainfallMmX100: z4.number().int().min(0),
  dataHash: hex32Schema,
  observedAt: isoUtcTimestampSchema,
  signatures: z4.array(z4.string().min(1)).min(2).max(3),
  txHash: z4.string().nullable(),
  proposedAt: isoUtcTimestampSchema.nullable(),
  challengeDeadline: isoUtcTimestampSchema.nullable(),
  status: observationStatusSchema,
  createdAt: isoUtcTimestampSchema
});

// ../../packages/shared/src/schemas/claim.ts
import { z as z5 } from "zod";
var claimStatusSchema = z5.enum(["pending", "submitted", "confirmed", "failed"]);
var cashoutStatusSchema = z5.enum(["pending", "paid", "failed", "reversed"]);
var claimSchema = z5.object({
  id: uuidSchema,
  batchId: uuidSchema,
  enrollmentId: uuidSchema,
  wallet: stellarAccountAddressSchema,
  amountStroops: positiveStroopsSchema,
  status: claimStatusSchema,
  attempts: z5.number().int().min(0),
  txHash: z5.string().nullable(),
  paidAt: isoUtcTimestampSchema.nullable(),
  failureCode: z5.string().nullable(),
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema
});
var claimProofInputSchema = z5.object({
  batchId: uuidSchema,
  wallet: stellarAccountAddressSchema,
  proof: z5.array(z5.string()).max(MAX_PROOF_DEPTH)
});
var cashoutRequestSchema = z5.object({
  id: uuidSchema,
  claimId: uuidSchema,
  provider: z5.string().min(1).max(64),
  externalId: z5.string().nullable(),
  status: cashoutStatusSchema,
  amountLocal: z5.string().regex(/^(0|[1-9]\d*)$/).nullable(),
  currency: z5.string().length(3).nullable(),
  failureCode: z5.string().nullable(),
  createdAt: isoUtcTimestampSchema,
  updatedAt: isoUtcTimestampSchema
});

// ../../packages/shared/src/schemas/api.ts
import { z as z6 } from "zod";
var apiErrorSchema = z6.object({
  error: z6.object({
    code: z6.string().min(1),
    message: z6.string().min(1),
    requestId: z6.string().min(1)
  })
});
var healthResponseSchema = z6.object({
  status: z6.literal("ok"),
  service: z6.string().min(1),
  version: z6.string().min(1)
});
var idempotencyKeySchema = z6.string().min(8).max(128);
var paginationQuerySchema = z6.object({
  limit: z6.coerce.number().int().min(1).max(100).default(50),
  cursor: z6.string().min(1).optional()
});

// ../../packages/stellar/src/bindings/cover-pool.ts
var U64_MAX = (1n << 64n) - 1n;
function enumKey(variant, ...args) {
  return new xdr2.ScValVec([nativeToScVal(variant, { type: "symbol" }), ...args]);
}
function configKey() {
  return enumKey("Config");
}
function reservedLiabilityKey() {
  return enumKey("ReservedLiability");
}
function nextBatchIdKey() {
  return enumKey("NextBatchId");
}
function addressToScVal(address, label) {
  try {
    return Address2.fromString(address).toScVal();
  } catch {
    throw new RangeError(`${label} must be a valid Stellar address.`);
  }
}
function batchKey(batchId) {
  if (batchId < 0n || batchId > U64_MAX) {
    throw new RangeError("batchId must fit in an unsigned 64-bit integer.");
  }
  return enumKey("Batch", nativeToScVal(batchId, { type: "u64" }));
}
function claimedKey(leafHash) {
  const checked = assertHex32(leafHash, "leafHash");
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i += 1) {
    bytes[i] = Number.parseInt(checked.slice(i * 2, i * 2 + 2), 16);
  }
  return enumKey("Claimed", nativeToScVal(bytes, { type: "bytes" }));
}
function sacBalanceKey(holder) {
  return enumKey("Balance", addressToScVal(holder, "balance holder"));
}
function findInstanceEntry(instance, key) {
  const storage = instance.storage;
  if (!Array.isArray(storage)) {
    return null;
  }
  const wanted = key.toXDR("base64");
  for (const entry of storage) {
    if (entry.key.toXDR("base64") === wanted) {
      return entry.val;
    }
  }
  return null;
}
function entryDataValue(entry, label) {
  if (!(entry instanceof xdr2.LedgerEntryDataContractData)) {
    throw new ScValDecodeError(`${label} is not a contract-data entry.`);
  }
  return entry.value.val;
}
function decodeBatchStatus(value) {
  const items = readVec(value, "status");
  if (items.length !== 1) {
    throw new ScValDecodeError("status must be a batch status.");
  }
  const variant = items[0];
  if (!variant) {
    throw new ScValDecodeError("status must be a batch status.");
  }
  const name = readSymbol(variant, "status");
  switch (name) {
    case "Active":
    case "Proposed":
    case "Disputed":
    case "Triggered":
    case "Expired":
      return name;
    default:
      throw new ScValDecodeError(`status has unknown variant ${name}.`);
  }
}
function readOption(value, label, read) {
  if (value instanceof xdr2.ScValVoid) {
    return null;
  }
  return read(value, label);
}
function decodeConfig(value) {
  const fields = readMap(value, "Config");
  const signers = readVec(needField(fields, "oracle_signers"), "oracle_signers");
  if (signers.length !== 3) {
    throw new ScValDecodeError("Config.oracle_signers must have 3 keys.");
  }
  return {
    admin: readAddress(needField(fields, "admin"), "admin"),
    capitalProvider: readAddress(needField(fields, "capital_provider"), "capital_provider"),
    pauseGuardian: readAddress(needField(fields, "pause_guardian"), "pause_guardian"),
    riskChallenger: readAddress(needField(fields, "risk_challenger"), "risk_challenger"),
    usdc: readAddress(needField(fields, "usdc"), "usdc"),
    oracleSigners: signers.map(
      (signer, index13) => readBytes32(signer, `oracle_signers[${index13}]`)
    ),
    oracleThreshold: readU32(needField(fields, "oracle_threshold"), "oracle_threshold"),
    challengeWindowSecs: readU64(
      needField(fields, "challenge_window_secs"),
      "challenge_window_secs"
    ),
    manualGraceSecs: readU64(needField(fields, "manual_grace_secs"), "manual_grace_secs"),
    enrollmentPaused: readBool(needField(fields, "enrollment_paused"), "enrollment_paused"),
    openProposals: readU32(needField(fields, "open_proposals"), "open_proposals")
  };
}
function decodeReservedLiability(value) {
  return readI128(value, "ReservedLiability");
}
function decodeNextBatchId(value) {
  return readU64(value, "NextBatchId");
}
function decodeBatch(value) {
  const fields = readMap(value, "Batch");
  return {
    orgRef: readBytes32(needField(fields, "org_ref"), "org_ref"),
    gridRef: readBytes32(needField(fields, "grid_ref"), "grid_ref"),
    challenger: readAddress(needField(fields, "challenger"), "challenger"),
    batchUuid: readBytes32(needField(fields, "batch_uuid"), "batch_uuid"),
    seasonStartTs: readU64(needField(fields, "season_start_ts"), "season_start_ts"),
    seasonEndTs: readU64(needField(fields, "season_end_ts"), "season_end_ts"),
    evaluationTs: readU64(needField(fields, "evaluation_ts"), "evaluation_ts"),
    thresholdMmX100: readU32(needField(fields, "threshold_mm_x100"), "threshold_mm_x100"),
    payoutAmount: readI128(needField(fields, "payout_amount"), "payout_amount"),
    enrollmentCount: readU32(needField(fields, "enrollment_count"), "enrollment_count"),
    merkleRoot: readBytes32(needField(fields, "merkle_root"), "merkle_root"),
    liability: readI128(needField(fields, "liability"), "liability"),
    status: decodeBatchStatus(needField(fields, "status")),
    proposedRainfallMmX100: readOption(
      needField(fields, "proposed_rainfall_mm_x100"),
      "proposed_rainfall_mm_x100",
      readU32
    ),
    proposedDataHash: readOption(
      needField(fields, "proposed_data_hash"),
      "proposed_data_hash",
      (inner, label) => readBytes32(inner, label)
    ),
    proposedAt: readOption(needField(fields, "proposed_at"), "proposed_at", readU64),
    challengeDeadline: readOption(
      needField(fields, "challenge_deadline"),
      "challenge_deadline",
      readU64
    ),
    resolvedAt: readOption(needField(fields, "resolved_at"), "resolved_at", readU64),
    paidAmount: readI128(needField(fields, "paid_amount"), "paid_amount")
  };
}
function decodeSacBalance(value) {
  const fields = readMap(value, "SAC balance");
  return {
    amount: readI128(needField(fields, "amount"), "amount"),
    authorized: readBool(needField(fields, "authorized"), "authorized"),
    clawback: readBool(needField(fields, "clawback"), "clawback")
  };
}

// ../../packages/stellar/src/contract-client.ts
var ContractReadError = class extends Error {
  code;
  constructor(code, message, options) {
    super(message, options);
    this.name = "ContractReadError";
    this.code = code;
  }
};
function isNotFound(error) {
  return typeof error === "object" && error !== null && error.code === 404;
}
var CoverPoolClient = class {
  config;
  server;
  constructor(config, server) {
    this.config = config;
    this.server = server ?? new rpc.Server(config.rpcUrl);
  }
  requireContractId() {
    const contractId = this.config.coverPoolContractId;
    if (!contractId || !isContractId(contractId)) {
      throw new ContractReadError(
        "CONTRACT_NOT_CONFIGURED",
        "COVER_POOL_CONTRACT_ID is not a valid contract address."
      );
    }
    return contractId;
  }
  requireUsdcSacAddress() {
    const usdc = this.config.usdcSacAddress;
    if (!usdc || !isContractId(usdc)) {
      throw new ContractReadError(
        "USDC_NOT_CONFIGURED",
        "USDC_SAC_ADDRESS is not a valid contract address."
      );
    }
    return usdc;
  }
  lookupError(error, what) {
    if (isNotFound(error)) {
      return new ContractReadError(
        "CONTRACT_NOT_FOUND",
        `${what} not found on ${this.config.network}.`,
        { cause: error }
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    return new ContractReadError("RPC_ERROR", `failed to read ${what}: ${detail}`, {
      cause: error
    });
  }
  malformed(error) {
    const detail = error instanceof Error ? error.message : String(error);
    return new ContractReadError("MALFORMED_STATE", detail, { cause: error });
  }
  /**
   * Read pool accounting: config, reserved liability, next batch ID, and
   * the USDC balance held by the contract. Throws ACCOUNTING_MISMATCH
   * when reserved liability exceeds the balance.
   */
  async getPoolState() {
    const contractId = this.requireContractId();
    const usdc = this.requireUsdcSacAddress();
    let instance;
    try {
      instance = await this.server.getContractInstance(contractId);
    } catch (error) {
      throw this.lookupError(error, `contract ${contractId}`);
    }
    let config;
    let reservedLiability;
    let nextBatchId;
    try {
      const configVal = findInstanceEntry(instance, configKey());
      const reservedVal = findInstanceEntry(instance, reservedLiabilityKey());
      const nextVal = findInstanceEntry(instance, nextBatchIdKey());
      if (!configVal || !reservedVal || !nextVal) {
        throw new ScValDecodeError(
          "instance storage is missing Config, ReservedLiability, or NextBatchId."
        );
      }
      config = decodeConfig(configVal);
      reservedLiability = decodeReservedLiability(reservedVal);
      nextBatchId = decodeNextBatchId(nextVal);
    } catch (error) {
      throw this.malformed(error);
    }
    let poolBalance = 0n;
    let usdcFrozen = false;
    try {
      const entry = await this.server.getContractData(
        usdc,
        sacBalanceKey(contractId),
        rpc.Durability.Persistent
      );
      const balance = decodeSacBalance(entryDataValue(entry.val, "pool USDC balance"));
      poolBalance = balance.amount;
      usdcFrozen = !balance.authorized;
    } catch (error) {
      if (error instanceof ScValDecodeError) {
        throw this.malformed(error);
      }
      if (!isNotFound(error)) {
        throw this.lookupError(error, `USDC balance for ${contractId}`);
      }
    }
    const freeCapital = poolBalance - reservedLiability;
    if (freeCapital < 0n) {
      throw new ContractReadError(
        "ACCOUNTING_MISMATCH",
        `reserved liability exceeds pool balance (reserved=${reservedLiability}, balance=${poolBalance}).`,
        { cause: void 0 }
      );
    }
    return { config, reservedLiability, nextBatchId, poolBalance, usdcFrozen, freeCapital };
  }
  /** Read one batch. Returns null when the batch does not exist. */
  async getBatch(batchId) {
    const contractId = this.requireContractId();
    const key = batchKey(batchId);
    let entry;
    try {
      entry = await this.server.getContractData(contractId, key, rpc.Durability.Persistent);
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw this.lookupError(error, `batch ${batchId}`);
    }
    try {
      return decodeBatch(entryDataValue(entry.val, `batch ${batchId}`));
    } catch (error) {
      throw this.malformed(error);
    }
  }
  /** Check a claim marker. True when the leaf was already paid. */
  async isClaimed(leafHash) {
    const contractId = this.requireContractId();
    const key = claimedKey(leafHash);
    try {
      await this.server.getContractData(contractId, key, rpc.Durability.Persistent);
      return true;
    } catch (error) {
      if (isNotFound(error)) {
        return false;
      }
      throw this.lookupError(error, "claim marker");
    }
  }
};

// ../../packages/stellar/src/addresses.ts
import { StrKey } from "@stellar/stellar-sdk";
function accountAddressToBytes(address) {
  const bytes = StrKey.decodeEd25519PublicKey(address);
  return Uint8Array.from(bytes);
}

// ../../packages/stellar/src/tx/args.ts
import { Address as Address3, nativeToScVal as nativeToScVal2, xdr as xdr3 } from "@stellar/stellar-sdk";
var U32_MAX = 4294967295;
var U64_MAX2 = (1n << 64n) - 1n;
var I128_MIN2 = -(1n << 127n);
var I128_MAX2 = (1n << 127n) - 1n;
function argU32(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > U32_MAX) {
    throw new RangeError(`${label} must be an unsigned 32-bit integer.`);
  }
  return nativeToScVal2(value, { type: "u32" });
}
function argU64(value, label) {
  if (typeof value !== "bigint" || value < 0n || value > U64_MAX2) {
    throw new RangeError(`${label} must be an unsigned 64-bit integer.`);
  }
  return nativeToScVal2(value, { type: "u64" });
}
function argI128(value, label) {
  if (typeof value !== "bigint" || value < I128_MIN2 || value > I128_MAX2) {
    throw new RangeError(`${label} must be a signed 128-bit integer.`);
  }
  return nativeToScVal2(value, { type: "i128" });
}
function argBool(value) {
  return nativeToScVal2(value, { type: "bool" });
}
function argAddress(address, label) {
  try {
    return Address3.fromString(address).toScVal();
  } catch {
    throw new RangeError(`${label} must be a valid Stellar address.`);
  }
}
function hexToBytes2(hex, bytes, label) {
  const pattern = new RegExp(`^[0-9a-fA-F]{${bytes * 2}}$`);
  if (!pattern.test(hex)) {
    throw new RangeError(`${label} must be ${bytes * 2} hex characters.`);
  }
  const out = new Uint8Array(bytes);
  for (let i = 0; i < bytes; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}
function argBytes32(hex, label) {
  return nativeToScVal2(hexToBytes2(hex, 32, label), { type: "bytes" });
}
function argVec(items) {
  return new xdr3.ScValVec(items);
}

// ../../packages/stellar/src/tx/build.ts
import { Address as Address4, BASE_FEE, Contract, rpc as rpc2, TransactionBuilder } from "@stellar/stellar-sdk";
var UNSIGNED_TX_TIMEOUT_SECS = 300;
var TxBuildError = class extends Error {
  code;
  constructor(code, message, options) {
    super(message, options);
    this.name = "TxBuildError";
    this.code = code;
  }
};
async function buildUnsignedTx(request, config, server) {
  const contractId = config.coverPoolContractId;
  if (!contractId || !isContractId(contractId)) {
    throw new TxBuildError("NOT_CONFIGURED", "COVER_POOL_CONTRACT_ID is not configured.");
  }
  try {
    Address4.fromString(request.sourcePublicKey);
  } catch {
    throw new TxBuildError("INVALID_INPUT", "sourcePublicKey must be a valid Stellar address.");
  }
  const rpcServer = server ?? new rpc2.Server(config.rpcUrl);
  let source;
  try {
    source = await rpcServer.getAccount(request.sourcePublicKey);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TxBuildError("RPC_ERROR", `failed to load source account: ${detail}`, {
      cause: error
    });
  }
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: config.networkPassphrase
  }).addOperation(new Contract(contractId).call(request.functionName, ...request.args)).setTimeout(UNSIGNED_TX_TIMEOUT_SECS).build();
  try {
    const prepared = await rpcServer.prepareTransaction(tx);
    return prepared.toXDR();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new TxBuildError(
      "SIMULATION_FAILED",
      `simulation failed for ${request.functionName}: ${detail}`,
      { cause: error }
    );
  }
}

// ../../packages/stellar/src/tx/create-batch.ts
async function buildCreateBatchTx(input, config, server) {
  return buildUnsignedTx(
    {
      functionName: "create_batch",
      args: [
        argBytes32(input.orgRef, "orgRef"),
        argBytes32(input.gridRef, "gridRef"),
        argAddress(input.challenger, "challenger"),
        argBytes32(input.batchUuid, "batchUuid"),
        argU64(input.seasonStartTs, "seasonStartTs"),
        argU64(input.seasonEndTs, "seasonEndTs"),
        argU64(input.evaluationTs, "evaluationTs"),
        argU32(input.thresholdMmX100, "thresholdMmX100"),
        argI128(input.payoutAmountStroops, "payoutAmountStroops"),
        argU32(input.enrollmentCount, "enrollmentCount"),
        argBytes32(input.merkleRoot, "merkleRoot"),
        argI128(input.premiumStroops, "premiumStroops")
      ],
      sourcePublicKey: input.sourcePublicKey
    },
    config,
    server
  );
}

// ../../packages/stellar/src/tx/challenge.ts
async function buildChallengeTx(input, config, server) {
  return buildUnsignedTx(
    {
      functionName: "challenge_observation",
      args: [
        argU64(input.batchId, "batchId"),
        argAddress(input.challenger, "challenger"),
        argBytes32(input.reasonHash, "reasonHash")
      ],
      sourcePublicKey: input.sourcePublicKey
    },
    config,
    server
  );
}

// ../../packages/stellar/src/tx/resolve.ts
async function buildResolveTx(input, config, server) {
  return buildUnsignedTx(
    {
      functionName: "resolve_batch",
      args: [
        argU64(input.batchId, "batchId"),
        argBool(input.triggered),
        argBytes32(input.evidenceHash, "evidenceHash")
      ],
      sourcePublicKey: input.sourcePublicKey
    },
    config,
    server
  );
}

// ../../packages/stellar/src/tx/claim.ts
async function buildClaimTx(input, config, server) {
  if (input.proof.length > MAX_PROOF_DEPTH) {
    throw new RangeError(`proof must have at most ${MAX_PROOF_DEPTH} entries.`);
  }
  return buildUnsignedTx(
    {
      functionName: "claim",
      args: [
        argU64(input.batchId, "batchId"),
        argAddress(input.wallet, "wallet"),
        argVec(input.proof.map((entry, index13) => argBytes32(entry, `proof[${index13}]`)))
      ],
      sourcePublicKey: input.sourcePublicKey
    },
    config,
    server
  );
}

// src/build-app.ts
import Fastify from "fastify";

// src/lib/http.ts
var ApiProblem = class extends Error {
  statusCode;
  code;
  details;
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = "ApiProblem";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
};
function sendNotImplemented(reply, area) {
  return reply.code(501).send({
    error: {
      code: "NOT_IMPLEMENTED",
      message: `${area} is not implemented yet.`,
      requestId: reply.request.id
    }
  });
}
function notImplementedHandler(area) {
  return async (_request, reply) => sendNotImplemented(reply, area);
}
function requireDb(db) {
  if (db === void 0) {
    throw new ApiProblem(
      503,
      "DATABASE_UNAVAILABLE",
      "The database is not configured for this API process."
    );
  }
  return db;
}
function requireStellar(config) {
  if (config === void 0 || !config.coverPoolContractId) {
    throw new ApiProblem(
      503,
      "CHAIN_NOT_CONFIGURED",
      "The CoverPool contract is not deployed on this network yet."
    );
  }
  return config;
}
function parseInput(schema, input) {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => {
      const path = issue.path.join(".") || "request";
      return `${path}: ${issue.message}`;
    }).join("; ");
    throw new ApiProblem(400, "VALIDATION_ERROR", message, parsed.error.issues);
  }
  return parsed.data;
}

// src/plugins/auth.ts
function bearerToken(request) {
  const header = request.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }
  const token = header.slice("Bearer ".length).trim();
  return token === "" ? null : token;
}
function registerAuth(app2, options) {
  app2.decorate("authenticate", async (request) => {
    const token = bearerToken(request);
    let session = null;
    if (token && options.verifier) {
      try {
        session = await options.verifier.verify(token);
      } catch {
        session = null;
      }
    }
    if (!session) {
      throw new ApiProblem(401, "UNAUTHORIZED", "A valid session token is required.");
    }
    request.user = session;
  });
}
function requireUser(request) {
  if (!request.user) {
    throw new ApiProblem(401, "UNAUTHORIZED", "A valid session token is required.");
  }
  return request.user;
}

// src/plugins/errors.ts
function errorStatusCode(error) {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const statusCode = error.statusCode;
    if (typeof statusCode === "number" && statusCode >= 400 && statusCode < 600) {
      return statusCode;
    }
  }
  return 500;
}
function errorCode(error, status) {
  if (status === 500) {
    return "INTERNAL_ERROR";
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = error.code;
    if (typeof code === "string" && code.length > 0) {
      return code;
    }
  }
  return "REQUEST_ERROR";
}
function errorDetails(error, status) {
  if (status >= 500 || typeof error !== "object" || error === null || !("details" in error)) {
    return void 0;
  }
  return error.details;
}
function registerErrorHandlers(app2) {
  app2.setErrorHandler((error, request, reply) => {
    const status = errorStatusCode(error);
    request.log.error({ err: error }, status >= 500 ? "unexpected server error" : "request failed");
    const details = errorDetails(error, status);
    reply.code(status).send({
      error: {
        code: errorCode(error, status),
        message: status === 500 ? "Unexpected server error." : error instanceof Error ? error.message : "Request failed.",
        requestId: request.id,
        ...details === void 0 ? {} : { details }
      }
    });
  });
  app2.setNotFoundHandler((request, reply) => {
    reply.code(404).send({
      error: {
        code: "NOT_FOUND",
        message: "Route not found.",
        requestId: request.id
      }
    });
  });
}

// src/plugins/security.ts
function registerSecurityHeaders(app2) {
  app2.addHook("onSend", async (_request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("X-Frame-Options", "DENY");
    reply.header("Referrer-Policy", "no-referrer");
    reply.removeHeader("X-Powered-By");
    return payload;
  });
}

// src/routes/auth.ts
import { z as z7 } from "zod";

// src/services/permissions.ts
import { and, eq } from "drizzle-orm";
async function requireOrgRole(db, userId, orgId, role) {
  const rows = await db.select({ role: orgMembers.role }).from(orgMembers).where(and(eq(orgMembers.userId, userId), eq(orgMembers.orgId, orgId))).limit(1);
  const actual = rows[0]?.role;
  if (actual === void 0) {
    throw new ApiProblem(403, "FORBIDDEN", "This account cannot access the organization.");
  }
  if (actual !== "org_admin" && actual !== role) {
    throw new ApiProblem(403, "FORBIDDEN", "This action needs the org_admin role.");
  }
  return actual;
}
async function requireOrgMember(db, userId, orgId) {
  return requireOrgRole(db, userId, orgId, "org_agent");
}
function requireOpsAccess(email, opsAdminEmails2) {
  if (!opsAdminEmails2.includes(email.toLowerCase())) {
    throw new ApiProblem(403, "FORBIDDEN", "This account cannot access operations.");
  }
}

// src/services/session.ts
import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { and as and2, eq as eq2, isNull } from "drizzle-orm";

// src/lib/ids.ts
import { randomBytes } from "node:crypto";
function newId(now = Date.now()) {
  if (!Number.isSafeInteger(now) || now < 0) {
    throw new RangeError("Timestamp must be a non-negative integer.");
  }
  const bytes = randomBytes(16);
  const timestamp16 = BigInt(now);
  for (let i = 0; i < 6; i += 1) {
    bytes[i] = Number(timestamp16 >> BigInt(8 * (5 - i)) & 0xffn);
  }
  bytes[6] = (bytes[6] ?? 0) & 15 | 112;
  bytes[8] = (bytes[8] ?? 0) & 63 | 128;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// src/services/audit.ts
async function writeAuditRecord(db, entry) {
  await db.insert(auditLog).values({
    id: newId(),
    actorType: entry.actorType,
    actorId: entry.actorId,
    orgId: entry.orgId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    metadata: entry.metadata
  });
}

// src/services/session.ts
var CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
var CODE_LENGTH = 12;
var CODE_TTL_HOURS = 24;
var TOKEN_TTL_HOURS = 12;
var TOKEN_ISSUER = "shambashield-api";
function generateInviteCode() {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}
function hashInviteCode(code) {
  return createHash("sha256").update(code, "utf8").digest("hex");
}
function codesEqual(a, b) {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}
function createLoginThrottle(maxAttempts = 10, windowMs = 10 * 6e4, now = Date.now) {
  const attempts = /* @__PURE__ */ new Map();
  const keyFor = (email) => email.trim().toLowerCase();
  return {
    check(email) {
      const entry = attempts.get(keyFor(email));
      if (entry && entry.resetAt > now() && entry.count >= maxAttempts) {
        throw new ApiProblem(
          429,
          "RATE_LIMITED",
          "Too many login attempts. Try again later."
        );
      }
    },
    recordFailure(email) {
      const key = keyFor(email);
      const entry = attempts.get(key);
      if (!entry || entry.resetAt <= now()) {
        attempts.set(key, { count: 1, resetAt: now() + windowMs });
        return;
      }
      entry.count += 1;
    },
    recordSuccess(email) {
      attempts.delete(keyFor(email));
    }
  };
}
async function issueInviteCode(db, email, actorUserId) {
  const normalized = email.trim().toLowerCase();
  return db.transaction(async (tx) => {
    const existing = await tx.select({ id: users.id, status: users.status }).from(users).where(eq2(users.email, normalized)).limit(1);
    let userId = existing[0]?.id;
    if (userId === void 0) {
      userId = newId();
      await tx.insert(users).values({
        id: userId,
        email: normalized,
        name: null,
        status: "invited"
      });
    } else if (existing[0]?.status === "disabled") {
      throw new ApiProblem(403, "ACCOUNT_DISABLED", "This account is disabled.");
    }
    const code = generateInviteCode();
    const expiresAt = new Date(Date.now() + CODE_TTL_HOURS * 36e5);
    await tx.insert(authCodes).values({
      id: newId(),
      userId,
      codeHash: hashInviteCode(code),
      expiresAt
    });
    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: actorUserId,
      orgId: null,
      action: "invites.issued",
      entityType: "user",
      entityId: userId,
      metadata: {}
    });
    return { userId, email: normalized, code, expiresAt: expiresAt.toISOString() };
  });
}
async function loginWithCode(db, email, code, secret, throttle) {
  const normalized = email.trim().toLowerCase();
  throttle.check(normalized);
  const userRows = await db.select({ id: users.id, email: users.email, status: users.status }).from(users).where(eq2(users.email, normalized)).limit(1);
  const user = userRows[0];
  if (user === void 0) {
    throttle.recordFailure(normalized);
    throw new ApiProblem(401, "INVALID_CREDENTIALS", "Email or code is wrong.");
  }
  if (user.status === "disabled") {
    throttle.recordFailure(normalized);
    throw new ApiProblem(403, "ACCOUNT_DISABLED", "This account is disabled.");
  }
  const codeRows = await db.select({ id: authCodes.id, codeHash: authCodes.codeHash, expiresAt: authCodes.expiresAt }).from(authCodes).where(and2(eq2(authCodes.userId, user.id), isNull(authCodes.usedAt)));
  const match = codeRows.find((row) => codesEqual(row.codeHash, hashInviteCode(code)));
  if (match === void 0 || match.expiresAt.getTime() <= Date.now()) {
    throttle.recordFailure(normalized);
    throw new ApiProblem(401, "INVALID_CREDENTIALS", "Email or code is wrong.");
  }
  await db.update(authCodes).set({ usedAt: /* @__PURE__ */ new Date() }).where(and2(eq2(authCodes.id, match.id), isNull(authCodes.usedAt)));
  throttle.recordSuccess(normalized);
  if (user.status === "invited") {
    await db.update(users).set({ status: "active" }).where(eq2(users.id, user.id));
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: user.id,
    orgId: null,
    action: "auth.login",
    entityType: "user",
    entityId: user.id,
    metadata: {}
  });
  const token = await signSessionToken(secret, { userId: user.id, email: user.email });
  return {
    token,
    user: { userId: user.id, email: user.email },
    expiresAt: new Date(Date.now() + TOKEN_TTL_HOURS * 36e5).toISOString()
  };
}
async function loginAsDemoUser(db, email, secret) {
  const normalized = email.trim().toLowerCase();
  const userRows = await db.select({ id: users.id, email: users.email, status: users.status }).from(users).where(eq2(users.email, normalized)).limit(1);
  const user = userRows[0];
  if (user === void 0 || user.status === "disabled") {
    throw new ApiProblem(404, "DEMO_LOGIN_UNAVAILABLE", "Demo workspace is not available.");
  }
  if (user.status === "invited") {
    await db.update(users).set({ status: "active" }).where(eq2(users.id, user.id));
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: user.id,
    orgId: null,
    action: "auth.demo_login",
    entityType: "user",
    entityId: user.id,
    metadata: {}
  });
  const token = await signSessionToken(secret, { userId: user.id, email: user.email });
  return {
    token,
    user: { userId: user.id, email: user.email },
    expiresAt: new Date(Date.now() + TOKEN_TTL_HOURS * 36e5).toISOString()
  };
}
async function signSessionToken(secret, user) {
  return new SignJWT({ email: user.email }).setProtectedHeader({ alg: "HS256" }).setSubject(user.userId).setIssuer(TOKEN_ISSUER).setIssuedAt().setExpirationTime(`${TOKEN_TTL_HOURS}h`).sign(new TextEncoder().encode(secret));
}
function createJwtVerifier(secret) {
  return {
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
          issuer: TOKEN_ISSUER
        });
        if (typeof payload["sub"] !== "string" || typeof payload["email"] !== "string") {
          return null;
        }
        return { userId: payload["sub"], email: payload["email"] };
      } catch {
        return null;
      }
    }
  };
}

// src/routes/auth.ts
var loginBodySchema = z7.object({
  email: z7.string().trim().toLowerCase().min(3).max(320),
  code: z7.string().trim().min(1).max(64)
});
var inviteBodySchema = z7.object({
  email: z7.string().trim().toLowerCase().min(3).max(320)
});
var authRoutes = async (app2, options) => {
  const throttle = createLoginThrottle();
  app2.post("/auth/login", async (request, reply) => {
    const db = requireDb(options.db);
    const secret = options.sessionSecret;
    if (!secret) {
      throw new ApiProblem(
        503,
        "AUTH_NOT_CONFIGURED",
        "Session signing is not configured for this API process."
      );
    }
    const body = parseInput(loginBodySchema, request.body);
    const result = await loginWithCode(db, body.email, body.code, secret, throttle);
    return reply.code(200).send(result);
  });
  app2.get("/auth/demo", async () => {
    throw new ApiProblem(
      405,
      "METHOD_NOT_ALLOWED",
      "Demo login requires POST /api/auth/demo. Use the demo button at https://shambashield.vercel.app/sign-in."
    );
  });
  app2.post("/auth/demo", async (_request, reply) => {
    const db = requireDb(options.db);
    const secret = options.sessionSecret;
    if (!secret) {
      throw new ApiProblem(
        503,
        "AUTH_NOT_CONFIGURED",
        "Session signing is not configured for this API process."
      );
    }
    if (!options.demoLoginEmail) {
      throw new ApiProblem(404, "DEMO_LOGIN_DISABLED", "Demo login is not enabled.");
    }
    const result = await loginAsDemoUser(db, options.demoLoginEmail, secret);
    return reply.code(200).send(result);
  });
  app2.get("/auth/me", { preHandler: app2.authenticate }, async (request) => {
    const user = requireUser(request);
    return { user };
  });
  app2.post("/ops/invites", { preHandler: app2.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    requireOpsAccess(user.email, options.opsAdminEmails);
    const body = parseInput(inviteBodySchema, request.body);
    const invite = await issueInviteCode(db, body.email, user.userId);
    return reply.code(201).send(invite);
  });
};

// src/routes/batches.ts
import { z as z8 } from "zod";

// src/services/batches.ts
import { rpc as rpc3 } from "@stellar/stellar-sdk";
import { and as and3, asc, count, desc, eq as eq3, inArray } from "drizzle-orm";

// src/lib/pii.ts
import {
  createCipheriv,
  createDecipheriv,
  createHash as createHash2,
  createHmac,
  randomBytes as randomBytes2
} from "node:crypto";
var IV_BYTES = 12;
var PREFIX = "v1";
function readKey(envName, devSeed) {
  const raw = process.env[envName]?.trim();
  if (raw) {
    if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
      throw new Error(`${envName} must be 64 hexadecimal characters.`);
    }
    return Buffer.from(raw, "hex");
  }
  if (process.env["NODE_ENV"] === "production") {
    throw new Error(`${envName} is required in production.`);
  }
  return createHash2("sha256").update(devSeed).digest();
}
function encryptionKey() {
  return readKey("PII_ENCRYPTION_KEY", "shambashield-local-fake-pii-encryption");
}
function phoneHashKey() {
  return readKey("PHONE_HASH_KEY", "shambashield-local-fake-phone-hash");
}
function encryptPii(plaintext) {
  const iv = randomBytes2(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    PREFIX,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url")
  ].join(".");
}
function decryptPii(ciphertext) {
  const parts = ciphertext.split(".");
  if (parts.length !== 4 || parts[0] !== PREFIX) {
    throw new Error("Unsupported PII ciphertext format.");
  }
  const iv = Buffer.from(parts[1] ?? "", "base64url");
  const tag = Buffer.from(parts[2] ?? "", "base64url");
  const encrypted = Buffer.from(parts[3] ?? "", "base64url");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
function hashPhone(phone) {
  return createHmac("sha256", phoneHashKey()).update(phone.trim()).digest("hex");
}
function maskPhone(phone) {
  if (phone.length <= 5) {
    return "****";
  }
  return `${phone.slice(0, 3)}****${phone.slice(-2)}`;
}

// src/services/tx-builder.ts
import {
  Transaction,
  TransactionBuilder as TransactionBuilder2
} from "@stellar/stellar-sdk";
var DEFAULT_POLL_INTERVAL_MS = 2e3;
var DEFAULT_CONFIRM_TIMEOUT_MS = 6e4;
function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
async function prepareUnsignedXdr(request, config, server) {
  if (!config.coverPoolContractId) {
    throw new ApiProblem(
      503,
      "CHAIN_NOT_CONFIGURED",
      "The CoverPool contract is not deployed on this network yet."
    );
  }
  try {
    switch (request.action) {
      case "create_batch":
        return {
          functionName: "create_batch",
          unsignedXdr: await buildCreateBatchTx(request.input, config, server),
          network: config.network
        };
      case "challenge_observation":
        return {
          functionName: "challenge_observation",
          unsignedXdr: await buildChallengeTx(request.input, config, server),
          network: config.network
        };
      case "resolve_batch":
        return {
          functionName: "resolve_batch",
          unsignedXdr: await buildResolveTx(request.input, config, server),
          network: config.network
        };
      case "claim":
        return {
          functionName: "claim",
          unsignedXdr: await buildClaimTx(request.input, config, server),
          network: config.network
        };
    }
  } catch (error) {
    throw mapBuildError(error);
  }
}
async function submitSignedXdr(signedXdr, deps) {
  const pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const confirmTimeoutMs = deps.confirmTimeoutMs ?? DEFAULT_CONFIRM_TIMEOUT_MS;
  let transaction;
  try {
    const parsed = TransactionBuilder2.fromXDR(signedXdr, deps.networkPassphrase);
    if (!(parsed instanceof Transaction)) {
      throw new Error("fee-bump envelopes are not supported.");
    }
    transaction = parsed;
  } catch (error) {
    throw new ApiProblem(400, "INVALID_XDR", "The signed transaction envelope is invalid.", {
      cause: error instanceof Error ? error.message : String(error)
    });
  }
  if (transaction.signatures.length === 0) {
    throw new ApiProblem(
      400,
      "UNSIGNED_TRANSACTION",
      "The envelope carries no signature. Sign it in the wallet first."
    );
  }
  let send;
  try {
    send = await deps.server.sendTransaction(transaction);
  } catch (error) {
    throw new ApiProblem(
      502,
      "SUBMIT_FAILED",
      `Transaction submission failed: ${detailOf(error)}`
    );
  }
  if (send.status !== "PENDING" && send.status !== "DUPLICATE") {
    throw new ApiProblem(
      502,
      "SUBMIT_FAILED",
      `Transaction submission failed with status ${send.status}.`
    );
  }
  const started = Date.now();
  for (; ; ) {
    let receipt;
    try {
      receipt = await deps.server.getTransaction(send.hash);
    } catch (error) {
      throw new ApiProblem(
        502,
        "CONFIRM_FAILED",
        `Transaction confirmation lookup failed: ${detailOf(error)}`
      );
    }
    if (receipt.status === "SUCCESS") {
      return { hash: send.hash, ledger: receipt.ledger };
    }
    if (receipt.status === "FAILED") {
      throw new ApiProblem(409, "TRANSACTION_FAILED", "The transaction failed on chain.");
    }
    if (Date.now() - started > confirmTimeoutMs) {
      throw new ApiProblem(
        504,
        "CONFIRM_TIMEOUT",
        "The transaction did not confirm in time. Check the hash before retrying."
      );
    }
    await sleep(pollIntervalMs);
  }
}
function mapBuildError(error) {
  if (error instanceof ApiProblem) {
    return error;
  }
  if (error instanceof TxBuildError) {
    switch (error.code) {
      case "NOT_CONFIGURED":
        return new ApiProblem(503, "CHAIN_NOT_CONFIGURED", error.message);
      case "INVALID_INPUT":
        return new ApiProblem(400, "INVALID_TX_INPUT", error.message);
      case "SIMULATION_FAILED":
        return new ApiProblem(409, "SIMULATION_FAILED", error.message);
      case "RPC_ERROR":
        return new ApiProblem(502, "CHAIN_RPC_ERROR", error.message);
    }
  }
  if (error instanceof RangeError) {
    return new ApiProblem(400, "INVALID_TX_INPUT", error.message);
  }
  return new ApiProblem(
    500,
    "INTERNAL_ERROR",
    "Transaction preparation failed unexpectedly."
  );
}
function detailOf(error) {
  return error instanceof Error ? error.message : String(error);
}

// src/services/batch-builder.ts
async function verifyPayoutProof(input) {
  const leafHash = input.leafHash;
  const root = input.root;
  if (!isHex32(leafHash) || !isHex32(root)) {
    return false;
  }
  const proof = [];
  for (const hash of input.proof) {
    if (!isHex32(hash)) {
      return false;
    }
    proof.push(hash);
  }
  try {
    const expectedLeaf = await hashLeaf({
      batchUuid: uuidToLeafBytes(input.batchId),
      walletBytes: accountAddressToBytes(input.wallet),
      payoutAmountStroops: input.payoutAmountStroops
    });
    if (expectedLeaf !== leafHash) {
      return false;
    }
    return await verifyMerkleProof({ leaf: expectedLeaf, proof, root });
  } catch {
    return false;
  }
}
async function buildPayoutTree(batchId, entries) {
  if (entries.length === 0) {
    throw new RangeError("Payout list needs at least one entry.");
  }
  if (entries.length > MAX_BATCH_SIZE) {
    throw new RangeError(`Payout list cannot exceed ${MAX_BATCH_SIZE} entries.`);
  }
  const farmerIds = /* @__PURE__ */ new Set();
  const wallets = /* @__PURE__ */ new Set();
  for (const entry of entries) {
    if (farmerIds.has(entry.farmerId)) {
      throw new RangeError("Payout list has a duplicate farmer.");
    }
    if (wallets.has(entry.wallet)) {
      throw new RangeError("Payout list has a duplicate payout wallet.");
    }
    if (entry.payoutAmountStroops <= 0n) {
      throw new RangeError("Payout amount must be greater than zero.");
    }
    farmerIds.add(entry.farmerId);
    wallets.add(entry.wallet);
  }
  const batchUuid = uuidToLeafBytes(batchId);
  const inputs = entries.map((entry) => ({
    batchUuid,
    walletBytes: accountAddressToBytes(entry.wallet),
    payoutAmountStroops: entry.payoutAmountStroops
  }));
  const tree = await buildMerkleTree(inputs);
  const leaves = /* @__PURE__ */ new Map();
  const proofs = /* @__PURE__ */ new Map();
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    const leaf = tree.leaves[i];
    const proof = tree.proofs[i];
    if (entry === void 0 || leaf === void 0 || proof === void 0) {
      throw new Error("Merkle tree is missing a payout entry.");
    }
    leaves.set(entry.farmerId, leaf);
    proofs.set(entry.farmerId, proof);
  }
  return { root: tree.root, leaves, proofs };
}

// src/services/batches.ts
function serializeBatch(row, enrollmentCount) {
  const parsed = coverBatchSchema.parse({
    id: row.id,
    orgId: row.orgId,
    onchainBatchId: row.onchainBatchId === null ? null : row.onchainBatchId.toString(),
    seasonName: row.seasonName,
    gridCellId: row.gridCellId,
    timezone: row.timezone,
    seasonStart: row.seasonStartTs.toISOString(),
    seasonEnd: row.seasonEndTs.toISOString(),
    evaluationAt: row.evaluationTs.toISOString(),
    thresholdMmX100: row.thresholdMmX100,
    payoutAmountStroops: row.payoutAmountStroops.toString(),
    premiumStroops: row.premiumStroops.toString(),
    totalLiabilityStroops: row.totalLiabilityStroops.toString(),
    merkleRoot: row.merkleRoot,
    status: row.status,
    txHash: row.txHash,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
  return { ...parsed, enrollmentCount };
}
async function enrollmentCountFor(db, batchId) {
  const rows = await db.select({ total: count() }).from(enrollments).where(eq3(enrollments.batchId, batchId));
  return Number(rows[0]?.total ?? 0);
}
async function listBatches(db, orgId, network) {
  const rows = await db.select().from(coverBatches).where(eq3(coverBatches.orgId, orgId)).orderBy(desc(coverBatches.createdAt));
  if (rows.length === 0) {
    return { batches: [], network };
  }
  const counts = await db.select({ batchId: enrollments.batchId, total: count() }).from(enrollments).where(inArray(enrollments.batchId, rows.map((row) => row.id))).groupBy(enrollments.batchId);
  const countMap = new Map(counts.map((item) => [item.batchId, Number(item.total)]));
  return {
    batches: rows.map((row) => serializeBatch(row, countMap.get(row.id) ?? 0)),
    network
  };
}
async function getBatch(db, batchId, network, actorUserId) {
  const rows = await db.select().from(coverBatches).where(eq3(coverBatches.id, batchId)).limit(1);
  const row = rows[0];
  if (row === void 0) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  await requireOrgMember(db, actorUserId, row.orgId);
  const [proposalRows, resolutionRows] = await Promise.all([
    db.select().from(oracleProposals).where(eq3(oracleProposals.batchId, batchId)).limit(1),
    db.select().from(batchResolutions).where(eq3(batchResolutions.batchId, batchId)).limit(1)
  ]);
  const proposal = proposalRows[0];
  const resolution = resolutionRows[0];
  return {
    batch: serializeBatch(row, await enrollmentCountFor(db, batchId)),
    network,
    proposal: proposal ? {
      rainfallMmX100: proposal.rainfallMmX100,
      dataHash: proposal.dataHash,
      observedAt: proposal.observedAt.toISOString(),
      status: proposal.status,
      txHash: proposal.txHash,
      proposedAt: proposal.proposedAt?.toISOString() ?? null,
      challengeDeadline: proposal.challengeDeadline?.toISOString() ?? null
    } : null,
    resolution: resolution ? {
      outcome: resolution.outcome,
      method: resolution.method,
      evidenceHash: resolution.evidenceHash,
      txHash: resolution.txHash,
      resolvedAt: resolution.createdAt.toISOString()
    } : null
  };
}
async function createDraftBatch(db, input, network, actorUserId) {
  const start = new Date(input.seasonStart);
  const end = new Date(input.seasonEnd);
  const evaluation = new Date(input.evaluationAt);
  if (start.getTime() <= Date.now()) {
    throw new ApiProblem(
      400,
      "BATCH_START_PASSED",
      "Season start must be in the future before a batch can start."
    );
  }
  if (!(start < end && end < evaluation)) {
    throw new ApiProblem(
      400,
      "BATCH_DATES_INVALID",
      "Evaluation date must be after the season end date, and season end must be after season start."
    );
  }
  const payoutStroops = BigInt(input.payoutAmountStroops);
  const premiumStroops = BigInt(input.premiumStroops);
  const batchId = newId();
  return db.transaction(async (tx) => {
    const orgRows = await tx.select({ id: organizations.id, status: organizations.status }).from(organizations).where(eq3(organizations.id, input.orgId)).limit(1);
    const org = orgRows[0];
    if (org === void 0) {
      throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
    }
    if (org.status !== "active") {
      throw new ApiProblem(409, "ORG_NOT_ACTIVE", "Organization is not active.");
    }
    const eligibleRows = await tx.select({
      farmerId: farmers.id,
      externalRef: farmers.externalRef,
      wallet: farmerPayoutAccounts.stellarAddress
    }).from(farmers).innerJoin(
      farmerPayoutAccounts,
      and3(
        eq3(farmerPayoutAccounts.farmerId, farmers.id),
        eq3(farmerPayoutAccounts.status, "active")
      )
    ).where(
      and3(
        eq3(farmers.orgId, input.orgId),
        eq3(farmers.gridCellId, input.gridCellId),
        eq3(farmers.status, "active")
      )
    ).orderBy(asc(farmers.externalRef), asc(farmers.id));
    const consentRows = eligibleRows.length === 0 ? [] : await tx.select({ farmerId: consents.farmerId }).from(consents).where(
      inArray(
        consents.farmerId,
        eligibleRows.map((row) => row.farmerId)
      )
    );
    const consentIds = new Set(consentRows.map((row) => row.farmerId));
    const eligible = eligibleRows.filter((row) => consentIds.has(row.farmerId));
    if (eligible.length === 0) {
      throw new ApiProblem(
        400,
        "NO_ELIGIBLE_FARMERS",
        "No active farmers with consent and an active payout wallet are in this grid cell."
      );
    }
    const entries = eligible.map((row) => ({
      farmerId: row.farmerId,
      wallet: row.wallet,
      payoutAmountStroops: payoutStroops
    }));
    let tree;
    try {
      tree = await buildPayoutTree(batchId, entries);
    } catch (error) {
      throw new ApiProblem(
        400,
        "PAYOUT_TREE_INVALID",
        error instanceof Error ? error.message : "Payout list is invalid."
      );
    }
    const liability = computeBatchLiability(payoutStroops, entries.length);
    const insertedRows = await tx.insert(coverBatches).values({
      id: batchId,
      orgId: input.orgId,
      onchainBatchId: null,
      seasonName: input.seasonName,
      gridCellId: input.gridCellId,
      timezone: input.timezone,
      seasonStartTs: start,
      seasonEndTs: end,
      evaluationTs: evaluation,
      thresholdMmX100: input.thresholdMmX100,
      payoutAmountStroops: payoutStroops,
      premiumStroops,
      totalLiabilityStroops: liability,
      merkleRoot: tree.root,
      status: "draft",
      txHash: null
    }).returning();
    const inserted = insertedRows[0];
    if (inserted === void 0) {
      throw new Error("Batch insert did not return a row.");
    }
    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      if (entry === void 0) {
        continue;
      }
      const leafHash = tree.leaves.get(entry.farmerId);
      const proof = tree.proofs.get(entry.farmerId);
      if (leafHash === void 0 || proof === void 0) {
        throw new Error("Payout tree is missing a leaf proof.");
      }
      await tx.insert(enrollments).values({
        id: newId(),
        batchId,
        farmerId: entry.farmerId,
        payoutAddress: entry.wallet,
        leafHash,
        leafIndex: i,
        merkleProof: proof,
        status: "enrolled"
      });
    }
    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: actorUserId,
      orgId: input.orgId,
      action: "batch.created",
      entityType: "cover_batch",
      entityId: batchId,
      metadata: {
        enrollmentCount: entries.length,
        gridCellId: input.gridCellId,
        totalLiabilityStroops: liability.toString(),
        merkleRoot: tree.root,
        network,
        chainStatus: "local_draft_only"
      }
    });
    return {
      batch: serializeBatch(inserted, entries.length),
      network
    };
  });
}
async function getBatchPayouts(db, batchId, network, actorUserId) {
  const batchRows = await db.select().from(coverBatches).where(eq3(coverBatches.id, batchId)).limit(1);
  const batch = batchRows[0];
  if (batch === void 0) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  await requireOrgMember(db, actorUserId, batch.orgId);
  const rows = await db.select({
    enrollmentId: enrollments.id,
    farmerId: farmers.id,
    externalRef: farmers.externalRef,
    fullNameEnc: farmers.fullNameEnc,
    wallet: enrollments.payoutAddress,
    leafHash: enrollments.leafHash,
    leafIndex: enrollments.leafIndex,
    proof: enrollments.merkleProof,
    claimStatus: claims.status
  }).from(enrollments).innerJoin(farmers, eq3(enrollments.farmerId, farmers.id)).leftJoin(claims, eq3(claims.enrollmentId, enrollments.id)).where(eq3(enrollments.batchId, batchId)).orderBy(asc(enrollments.leafIndex));
  const payouts = [];
  for (const row of rows) {
    const proofValid = batch.merkleRoot !== null && await verifyPayoutProof({
      batchId: batch.id,
      wallet: row.wallet,
      payoutAmountStroops: batch.payoutAmountStroops,
      leafHash: row.leafHash,
      proof: row.proof,
      root: batch.merkleRoot
    });
    payouts.push({
      enrollmentId: row.enrollmentId,
      farmerId: row.farmerId,
      externalRef: row.externalRef,
      displayName: decryptPii(row.fullNameEnc),
      wallet: row.wallet,
      amountStroops: batch.payoutAmountStroops.toString(),
      leafIndex: row.leafIndex,
      leafHash: row.leafHash,
      proof: row.proof,
      proofValid,
      payoutStatus: claimToPayoutStatus(row.claimStatus)
    });
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "payouts.viewed",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { payoutCount: payouts.length }
  });
  const statuses = payouts.map((payout) => payout.payoutStatus);
  const payoutStatus = statuses.length > 0 && statuses.every((status) => status === "confirmed") ? "confirmed" : statuses.includes("submitted") ? "submitted" : statuses.includes("failed") ? "failed" : "unconfirmed";
  return {
    batchId: batch.id,
    batchStatus: batch.status,
    onchainBatchId: batch.onchainBatchId === null ? null : batch.onchainBatchId.toString(),
    merkleRoot: batch.merkleRoot,
    payoutStatus,
    note: batch.onchainBatchId === null ? "Local preview only. This batch is not active on Testnet. No payout is confirmed." : "Registered on Testnet. Claim states update as the keeper submits and chain events confirm.",
    network,
    payouts
  };
}
function claimToPayoutStatus(claimStatus2) {
  if (claimStatus2 === "confirmed" || claimStatus2 === "submitted" || claimStatus2 === "failed") {
    return claimStatus2;
  }
  return "unconfirmed";
}
async function loadSubmittableBatch(db, batchId, actorUserId) {
  const rows = await db.select().from(coverBatches).where(eq3(coverBatches.id, batchId)).limit(1);
  const batch = rows[0];
  if (batch === void 0) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  await requireOrgRole(db, actorUserId, batch.orgId, "org_admin");
  if (batch.status !== "draft" || batch.onchainBatchId !== null) {
    throw new ApiProblem(
      409,
      "BATCH_ALREADY_SUBMITTED",
      "Only a draft batch without an on-chain ID can be submitted.",
      { status: batch.status, txHash: batch.txHash }
    );
  }
  if (batch.merkleRoot === null) {
    throw new ApiProblem(409, "BATCH_NOT_READY", "The batch has no Merkle root yet.");
  }
  return { ...batch, merkleRoot: batch.merkleRoot };
}
async function prepareBatch(db, batchId, sourcePublicKey, actorUserId, stellar2, txServer) {
  const batch = await loadSubmittableBatch(db, batchId, actorUserId);
  const orgRows = await db.select({ settlementAddress: organizations.settlementAddress }).from(organizations).where(eq3(organizations.id, batch.orgId)).limit(1);
  const challenger = orgRows[0]?.settlementAddress;
  if (!challenger) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  const [orgRef, gridRef] = await Promise.all([
    orgRefFor(batch.orgId),
    gridRefFor(batch.gridCellId)
  ]);
  const prepared = await prepareUnsignedXdr(
    {
      action: "create_batch",
      input: {
        orgRef,
        gridRef,
        challenger,
        batchUuid: uuidToLeafHex(batch.id),
        seasonStartTs: BigInt(toUnixSeconds(batch.seasonStartTs)),
        seasonEndTs: BigInt(toUnixSeconds(batch.seasonEndTs)),
        evaluationTs: BigInt(toUnixSeconds(batch.evaluationTs)),
        thresholdMmX100: batch.thresholdMmX100,
        payoutAmountStroops: batch.payoutAmountStroops,
        enrollmentCount: await enrollmentCountFor(db, batch.id),
        merkleRoot: batch.merkleRoot,
        premiumStroops: batch.premiumStroops,
        sourcePublicKey
      }
    },
    stellar2,
    txServer
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.prepare",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { sourcePublicKey, network: stellar2.network }
  });
  return { batchId: batch.id, ...prepared, network: stellar2.network };
}
async function confirmBatch(db, batchId, signedXdr, actorUserId, stellar2, submitServer) {
  const batch = await loadSubmittableBatch(db, batchId, actorUserId);
  const server = submitServer ?? new rpc3.Server(stellar2.rpcUrl);
  const submitted = await submitSignedXdr(signedXdr, {
    server,
    networkPassphrase: stellar2.networkPassphrase
  });
  const updated = await db.update(coverBatches).set({ status: "pending_chain", txHash: submitted.hash, updatedAt: /* @__PURE__ */ new Date() }).where(and3(eq3(coverBatches.id, batch.id), eq3(coverBatches.status, "draft"))).returning({ txHash: coverBatches.txHash });
  if (updated.length === 0) {
    throw new ApiProblem(
      409,
      "BATCH_ALREADY_SUBMITTED",
      "Another confirm won first. The extra envelope hash is kept for reconciliation.",
      { txHash: submitted.hash }
    );
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.submitted",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { txHash: submitted.hash, ledger: submitted.ledger, network: stellar2.network }
  });
  return { batchId: batch.id, txHash: submitted.hash, ledger: submitted.ledger, status: "pending_chain" };
}

// src/routes/batches.ts
var batchRoutes = async (app2, options) => {
  app2.get("/batches", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { orgId } = parseInput(z8.object({ orgId: uuidSchema }), request.query);
    await requireOrgMember(db, user.userId, orgId);
    return listBatches(db, orgId, options.network);
  });
  app2.post("/batches", { preHandler: app2.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const input = parseInput(batchInputSchema, request.body);
    await requireOrgRole(db, user.userId, input.orgId, "org_admin");
    const result = await createDraftBatch(db, input, options.network, user.userId);
    return reply.code(201).send(result);
  });
  app2.get("/batches/:id", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z8.object({ id: uuidSchema }), request.params);
    return getBatch(db, id, options.network, user.userId);
  });
  app2.post("/batches/:id/prepare", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const stellar2 = requireStellar(options.stellar);
    const user = requireUser(request);
    const { id } = parseInput(z8.object({ id: uuidSchema }), request.params);
    const body = parseInput(
      z8.object({ sourcePublicKey: stellarAccountAddressSchema }),
      request.body
    );
    return prepareBatch(db, id, body.sourcePublicKey, user.userId, stellar2, options.chainServers?.txServer);
  });
  app2.post("/batches/:id/confirm", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const stellar2 = requireStellar(options.stellar);
    const user = requireUser(request);
    const { id } = parseInput(z8.object({ id: uuidSchema }), request.params);
    const body = parseInput(z8.object({ signedXdr: z8.string().min(1) }), request.body);
    return confirmBatch(db, id, body.signedXdr, user.userId, stellar2, options.chainServers?.submitServer);
  });
};

// src/routes/challenges.ts
import { z as z9 } from "zod";

// src/services/disputes.ts
import { rpc as rpc4 } from "@stellar/stellar-sdk";
import { eq as eq4 } from "drizzle-orm";
async function loadOnchainBatch(db, batchId) {
  const rows = await db.select().from(coverBatches).where(eq4(coverBatches.id, batchId)).limit(1);
  const batch = rows[0];
  if (batch === void 0) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  if (batch.onchainBatchId === null) {
    throw new ApiProblem(
      409,
      "BATCH_NOT_ON_CHAIN",
      "The batch has no on-chain ID yet. Submit it first."
    );
  }
  return { ...batch, onchainBatchId: batch.onchainBatchId };
}
async function loadChallenger(db, orgId) {
  const rows = await db.select({ settlementAddress: organizations.settlementAddress }).from(organizations).where(eq4(organizations.id, orgId)).limit(1);
  const challenger = rows[0]?.settlementAddress;
  if (!challenger) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  return challenger;
}
async function submitDisputeTx(signedXdr, stellar2, submitServer) {
  const server = submitServer ?? new rpc4.Server(stellar2.rpcUrl);
  return submitSignedXdr(signedXdr, {
    server,
    networkPassphrase: stellar2.networkPassphrase
  });
}
async function prepareChallenge(db, batchId, sourcePublicKey, reasonHash, actorUserId, stellar2, txServer) {
  const batch = await loadOnchainBatch(db, batchId);
  await requireOrgRole(db, actorUserId, batch.orgId, "org_admin");
  const proposalRows = await db.select({ challengeDeadline: oracleProposals.challengeDeadline }).from(oracleProposals).where(eq4(oracleProposals.batchId, batch.id)).limit(1);
  const proposal = proposalRows[0];
  if (proposal === void 0) {
    throw new ApiProblem(409, "NO_PROPOSAL", "The batch has no oracle proposal to challenge.");
  }
  if (proposal.challengeDeadline !== null && proposal.challengeDeadline.getTime() <= Date.now()) {
    throw new ApiProblem(
      409,
      "CHALLENGE_WINDOW_CLOSED",
      "The challenge window for this proposal has closed."
    );
  }
  const prepared = await prepareUnsignedXdr(
    {
      action: "challenge_observation",
      input: {
        batchId: batch.onchainBatchId,
        challenger: await loadChallenger(db, batch.orgId),
        reasonHash,
        sourcePublicKey
      }
    },
    stellar2,
    txServer
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.challenge_prepare",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { reasonHash, network: stellar2.network }
  });
  return { batchId: batch.id, ...prepared, network: stellar2.network };
}
async function confirmChallenge(db, batchId, signedXdr, actorUserId, stellar2, submitServer) {
  const batch = await loadOnchainBatch(db, batchId);
  await requireOrgRole(db, actorUserId, batch.orgId, "org_admin");
  const submitted = await submitDisputeTx(signedXdr, stellar2, submitServer);
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.challenge_submitted",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { txHash: submitted.hash, ledger: submitted.ledger, network: stellar2.network }
  });
  return { batchId: batch.id, txHash: submitted.hash, ledger: submitted.ledger };
}
async function prepareResolve(db, batchId, sourcePublicKey, triggered, evidenceHash, actorUserId, actorEmail, stellar2, opsAdminEmails2, txServer) {
  requireOpsAccess(actorEmail, opsAdminEmails2);
  const batch = await loadOnchainBatch(db, batchId);
  if (batch.status === "triggered" || batch.status === "expired") {
    throw new ApiProblem(409, "BATCH_ALREADY_RESOLVED", "The batch already resolved.");
  }
  const prepared = await prepareUnsignedXdr(
    {
      action: "resolve_batch",
      input: { batchId: batch.onchainBatchId, triggered, evidenceHash, sourcePublicKey }
    },
    stellar2,
    txServer
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.resolve_prepare",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { triggered, evidenceHash, network: stellar2.network }
  });
  return { batchId: batch.id, ...prepared, network: stellar2.network };
}
async function confirmResolve(db, batchId, signedXdr, actorUserId, actorEmail, stellar2, opsAdminEmails2, submitServer) {
  requireOpsAccess(actorEmail, opsAdminEmails2);
  const batch = await loadOnchainBatch(db, batchId);
  const submitted = await submitDisputeTx(signedXdr, stellar2, submitServer);
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: batch.orgId,
    action: "batch.resolve_submitted",
    entityType: "cover_batch",
    entityId: batch.id,
    metadata: { txHash: submitted.hash, ledger: submitted.ledger, network: stellar2.network }
  });
  return { batchId: batch.id, txHash: submitted.hash, ledger: submitted.ledger };
}

// src/routes/challenges.ts
var prepareBodySchema = z9.object({
  sourcePublicKey: stellarAccountAddressSchema,
  reasonHash: hex32Schema
});
var confirmBodySchema = z9.object({ signedXdr: z9.string().min(1) });
var challengeRoutes = async (app2, options) => {
  app2.post(
    "/batches/:id/challenge/prepare",
    { preHandler: app2.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar2 = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z9.object({ id: uuidSchema }), request.params);
      const body = parseInput(prepareBodySchema, request.body);
      return prepareChallenge(
        db,
        id,
        body.sourcePublicKey,
        body.reasonHash,
        user.userId,
        stellar2,
        options.chainServers?.txServer
      );
    }
  );
  app2.post(
    "/batches/:id/challenge/confirm",
    { preHandler: app2.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar2 = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z9.object({ id: uuidSchema }), request.params);
      const body = parseInput(confirmBodySchema, request.body);
      return confirmChallenge(
        db,
        id,
        body.signedXdr,
        user.userId,
        stellar2,
        options.chainServers?.submitServer
      );
    }
  );
};

// src/routes/farmers.ts
import { z as z10 } from "zod";

// src/lib/csv.ts
var CsvImportError = class extends Error {
  errors;
  constructor(errors) {
    const first = errors[0];
    super(
      errors.length === 1 && first ? `CSV row ${first.row}: ${first.message}` : `CSV has ${errors.length} invalid rows. First error: row ${first?.row ?? "?"}: ${first?.message ?? "invalid row"}`
    );
    this.name = "CsvImportError";
    this.errors = errors;
  }
};
var REQUIRED_COLUMNS = [
  "external_ref",
  "full_name",
  "phone",
  "lat",
  "lon",
  "payout_address",
  "payout_provider",
  "consent_version",
  "consent_language",
  "consent_method",
  "consent_captured_at"
];
function parseCsvRows(input) {
  const text15 = input.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let quoteRow = 1;
  for (let i = 0; i < text15.length; i += 1) {
    const char = text15[i];
    if (char === void 0) {
      break;
    }
    if (inQuotes) {
      if (char === '"') {
        if (text15[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      if (field.length > 0) {
        throw new CsvImportError([
          { row: quoteRow, message: "Unexpected quote inside an unquoted field." }
        ]);
      }
      inQuotes = true;
      quoteRow = rows.length + 1;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text15[i + 1] === "\n") {
        i += 1;
      }
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }
  if (inQuotes) {
    throw new CsvImportError([
      { row: quoteRow, message: "Quoted field is not closed." }
    ]);
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim().length > 0));
}
function isValidAccountAddress(address) {
  try {
    accountAddressToBytes(address);
    return true;
  } catch {
    return false;
  }
}
function parseCoordinate(raw, label) {
  if (raw.trim() === "") {
    throw new Error(`${label} is required.`);
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`${label} must be a number.`);
  }
  return parsed;
}
function parseFarmerCsv(csv) {
  if (csv.trim().length === 0) {
    throw new CsvImportError([{ row: 1, message: "CSV is empty." }]);
  }
  const rows = parseCsvRows(csv);
  const headerRow = rows[0];
  if (headerRow === void 0) {
    throw new CsvImportError([{ row: 1, message: "CSV header is missing." }]);
  }
  const header = headerRow.map((cell) => cell.trim().toLowerCase());
  const uniqueHeader = new Set(header);
  if (uniqueHeader.size !== header.length) {
    throw new CsvImportError([{ row: 1, message: "CSV header has duplicate columns." }]);
  }
  const missingColumns = REQUIRED_COLUMNS.filter((column) => !uniqueHeader.has(column));
  const unknownColumns = header.filter(
    (column) => !REQUIRED_COLUMNS.includes(column)
  );
  if (missingColumns.length > 0) {
    throw new CsvImportError([
      { row: 1, message: `Missing columns: ${missingColumns.join(", ")}.` }
    ]);
  }
  if (unknownColumns.length > 0) {
    throw new CsvImportError([
      { row: 1, message: `Unexpected columns: ${unknownColumns.join(", ")}.` }
    ]);
  }
  const columnIndex = new Map(header.map((name, index13) => [name, index13]));
  const dataRows = rows.slice(1);
  if (dataRows.length === 0) {
    throw new CsvImportError([{ row: 2, message: "CSV has no farmer rows." }]);
  }
  if (dataRows.length > MAX_BATCH_SIZE) {
    throw new CsvImportError([
      {
        row: MAX_BATCH_SIZE + 2,
        message: `CSV cannot contain more than ${MAX_BATCH_SIZE} farmers.`
      }
    ]);
  }
  const errors = [];
  const farmers2 = [];
  for (let i = 0; i < dataRows.length; i += 1) {
    const rowNumber = i + 2;
    const cells = dataRows[i];
    if (cells === void 0) {
      continue;
    }
    if (cells.length !== header.length) {
      errors.push({
        row: rowNumber,
        message: `Expected ${header.length} columns, found ${cells.length}.`
      });
      continue;
    }
    const cell = (column) => {
      const index13 = columnIndex.get(column);
      return index13 === void 0 ? "" : (cells[index13] ?? "").trim();
    };
    try {
      const candidate = {
        externalRef: cell("external_ref"),
        fullName: cell("full_name"),
        phone: cell("phone"),
        lat: parseCoordinate(cell("lat"), "lat"),
        lon: parseCoordinate(cell("lon"), "lon"),
        payoutAddress: cell("payout_address"),
        payoutProvider: cell("payout_provider"),
        consent: {
          version: cell("consent_version"),
          language: cell("consent_language"),
          method: cell("consent_method"),
          capturedAt: cell("consent_captured_at")
        }
      };
      const parsed = farmerInputSchema.safeParse(candidate);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const path = issue?.path.join(".") || "row";
        errors.push({
          row: rowNumber,
          message: `${path}: ${issue?.message ?? "invalid row"}`
        });
        continue;
      }
      if (!isValidAccountAddress(parsed.data.payoutAddress)) {
        errors.push({
          row: rowNumber,
          message: "payout_address: Must be a valid Stellar account address."
        });
        continue;
      }
      farmers2.push(parsed.data);
    } catch (error) {
      errors.push({
        row: rowNumber,
        message: error instanceof Error ? error.message : "invalid row"
      });
    }
  }
  if (errors.length > 0) {
    throw new CsvImportError(errors);
  }
  return farmers2;
}

// src/services/farmers.ts
import { and as and5, asc as asc2, eq as eq6 } from "drizzle-orm";

// src/lib/grid.ts
function gridCellForCoordinates(lat, lon) {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new RangeError("Latitude must be between -90 and 90.");
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new RangeError("Longitude must be between -180 and 180.");
  }
  const row = Math.min(3599, Math.max(0, Math.floor((lat + 90) * 20 + 1e-9)));
  const column = Math.min(7199, Math.max(0, Math.floor((lon + 180) * 20 + 1e-9)));
  return `chirps-0.05:${row}:${column}`;
}

// src/services/eligibility.ts
import { and as and4, eq as eq5 } from "drizzle-orm";
async function assertFarmerEligible(db, orgId, input) {
  const orgRows = await db.select({ id: organizations.id, status: organizations.status }).from(organizations).where(eq5(organizations.id, orgId)).limit(1);
  const org = orgRows[0];
  if (org === void 0) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  if (org.status !== "active") {
    throw new ApiProblem(409, "ORG_NOT_ACTIVE", "Organization is not active.");
  }
  const refRows = await db.select({ id: farmers.id }).from(farmers).where(and4(eq5(farmers.orgId, orgId), eq5(farmers.externalRef, input.externalRef))).limit(1);
  if (refRows.length > 0) {
    throw new ApiProblem(
      409,
      "DUPLICATE_FARMER",
      `external_ref ${input.externalRef} already exists in this organization.`
    );
  }
  const walletRows = await db.select({ id: farmerPayoutAccounts.id }).from(farmerPayoutAccounts).innerJoin(farmers, eq5(farmerPayoutAccounts.farmerId, farmers.id)).where(
    and4(
      eq5(farmers.orgId, orgId),
      eq5(farmerPayoutAccounts.stellarAddress, input.payoutAddress),
      eq5(farmerPayoutAccounts.status, "active")
    )
  ).limit(1);
  if (walletRows.length > 0) {
    throw new ApiProblem(
      409,
      "DUPLICATE_WALLET",
      "payout_address is already used in this organization."
    );
  }
  const phoneRows = await db.select({ id: farmers.id }).from(farmers).where(and4(eq5(farmers.orgId, orgId), eq5(farmers.phoneHash, hashPhone(input.phone)))).limit(1);
  return {
    eligible: true,
    warnings: phoneRows.length > 0 ? ["Phone number matches another farmer in this organization."] : []
  };
}

// src/services/farmers.ts
async function persistFarmer(tx, orgId, input, capturedBy) {
  const farmerId = newId();
  const lat = Number(input.lat.toFixed(6));
  const lon = Number(input.lon.toFixed(6));
  const gridCellId = gridCellForCoordinates(lat, lon);
  await tx.insert(farmers).values({
    id: farmerId,
    orgId,
    externalRef: input.externalRef,
    fullNameEnc: encryptPii(input.fullName),
    phoneEnc: encryptPii(input.phone),
    phoneHash: hashPhone(input.phone),
    lat: lat.toFixed(6),
    lon: lon.toFixed(6),
    gridCellId,
    status: "active"
  });
  await tx.insert(farmerPayoutAccounts).values({
    id: newId(),
    farmerId,
    stellarAddress: input.payoutAddress,
    provider: input.payoutProvider,
    status: "active",
    verifiedAt: null,
    replacedAt: null
  });
  await tx.insert(consents).values({
    id: newId(),
    farmerId,
    version: input.consent.version,
    language: input.consent.language,
    capturedBy,
    capturedAt: new Date(input.consent.capturedAt),
    method: input.consent.method
  });
  return { farmerId, gridCellId };
}
async function listFarmers(db, orgId, actorUserId) {
  const rows = await db.select({
    id: farmers.id,
    orgId: farmers.orgId,
    externalRef: farmers.externalRef,
    fullNameEnc: farmers.fullNameEnc,
    phoneEnc: farmers.phoneEnc,
    gridCellId: farmers.gridCellId,
    status: farmers.status,
    payoutAddress: farmerPayoutAccounts.stellarAddress,
    payoutProvider: farmerPayoutAccounts.provider
  }).from(farmers).innerJoin(
    farmerPayoutAccounts,
    and5(
      eq6(farmerPayoutAccounts.farmerId, farmers.id),
      eq6(farmerPayoutAccounts.status, "active")
    )
  ).where(eq6(farmers.orgId, orgId)).orderBy(asc2(farmers.externalRef));
  const listed = rows.map(
    (row) => farmerMaskedSchema.parse({
      id: row.id,
      orgId: row.orgId,
      externalRef: row.externalRef,
      displayName: decryptPii(row.fullNameEnc),
      maskedPhone: maskPhone(decryptPii(row.phoneEnc)),
      gridCellId: row.gridCellId,
      payoutAddress: row.payoutAddress,
      payoutProvider: row.payoutProvider,
      status: row.status
    })
  );
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId,
    action: "farmers.listed",
    entityType: "organization",
    entityId: orgId,
    metadata: { count: listed.length }
  });
  return listed;
}
function maskImportedFarmer(id, orgId, input, gridCellId) {
  return farmerMaskedSchema.parse({
    id,
    orgId,
    externalRef: input.externalRef,
    displayName: input.fullName,
    maskedPhone: maskPhone(input.phone),
    gridCellId,
    payoutAddress: input.payoutAddress,
    payoutProvider: input.payoutProvider,
    status: "active"
  });
}
async function importFarmers(db, orgId, csv, actorUserId) {
  const inputs = parseFarmerCsv(csv);
  return db.transaction(async (tx) => {
    const orgRows = await tx.select({ id: organizations.id, status: organizations.status }).from(organizations).where(eq6(organizations.id, orgId)).limit(1);
    const org = orgRows[0];
    if (org === void 0) {
      throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
    }
    if (org.status !== "active") {
      throw new ApiProblem(409, "ORG_NOT_ACTIVE", "Organization is not active.");
    }
    const existingFarmers = await tx.select({ externalRef: farmers.externalRef, phoneHash: farmers.phoneHash }).from(farmers).where(eq6(farmers.orgId, orgId));
    const existingRefs = new Set(existingFarmers.map((row) => row.externalRef));
    const existingPhones = new Set(existingFarmers.map((row) => row.phoneHash));
    const activeWallets = await tx.select({ address: farmerPayoutAccounts.stellarAddress }).from(farmerPayoutAccounts).innerJoin(farmers, eq6(farmerPayoutAccounts.farmerId, farmers.id)).where(and5(eq6(farmers.orgId, orgId), eq6(farmerPayoutAccounts.status, "active")));
    const existingWallets = new Set(activeWallets.map((row) => row.address));
    const seenRefs = /* @__PURE__ */ new Set();
    const seenWallets = /* @__PURE__ */ new Set();
    const seenPhones = /* @__PURE__ */ new Set();
    const warnings = [];
    const inserted = [];
    for (let i = 0; i < inputs.length; i += 1) {
      const input = inputs[i];
      if (input === void 0) {
        continue;
      }
      const rowNumber = i + 2;
      if (seenRefs.has(input.externalRef) || existingRefs.has(input.externalRef)) {
        throw new ApiProblem(
          409,
          "DUPLICATE_FARMER",
          `CSV row ${rowNumber}: external_ref ${input.externalRef} already exists in this organization.`
        );
      }
      if (seenWallets.has(input.payoutAddress) || existingWallets.has(input.payoutAddress)) {
        throw new ApiProblem(
          409,
          "DUPLICATE_WALLET",
          `CSV row ${rowNumber}: payout_address is already used in this organization.`
        );
      }
      const phoneHash = hashPhone(input.phone);
      if (seenPhones.has(phoneHash) || existingPhones.has(phoneHash)) {
        warnings.push(
          `CSV row ${rowNumber}: phone number matches another farmer in this organization.`
        );
      }
      seenRefs.add(input.externalRef);
      seenWallets.add(input.payoutAddress);
      seenPhones.add(phoneHash);
      const { farmerId, gridCellId } = await persistFarmer(tx, orgId, input, actorUserId);
      inserted.push(maskImportedFarmer(farmerId, orgId, input, gridCellId));
    }
    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: actorUserId,
      orgId,
      action: "farmers.imported",
      entityType: "organization",
      entityId: orgId,
      metadata: {
        importedCount: inserted.length,
        gridCells: [...new Set(inserted.map((farmer) => farmer.gridCellId))]
      }
    });
    return { importedCount: inserted.length, warnings, farmers: inserted };
  });
}
async function createFarmer(db, orgId, input, actorUserId) {
  return db.transaction(async (tx) => {
    const { warnings } = await assertFarmerEligible(tx, orgId, input);
    const { farmerId, gridCellId } = await persistFarmer(tx, orgId, input, actorUserId);
    await writeAuditRecord(tx, {
      actorType: "user",
      actorId: actorUserId,
      orgId,
      action: "farmers.created",
      entityType: "farmer",
      entityId: farmerId,
      metadata: { gridCellId }
    });
    return { farmer: maskImportedFarmer(farmerId, orgId, input, gridCellId), warnings };
  });
}

// src/routes/farmers.ts
var importBodySchema = z10.object({
  orgId: uuidSchema,
  csv: z10.string().min(1)
});
var farmerRoutes = async (app2, options) => {
  app2.get("/farmers", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { orgId } = parseInput(z10.object({ orgId: uuidSchema }), request.query);
    await requireOrgMember(db, user.userId, orgId);
    return { farmers: await listFarmers(db, orgId, user.userId) };
  });
  app2.post("/farmers/import", { preHandler: app2.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const input = parseInput(importBodySchema, request.body);
    await requireOrgMember(db, user.userId, input.orgId);
    try {
      const result = await importFarmers(db, input.orgId, input.csv, user.userId);
      return reply.code(201).send(result);
    } catch (error) {
      if (error instanceof CsvImportError) {
        throw new ApiProblem(400, "INVALID_CSV", error.message, error.errors);
      }
      throw error;
    }
  });
  app2.post("/farmers", { preHandler: app2.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const input = parseInput(
      farmerInputSchema.extend({ orgId: uuidSchema }),
      request.body
    );
    await requireOrgMember(db, user.userId, input.orgId);
    const { orgId, ...farmerInput } = input;
    const result = await createFarmer(db, orgId, farmerInput, user.userId);
    return reply.code(201).send(result);
  });
  const handler = notImplementedHandler("Farmers API");
  app2.get("/farmers/:id", { preHandler: app2.authenticate }, handler);
  app2.patch("/farmers/:id", { preHandler: app2.authenticate }, handler);
};

// src/routes/health.ts
var healthRoutes = async (app2) => {
  app2.get(
    "/health",
    async () => healthResponseSchema.parse({
      status: "ok",
      service: "api",
      version: "0.1.0"
    })
  );
};

// src/routes/ops.ts
import { z as z11 } from "zod";

// src/services/ops.ts
import { count as count2, desc as desc2, eq as eq7 } from "drizzle-orm";
var MAX_LIST_LIMIT = 100;
function checkedLimit(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) {
    throw new ApiProblem(400, "INVALID_LIMIT", "Limit must be between 1 and 100.");
  }
  return limit;
}
async function countClaims(db, status) {
  const rows = await db.select({ total: count2() }).from(claims).where(eq7(claims.status, status));
  return Number(rows[0]?.total ?? 0);
}
async function getOpsHealth(db, network, poolClient) {
  let pool = null;
  if (poolClient) {
    try {
      pool = await poolClient.getPoolState();
    } catch (error) {
      if (error instanceof ContractReadError && error.code === "RPC_ERROR") {
        throw new ApiProblem(502, "CHAIN_RPC_ERROR", error.message);
      }
      throw error;
    }
  }
  const cursors = await db.select().from(chainCursor).where(eq7(chainCursor.network, network)).orderBy(desc2(chainCursor.updatedAt)).limit(1);
  const cursor = cursors[0];
  const [pendingClaims, failedClaims, pendingCashouts, openExceptions, openBatches] = await Promise.all([
    countClaims(db, "pending"),
    countClaims(db, "failed"),
    db.select({ total: count2() }).from(cashoutRequests).where(eq7(cashoutRequests.status, "pending")).then((rows) => Number(rows[0]?.total ?? 0)),
    db.select({ total: count2() }).from(enrollments).where(eq7(enrollments.status, "exception")).then((rows) => Number(rows[0]?.total ?? 0)),
    db.select({ total: count2() }).from(coverBatches).where(eq7(coverBatches.status, "active")).then((rows) => Number(rows[0]?.total ?? 0))
  ]);
  return {
    network,
    chain: {
      configured: pool !== null,
      poolBalance: pool?.poolBalance.toString() ?? null,
      reservedLiability: pool?.reservedLiability.toString() ?? null,
      freeCapital: pool?.freeCapital.toString() ?? null,
      usdcFrozen: pool?.usdcFrozen ?? null,
      nextBatchId: pool?.nextBatchId.toString() ?? null,
      openProposals: pool?.config.openProposals ?? null,
      enrollmentPaused: pool?.config.enrollmentPaused ?? null
    },
    sync: cursor === void 0 ? null : {
      lastLedger: cursor.lastLedger.toString(),
      lastEventCursor: cursor.lastEventCursor,
      updatedAt: cursor.updatedAt.toISOString()
    },
    queues: { pendingClaims, failedClaims, pendingCashouts, openExceptions, openBatches }
  };
}
async function getOpsExceptions(db, limit) {
  const take = checkedLimit(limit);
  const [enrollmentRows, claimRows, cashoutRows] = await Promise.all([
    db.select({
      enrollmentId: enrollments.id,
      batchId: enrollments.batchId,
      wallet: enrollments.payoutAddress
    }).from(enrollments).where(eq7(enrollments.status, "exception")).limit(take),
    db.select({
      claimId: claims.id,
      batchId: claims.batchId,
      failureCode: claims.failureCode,
      attempts: claims.attempts
    }).from(claims).where(eq7(claims.status, "failed")).limit(take),
    db.select({
      claimId: cashoutRequests.claimId,
      provider: cashoutRequests.provider,
      failureCode: cashoutRequests.failureCode
    }).from(cashoutRequests).where(eq7(cashoutRequests.status, "failed")).limit(take)
  ]);
  return { enrollments: enrollmentRows, claims: claimRows, cashouts: cashoutRows };
}
async function getOpsReconciliation(db, limit) {
  const take = checkedLimit(limit);
  const [snapshots, alerts] = await Promise.all([
    db.select().from(dailyReconciliations).orderBy(desc2(dailyReconciliations.date)).limit(take),
    db.select().from(opsAlerts).orderBy(desc2(opsAlerts.sentAt)).limit(take)
  ]);
  return {
    snapshots: snapshots.map((row) => ({
      date: row.date,
      chainBalance: row.chainBalance.toString(),
      chainReserved: row.chainReserved.toString(),
      dbPaid: row.dbPaid.toString(),
      dbPending: row.dbPending.toString(),
      difference: row.difference.toString(),
      status: row.status
    })),
    alerts: alerts.map((row) => ({
      code: row.code,
      severity: row.severity,
      entityId: row.entityId,
      sentAt: row.sentAt.toISOString()
    }))
  };
}

// src/routes/ops.ts
var limitQuery = z11.object({ limit: z11.coerce.number().int().default(25) });
var opsRoutes = async (app2, options) => {
  const opsOnly = async (request) => {
    requireOpsAccess(requireUser(request).email, options.opsAdminEmails);
  };
  app2.get(
    "/ops/health",
    { preHandler: [app2.authenticate, opsOnly] },
    async () => {
      const db = requireDb(options.db);
      const poolClient = options.chainServers?.poolClient ?? (options.stellar?.coverPoolContractId ? new CoverPoolClient(options.stellar) : null);
      return getOpsHealth(db, options.network, poolClient);
    }
  );
  app2.get(
    "/ops/exceptions",
    { preHandler: [app2.authenticate, opsOnly] },
    async (request) => {
      const db = requireDb(options.db);
      const { limit } = parseInput(limitQuery, request.query);
      return getOpsExceptions(db, limit);
    }
  );
  app2.get(
    "/ops/reconciliation",
    { preHandler: [app2.authenticate, opsOnly] },
    async (request) => {
      const db = requireDb(options.db);
      const { limit } = parseInput(limitQuery, request.query);
      return getOpsReconciliation(db, limit);
    }
  );
};

// src/routes/orgs.ts
import { z as z12 } from "zod";

// src/services/orgs.ts
import { asc as asc3, eq as eq8 } from "drizzle-orm";
function serializeOrganization(row) {
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    region: row.region,
    settlementAddress: row.settlementAddress,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  };
}
async function listOrganizations(db, userId) {
  const rows = await db.select({
    id: organizations.id,
    name: organizations.name,
    country: organizations.country,
    region: organizations.region,
    settlementAddress: organizations.settlementAddress,
    status: organizations.status,
    createdAt: organizations.createdAt,
    updatedAt: organizations.updatedAt
  }).from(organizations).innerJoin(orgMembers, eq8(orgMembers.orgId, organizations.id)).where(eq8(orgMembers.userId, userId)).orderBy(asc3(organizations.name));
  return rows.map(serializeOrganization);
}
async function getOrganization(db, orgId) {
  const rows = await db.select().from(organizations).where(eq8(organizations.id, orgId)).limit(1);
  const row = rows[0];
  if (row === void 0) {
    throw new ApiProblem(404, "ORG_NOT_FOUND", "Organization not found.");
  }
  return serializeOrganization(row);
}

// src/routes/orgs.ts
var orgRoutes = async (app2, options) => {
  app2.get("/orgs", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    return { organizations: await listOrganizations(db, user.userId) };
  });
  app2.get("/orgs/:id", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z12.object({ id: uuidSchema }), request.params);
    await requireOrgMember(db, user.userId, id);
    return { organization: await getOrganization(db, id) };
  });
  app2.post("/orgs", { preHandler: app2.authenticate }, async (request, reply) => {
    const user = requireUser(request);
    requireOpsAccess(user.email, options.opsAdminEmails);
    return notImplementedHandler("Organizations API")(request, reply);
  });
  app2.patch("/orgs/:id", { preHandler: app2.authenticate }, async (request, reply) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z12.object({ id: uuidSchema }), request.params);
    await requireOrgRole(db, user.userId, id, "org_admin");
    return notImplementedHandler("Organizations API")(request, reply);
  });
};

// src/routes/payouts.ts
import { z as z13 } from "zod";

// src/services/claims.ts
import { eq as eq9 } from "drizzle-orm";
function serializeClaim(row) {
  return claimSchema.parse({
    id: row.id,
    batchId: row.batchId,
    enrollmentId: row.enrollmentId,
    wallet: row.wallet,
    amountStroops: row.amountStroops.toString(),
    status: row.status,
    attempts: row.attempts,
    txHash: row.txHash,
    paidAt: row.paidAt === null ? null : row.paidAt.toISOString(),
    failureCode: row.failureCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}
function serializeCashout(row) {
  return cashoutRequestSchema.parse({
    id: row.id,
    claimId: row.claimId,
    provider: row.provider,
    externalId: row.externalId,
    status: row.status,
    amountLocal: row.amountLocal === null ? null : row.amountLocal.toString(),
    currency: row.currency,
    failureCode: row.failureCode,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString()
  });
}
async function loadClaimBatch(db, claimId) {
  const rows = await db.select({
    claim: claims,
    batchStatus: coverBatches.status,
    batchOrgId: coverBatches.orgId,
    enrollmentStatus: enrollments.status
  }).from(claims).innerJoin(coverBatches, eq9(coverBatches.id, claims.batchId)).innerJoin(enrollments, eq9(enrollments.id, claims.enrollmentId)).where(eq9(claims.id, claimId)).limit(1);
  const row = rows[0];
  if (row === void 0) {
    throw new ApiProblem(404, "CLAIM_NOT_FOUND", "Claim not found.");
  }
  return row;
}
async function getClaim(db, claimId, actorUserId) {
  const row = await loadClaimBatch(db, claimId);
  await requireOrgMember(db, actorUserId, row.batchOrgId);
  const cashoutRows = await db.select().from(cashoutRequests).where(eq9(cashoutRequests.claimId, claimId)).limit(1);
  const cashout = cashoutRows[0];
  return {
    claim: serializeClaim(row.claim),
    cashout: cashout === void 0 ? null : serializeCashout(cashout)
  };
}
async function retryClaim(db, claimId, actorUserId) {
  const row = await loadClaimBatch(db, claimId);
  await requireOrgRole(db, actorUserId, row.batchOrgId, "org_admin");
  if (row.claim.status !== "failed") {
    throw new ApiProblem(
      409,
      "CLAIM_NOT_FAILED",
      "Only a failed claim can be re-queued.",
      { status: row.claim.status }
    );
  }
  if (row.batchStatus !== "triggered") {
    throw new ApiProblem(
      409,
      "BATCH_NOT_TRIGGERED",
      "The batch is not triggered, so the keeper would skip the claim.",
      { status: row.batchStatus }
    );
  }
  if (row.enrollmentStatus !== "enrolled") {
    throw new ApiProblem(
      409,
      "ENROLLMENT_NOT_PAYABLE",
      "The enrollment is no longer payable.",
      { status: row.enrollmentStatus }
    );
  }
  const updated = await db.update(claims).set({ status: "pending", failureCode: null, txHash: null, updatedAt: /* @__PURE__ */ new Date() }).where(eq9(claims.id, claimId)).returning();
  const next = updated[0];
  if (next === void 0) {
    throw new ApiProblem(404, "CLAIM_NOT_FOUND", "Claim not found.");
  }
  await writeAuditRecord(db, {
    actorType: "user",
    actorId: actorUserId,
    orgId: row.batchOrgId,
    action: "claim.retry_queued",
    entityType: "claim",
    entityId: claimId,
    metadata: { attempts: next.attempts }
  });
  return getClaim(db, claimId, actorUserId);
}

// src/routes/payouts.ts
var idParams = z13.object({ id: uuidSchema });
var payoutRoutes = async (app2, options) => {
  app2.get("/batches/:id/payouts", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(z13.object({ id: uuidSchema }), request.params);
    return getBatchPayouts(db, id, options.network, user.userId);
  });
  app2.get("/claims/:id", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(idParams, request.params);
    return getClaim(db, id, user.userId);
  });
  app2.post("/claims/:id/retry", { preHandler: app2.authenticate }, async (request) => {
    const db = requireDb(options.db);
    const user = requireUser(request);
    const { id } = parseInput(idParams, request.params);
    return retryClaim(db, id, user.userId);
  });
};

// src/routes/public.ts
import { z as z14 } from "zod";

// src/services/public.ts
import { count as count3, eq as eq10, sql as sql9 } from "drizzle-orm";
var MAX_LIST_LIMIT2 = 100;
function checkedLimit2(limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT2) {
    throw new ApiProblem(400, "INVALID_LIMIT", "Limit must be between 1 and 100.");
  }
  return limit;
}
async function getPublicSummary(db) {
  const [statusRows, farmerRows, paidRows, liabilityRows] = await Promise.all([
    db.select({ status: coverBatches.status, total: count3() }).from(coverBatches).groupBy(coverBatches.status),
    db.select({ total: count3() }).from(farmers).where(eq10(farmers.status, "active")),
    db.select({ total: sql9`sum(${claims.amountStroops})` }).from(claims).where(eq10(claims.status, "confirmed")),
    db.select({ total: sql9`sum(${coverBatches.totalLiabilityStroops})` }).from(coverBatches)
  ]);
  const byStatus = {};
  let total = 0;
  for (const row of statusRows) {
    const countValue = Number(row.total);
    byStatus[row.status] = countValue;
    total += countValue;
  }
  return {
    batches: { total, byStatus },
    farmersCovered: Number(farmerRows[0]?.total ?? 0),
    totalPaidStroops: BigInt(paidRows[0]?.total ?? 0).toString(),
    totalLiabilityStroops: BigInt(liabilityRows[0]?.total ?? 0).toString()
  };
}
async function getPublicBatch(db, batchId) {
  const rows = await db.select({
    id: coverBatches.id,
    seasonName: coverBatches.seasonName,
    status: coverBatches.status,
    payoutAmountStroops: coverBatches.payoutAmountStroops,
    totalLiabilityStroops: coverBatches.totalLiabilityStroops,
    evaluationTs: coverBatches.evaluationTs,
    onchainBatchId: coverBatches.onchainBatchId,
    merkleRoot: coverBatches.merkleRoot,
    thresholdMmX100: coverBatches.thresholdMmX100,
    enrollmentCount: sql9`count(${enrollments.id})::int`
  }).from(coverBatches).leftJoin(enrollments, eq10(enrollments.batchId, coverBatches.id)).where(eq10(coverBatches.id, batchId)).groupBy(coverBatches.id).limit(1);
  const row = rows[0];
  if (row === void 0) {
    throw new ApiProblem(404, "BATCH_NOT_FOUND", "Batch not found.");
  }
  const [proposalRows, resolutionRows] = await Promise.all([
    db.select().from(oracleProposals).where(eq10(oracleProposals.batchId, batchId)).limit(1),
    db.select().from(batchResolutions).where(eq10(batchResolutions.batchId, batchId)).limit(1)
  ]);
  const proposal = proposalRows[0];
  const resolution = resolutionRows[0];
  return {
    id: row.id,
    seasonName: row.seasonName,
    status: row.status,
    enrollmentCount: Number(row.enrollmentCount),
    payoutAmountStroops: row.payoutAmountStroops.toString(),
    totalLiabilityStroops: row.totalLiabilityStroops.toString(),
    evaluationAt: row.evaluationTs.toISOString(),
    onchainBatchId: row.onchainBatchId === null ? null : row.onchainBatchId.toString(),
    merkleRoot: row.merkleRoot,
    thresholdMmX100: row.thresholdMmX100,
    proposal: proposal ? {
      rainfallMmX100: proposal.rainfallMmX100,
      observedAt: proposal.observedAt.toISOString(),
      status: proposal.status,
      txHash: proposal.txHash,
      challengeDeadline: proposal.challengeDeadline?.toISOString() ?? null
    } : null,
    resolution: resolution ? {
      outcome: resolution.outcome,
      method: resolution.method,
      evidenceHash: resolution.evidenceHash,
      txHash: resolution.txHash,
      resolvedAt: resolution.createdAt.toISOString()
    } : null
  };
}
async function getPublicBatches(db, limit) {
  const take = checkedLimit2(limit);
  const rows = await db.select({
    id: coverBatches.id,
    seasonName: coverBatches.seasonName,
    status: coverBatches.status,
    payoutAmountStroops: coverBatches.payoutAmountStroops,
    totalLiabilityStroops: coverBatches.totalLiabilityStroops,
    evaluationTs: coverBatches.evaluationTs,
    onchainBatchId: coverBatches.onchainBatchId,
    merkleRoot: coverBatches.merkleRoot,
    enrollmentCount: sql9`count(${enrollments.id})::int`
  }).from(coverBatches).leftJoin(enrollments, eq10(enrollments.batchId, coverBatches.id)).groupBy(coverBatches.id).orderBy(sql9`${coverBatches.evaluationTs} desc`).limit(take);
  return rows.map((row) => ({
    id: row.id,
    seasonName: row.seasonName,
    status: row.status,
    enrollmentCount: Number(row.enrollmentCount),
    payoutAmountStroops: row.payoutAmountStroops.toString(),
    totalLiabilityStroops: row.totalLiabilityStroops.toString(),
    evaluationAt: row.evaluationTs.toISOString(),
    onchainBatchId: row.onchainBatchId === null ? null : row.onchainBatchId.toString(),
    merkleRoot: row.merkleRoot
  }));
}

// src/routes/public.ts
var limitQuery2 = z14.object({ limit: z14.coerce.number().int().default(25) });
var publicRoutes = async (app2, options) => {
  app2.get("/public/summary", async () => {
    const db = requireDb(options.db);
    return { ...await getPublicSummary(db), network: options.network };
  });
  app2.get("/public/batches", async (request) => {
    const db = requireDb(options.db);
    const { limit } = parseInput(limitQuery2, request.query);
    return { batches: await getPublicBatches(db, limit), network: options.network };
  });
  app2.get("/public/batches/:id", async (request) => {
    const db = requireDb(options.db);
    const { id } = parseInput(z14.object({ id: uuidSchema }), request.params);
    return { batch: await getPublicBatch(db, id), network: options.network };
  });
};

// src/routes/resolutions.ts
import { z as z15 } from "zod";
var prepareBodySchema2 = z15.object({
  sourcePublicKey: stellarAccountAddressSchema,
  triggered: z15.boolean(),
  evidenceHash: hex32Schema
});
var confirmBodySchema2 = z15.object({ signedXdr: z15.string().min(1) });
var resolutionRoutes = async (app2, options) => {
  app2.post(
    "/batches/:id/resolve/prepare",
    { preHandler: app2.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar2 = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z15.object({ id: uuidSchema }), request.params);
      const body = parseInput(prepareBodySchema2, request.body);
      return prepareResolve(
        db,
        id,
        body.sourcePublicKey,
        body.triggered,
        body.evidenceHash,
        user.userId,
        user.email,
        stellar2,
        options.opsAdminEmails,
        options.chainServers?.txServer
      );
    }
  );
  app2.post(
    "/batches/:id/resolve/confirm",
    { preHandler: app2.authenticate },
    async (request) => {
      const db = requireDb(options.db);
      const stellar2 = requireStellar(options.stellar);
      const user = requireUser(request);
      const { id } = parseInput(z15.object({ id: uuidSchema }), request.params);
      const body = parseInput(confirmBodySchema2, request.body);
      return confirmResolve(
        db,
        id,
        body.signedXdr,
        user.userId,
        user.email,
        stellar2,
        options.opsAdminEmails,
        options.chainServers?.submitServer
      );
    }
  );
};

// src/build-app.ts
var LOCAL_ORIGIN_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
function buildApp(options = {}) {
  const network = options.network ?? "testnet";
  if (network === "mainnet") {
    throw new Error("This local slice supports Stellar Testnet only.");
  }
  const app2 = Fastify({ logger: options.logger ?? true, ignoreTrailingSlash: true });
  registerErrorHandlers(app2);
  registerSecurityHeaders(app2);
  registerAuth(app2, { verifier: options.verifier });
  app2.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (typeof origin === "string" && LOCAL_ORIGIN_PATTERN.test(origin)) {
      reply.header("Access-Control-Allow-Origin", origin);
      reply.header("Vary", "Origin");
      reply.header("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
      reply.header("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key");
    }
  });
  app2.options("/*", async (_request, reply) => reply.code(204).send());
  const routeOptions = {
    db: options.db,
    network,
    stellar: options.stellar,
    sessionSecret: options.sessionSecret,
    chainServers: options.chainServers,
    opsAdminEmails: options.opsAdminEmails ?? [],
    demoLoginEmail: options.demoLoginEmail?.trim().toLowerCase() || void 0
  };
  app2.register(healthRoutes);
  app2.register(authRoutes, { prefix: "/api", ...routeOptions });
  app2.register(orgRoutes, { prefix: "/api", ...routeOptions });
  app2.register(farmerRoutes, { prefix: "/api", ...routeOptions });
  app2.register(batchRoutes, { prefix: "/api", ...routeOptions });
  app2.register(challengeRoutes, { prefix: "/api", ...routeOptions });
  app2.register(resolutionRoutes, { prefix: "/api", ...routeOptions });
  app2.register(payoutRoutes, { prefix: "/api", ...routeOptions });
  app2.register(opsRoutes, { prefix: "/api", ...routeOptions });
  app2.register(publicRoutes, { prefix: "/api", ...routeOptions });
  return app2;
}

// src/env.ts
import { z as z16 } from "zod";
function optionalNonEmpty(value) {
  return typeof value === "string" && value.trim() === "" ? void 0 : value;
}
var optionalString = z16.preprocess(optionalNonEmpty, z16.string().min(1).optional());
var envSchema = z16.object({
  NODE_ENV: z16.enum(["development", "test", "production"]).default("development"),
  HOST: z16.string().min(1).default("0.0.0.0"),
  PORT: z16.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z16.string().min(1),
  STELLAR_NETWORK: z16.enum(["local", "testnet", "mainnet"]).default("testnet"),
  STELLAR_RPC_URL: z16.string().url().default("https://soroban-testnet.stellar.org"),
  STELLAR_NETWORK_PASSPHRASE: optionalString,
  COVER_POOL_CONTRACT_ID: optionalString,
  USDC_SAC_ADDRESS: optionalString,
  OPS_ADMIN_EMAILS: optionalString,
  AUTH_SESSION_SECRET: optionalString,
  DEMO_LOGIN_EMAIL: optionalString
});
function parseApiEnv(source = process.env) {
  return envSchema.parse(source);
}

// src/main.ts
try {
  process.loadEnvFile(fileURLToPath(new URL("../../../.env", import.meta.url)));
} catch {
}
var env = parseApiEnv();
if (env.STELLAR_NETWORK !== "testnet") {
  throw new Error("This local slice supports Stellar Testnet only. Set STELLAR_NETWORK=testnet.");
}
var sessionSecret = env.AUTH_SESSION_SECRET && env.AUTH_SESSION_SECRET.length >= 32 ? env.AUTH_SESSION_SECRET : void 0;
if (env.AUTH_SESSION_SECRET && !sessionSecret) {
  throw new Error("AUTH_SESSION_SECRET must be at least 32 characters.");
}
var opsAdminEmails = (env.OPS_ADMIN_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter((email) => email !== "");
var demoLoginEmail = (env.DEMO_LOGIN_EMAIL ?? "").trim().toLowerCase() || void 0;
var stellar = {
  network: env.STELLAR_NETWORK,
  rpcUrl: env.STELLAR_RPC_URL,
  networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE ?? networkPassphraseFor(env.STELLAR_NETWORK),
  coverPoolContractId: env.COVER_POOL_CONTRACT_ID ?? null,
  usdcSacAddress: env.USDC_SAC_ADDRESS ?? null
};
var dbHandle = createDb(env.DATABASE_URL);
var app = buildApp({
  logger: true,
  db: dbHandle.db,
  network: env.STELLAR_NETWORK,
  stellar,
  sessionSecret,
  verifier: sessionSecret ? createJwtVerifier(sessionSecret) : void 0,
  opsAdminEmails,
  demoLoginEmail
});
app.listen({ host: env.HOST, port: env.PORT }).then((address) => {
  app.log.info({ address, network: env.STELLAR_NETWORK }, "ShambaShield API is listening");
}).catch(async (error) => {
  app.log.error({ err: error }, "API failed to start");
  await dbHandle.close();
  process.exit(1);
});
var shutdown = async () => {
  await app.close();
  await dbHandle.close();
  process.exit(0);
};
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
