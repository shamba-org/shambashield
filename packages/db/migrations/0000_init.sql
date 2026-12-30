CREATE TYPE "public"."organization_status" AS ENUM('invited', 'active', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."org_member_role" AS ENUM('org_admin', 'org_agent');--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('invited', 'active', 'disabled');--> statement-breakpoint
CREATE TYPE "public"."farmer_status" AS ENUM('active', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."payout_account_status" AS ENUM('active', 'replaced');--> statement-breakpoint
CREATE TYPE "public"."consent_method" AS ENUM('oral', 'written', 'agent_assisted');--> statement-breakpoint
CREATE TYPE "public"."batch_status" AS ENUM('draft', 'pending_chain', 'active', 'trigger_proposed', 'disputed', 'triggered', 'expired', 'chain_failed');--> statement-breakpoint
CREATE TYPE "public"."enrollment_status" AS ENUM('enrolled', 'paid', 'exception');--> statement-breakpoint
CREATE TYPE "public"."weather_role" AS ENUM('primary', 'check');--> statement-breakpoint
CREATE TYPE "public"."observation_status" AS ENUM('proposed', 'challenged', 'finalized', 'failed');--> statement-breakpoint
CREATE TYPE "public"."resolution_method" AS ENUM('oracle_finalized', 'admin_dispute', 'admin_fallback');--> statement-breakpoint
CREATE TYPE "public"."resolution_outcome" AS ENUM('triggered', 'expired');--> statement-breakpoint
CREATE TYPE "public"."claim_status" AS ENUM('pending', 'submitted', 'confirmed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."cashout_status" AS ENUM('pending', 'paid', 'failed', 'reversed');--> statement-breakpoint
CREATE TYPE "public"."chain_transaction_status" AS ENUM('pending', 'submitted', 'confirmed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."reconciliation_status" AS ENUM('matched', 'difference');--> statement-breakpoint
CREATE TYPE "public"."audit_actor_type" AS ENUM('user', 'system', 'worker');--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"country" text NOT NULL,
	"region" text NOT NULL,
	"settlement_address" text NOT NULL,
	"status" "organization_status" DEFAULT 'invited' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"role" "org_member_role" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text,
	"status" "user_status" DEFAULT 'invited' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farmer_payout_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"farmer_id" uuid NOT NULL,
	"stellar_address" text NOT NULL,
	"provider" text NOT NULL,
	"status" "payout_account_status" DEFAULT 'active' NOT NULL,
	"verified_at" timestamp with time zone,
	"replaced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "farmers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"external_ref" text NOT NULL,
	"full_name_enc" text NOT NULL,
	"phone_enc" text NOT NULL,
	"phone_hash" text NOT NULL,
	"lat" numeric(8, 6) NOT NULL,
	"lon" numeric(9, 6) NOT NULL,
	"grid_cell_id" text NOT NULL,
	"status" "farmer_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "consents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"farmer_id" uuid NOT NULL,
	"version" text NOT NULL,
	"language" text NOT NULL,
	"captured_by" uuid NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	"method" "consent_method" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cover_batches" (
	"id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"onchain_batch_id" bigint,
	"season_name" text NOT NULL,
	"grid_cell_id" text NOT NULL,
	"timezone" text NOT NULL,
	"season_start_ts" timestamp with time zone NOT NULL,
	"season_end_ts" timestamp with time zone NOT NULL,
	"evaluation_ts" timestamp with time zone NOT NULL,
	"threshold_mm_x100" integer NOT NULL,
	"payout_amount_stroops" bigint NOT NULL,
	"premium_stroops" bigint NOT NULL,
	"total_liability_stroops" bigint NOT NULL,
	"merkle_root" text,
	"status" "batch_status" DEFAULT 'draft' NOT NULL,
	"tx_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cover_batches_payout_positive_ck" CHECK ("cover_batches"."payout_amount_stroops" > 0),
	CONSTRAINT "cover_batches_premium_non_negative_ck" CHECK ("cover_batches"."premium_stroops" >= 0),
	CONSTRAINT "cover_batches_threshold_non_negative_ck" CHECK ("cover_batches"."threshold_mm_x100" >= 0),
	CONSTRAINT "cover_batches_liability_positive_ck" CHECK ("cover_batches"."total_liability_stroops" > 0),
	CONSTRAINT "cover_batches_dates_ordered_ck" CHECK ("cover_batches"."season_start_ts" < "cover_batches"."season_end_ts" AND "cover_batches"."season_end_ts" < "cover_batches"."evaluation_ts")
);
--> statement-breakpoint
CREATE TABLE "enrollments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"batch_id" uuid NOT NULL,
	"farmer_id" uuid NOT NULL,
	"payout_address" text NOT NULL,
	"leaf_hash" text NOT NULL,
	"leaf_index" integer NOT NULL,
	"merkle_proof" jsonb NOT NULL,
	"status" "enrollment_status" DEFAULT 'enrolled' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "enrollments_leaf_index_non_negative_ck" CHECK ("enrollments"."leaf_index" >= 0)
);
--> statement-breakpoint
CREATE TABLE "weather_observations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"batch_id" uuid NOT NULL,
	"role" "weather_role" NOT NULL,
	"source" text NOT NULL,
	"grid_cell_id" text NOT NULL,
	"season_start" timestamp with time zone NOT NULL,
	"season_end" timestamp with time zone NOT NULL,
	"rainfall_mm_x100" integer NOT NULL,
	"expected_days" integer NOT NULL,
	"observed_days" integer NOT NULL,
	"raw_uri" text NOT NULL,
	"raw_sha256" text NOT NULL,
	"dataset_version" text NOT NULL,
	"computed_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weather_observations_rainfall_non_negative_ck" CHECK ("weather_observations"."rainfall_mm_x100" >= 0),
	CONSTRAINT "weather_observations_expected_days_positive_ck" CHECK ("weather_observations"."expected_days" > 0),
	CONSTRAINT "weather_observations_coverage_ck" CHECK ("weather_observations"."observed_days" >= 0 AND "weather_observations"."observed_days" <= "weather_observations"."expected_days")
);
--> statement-breakpoint
CREATE TABLE "batch_resolutions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"batch_id" uuid NOT NULL,
	"outcome" "resolution_outcome" NOT NULL,
	"method" "resolution_method" NOT NULL,
	"evidence_hash" text NOT NULL,
	"resolved_by" uuid,
	"tx_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "oracle_proposals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"batch_id" uuid NOT NULL,
	"rainfall_mm_x100" integer NOT NULL,
	"data_hash" text NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"signatures" jsonb NOT NULL,
	"tx_hash" text,
	"proposed_at" timestamp with time zone,
	"challenge_deadline" timestamp with time zone,
	"status" "observation_status" DEFAULT 'proposed' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claims" (
	"id" uuid PRIMARY KEY NOT NULL,
	"batch_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"wallet" text NOT NULL,
	"amount_stroops" bigint NOT NULL,
	"status" "claim_status" DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"tx_hash" text,
	"paid_at" timestamp with time zone,
	"failure_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "claims_amount_positive_ck" CHECK ("claims"."amount_stroops" > 0),
	CONSTRAINT "claims_attempts_non_negative_ck" CHECK ("claims"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "cashout_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"claim_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_id" text,
	"status" "cashout_status" DEFAULT 'pending' NOT NULL,
	"amount_local" bigint,
	"currency" text,
	"failure_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chain_cursor" (
	"network" text NOT NULL,
	"contract_id" text NOT NULL,
	"last_ledger" bigint DEFAULT 0 NOT NULL,
	"last_event_cursor" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chain_cursor_pk" PRIMARY KEY("network","contract_id")
);
--> statement-breakpoint
CREATE TABLE "chain_transactions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"entity_id" uuid,
	"idempotency_key" text NOT NULL,
	"tx_hash" text,
	"status" "chain_transaction_status" DEFAULT 'pending' NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "daily_reconciliations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"chain_balance" bigint NOT NULL,
	"chain_reserved" bigint NOT NULL,
	"db_paid" bigint NOT NULL,
	"db_pending" bigint NOT NULL,
	"difference" bigint NOT NULL,
	"status" "reconciliation_status" DEFAULT 'matched' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_type" "audit_actor_type" NOT NULL,
	"actor_id" text,
	"org_id" uuid,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_members" ADD CONSTRAINT "org_members_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmer_payout_accounts" ADD CONSTRAINT "farmer_payout_accounts_farmer_id_farmers_id_fk" FOREIGN KEY ("farmer_id") REFERENCES "public"."farmers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "farmers" ADD CONSTRAINT "farmers_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_farmer_id_farmers_id_fk" FOREIGN KEY ("farmer_id") REFERENCES "public"."farmers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_captured_by_users_id_fk" FOREIGN KEY ("captured_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cover_batches" ADD CONSTRAINT "cover_batches_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_batch_id_cover_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."cover_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_farmer_id_farmers_id_fk" FOREIGN KEY ("farmer_id") REFERENCES "public"."farmers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weather_observations" ADD CONSTRAINT "weather_observations_batch_id_cover_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."cover_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_resolutions" ADD CONSTRAINT "batch_resolutions_batch_id_cover_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."cover_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "batch_resolutions" ADD CONSTRAINT "batch_resolutions_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oracle_proposals" ADD CONSTRAINT "oracle_proposals_batch_id_cover_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."cover_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_batch_id_cover_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."cover_batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cashout_requests" ADD CONSTRAINT "cashout_requests_claim_id_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."claims"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "organizations_settlement_address_uq" ON "organizations" USING btree ("settlement_address");--> statement-breakpoint
CREATE UNIQUE INDEX "org_members_user_org_uq" ON "org_members" USING btree ("user_id","org_id");--> statement-breakpoint
CREATE INDEX "org_members_org_idx" ON "org_members" USING btree ("org_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "farmer_payout_accounts_farmer_idx" ON "farmer_payout_accounts" USING btree ("farmer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "farmer_payout_accounts_active_uq" ON "farmer_payout_accounts" USING btree ("farmer_id") WHERE "farmer_payout_accounts"."status" = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "farmers_org_external_ref_uq" ON "farmers" USING btree ("org_id","external_ref");--> statement-breakpoint
CREATE INDEX "farmers_org_idx" ON "farmers" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "farmers_phone_hash_idx" ON "farmers" USING btree ("phone_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "consents_farmer_version_uq" ON "consents" USING btree ("farmer_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "cover_batches_onchain_batch_id_uq" ON "cover_batches" USING btree ("onchain_batch_id");--> statement-breakpoint
CREATE INDEX "cover_batches_org_status_idx" ON "cover_batches" USING btree ("org_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "enrollments_batch_farmer_uq" ON "enrollments" USING btree ("batch_id","farmer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "enrollments_batch_payout_address_uq" ON "enrollments" USING btree ("batch_id","payout_address");--> statement-breakpoint
CREATE UNIQUE INDEX "enrollments_batch_leaf_index_uq" ON "enrollments" USING btree ("batch_id","leaf_index");--> statement-breakpoint
CREATE INDEX "enrollments_batch_status_idx" ON "enrollments" USING btree ("batch_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "weather_observations_batch_role_source_uq" ON "weather_observations" USING btree ("batch_id","role","source");--> statement-breakpoint
CREATE INDEX "weather_observations_batch_idx" ON "weather_observations" USING btree ("batch_id");--> statement-breakpoint
CREATE UNIQUE INDEX "batch_resolutions_batch_uq" ON "batch_resolutions" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "batch_resolutions_outcome_idx" ON "batch_resolutions" USING btree ("outcome");--> statement-breakpoint
CREATE UNIQUE INDEX "oracle_proposals_batch_uq" ON "oracle_proposals" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "oracle_proposals_status_idx" ON "oracle_proposals" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "claims_enrollment_uq" ON "claims" USING btree ("enrollment_id");--> statement-breakpoint
CREATE INDEX "claims_batch_status_idx" ON "claims" USING btree ("batch_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "cashout_requests_claim_uq" ON "cashout_requests" USING btree ("claim_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cashout_requests_provider_external_uq" ON "cashout_requests" USING btree ("provider","external_id") WHERE "cashout_requests"."external_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "cashout_requests_status_idx" ON "cashout_requests" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "chain_transactions_idempotency_key_uq" ON "chain_transactions" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "chain_transactions_entity_idx" ON "chain_transactions" USING btree ("entity_id");--> statement-breakpoint
CREATE INDEX "chain_transactions_status_idx" ON "chain_transactions" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "daily_reconciliations_date_uq" ON "daily_reconciliations" USING btree ("date");--> statement-breakpoint
CREATE INDEX "audit_log_org_created_idx" ON "audit_log" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "audit_log_created_idx" ON "audit_log" USING btree ("created_at");