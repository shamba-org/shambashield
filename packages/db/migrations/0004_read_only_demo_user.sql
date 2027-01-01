ALTER TABLE "users" ADD COLUMN "read_only" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
UPDATE "users" SET "read_only" = true WHERE "email" = 'demo-agent@shambashield.test';
