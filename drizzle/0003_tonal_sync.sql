ALTER TABLE "sessions" ADD COLUMN "counts_separately" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tonal_connections" ADD COLUMN "syncing_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tonal_connections" ADD COLUMN "last_attempt_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "tonal_connections" ADD COLUMN "last_error" text;--> statement-breakpoint
ALTER TABLE "tonal_connections" ADD COLUMN "dismissed_program_id" text;