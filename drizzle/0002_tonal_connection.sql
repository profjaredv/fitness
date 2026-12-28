CREATE TABLE "board_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"tonal_enabled" boolean DEFAULT true NOT NULL,
	"tonal_blocked_until" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "tonal_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tonal_connections" ADD COLUMN "connected_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "tonal_attempts" ADD CONSTRAINT "tonal_attempts_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tonal_attempts_member_idx" ON "tonal_attempts" USING btree ("member_id","at");