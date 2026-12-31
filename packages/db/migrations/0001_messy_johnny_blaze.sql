CREATE TYPE "public"."ops_alert_severity" AS ENUM('info', 'warning', 'critical');--> statement-breakpoint
CREATE TABLE "ops_alerts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"dedupe_key" text NOT NULL,
	"code" text NOT NULL,
	"severity" "ops_alert_severity" NOT NULL,
	"entity_id" text,
	"message" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ops_alerts_dedupe_key_uq" ON "ops_alerts" USING btree ("dedupe_key");--> statement-breakpoint
CREATE INDEX "ops_alerts_code_idx" ON "ops_alerts" USING btree ("code");