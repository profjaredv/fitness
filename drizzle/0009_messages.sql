CREATE TABLE "message_reads" (
	"member_id" uuid NOT NULL,
	"thread" text NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	CONSTRAINT "message_reads_member_id_thread_pk" PRIMARY KEY("member_id","thread")
);
--> statement-breakpoint
CREATE TABLE "messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_member_id" uuid NOT NULL,
	"to_member_id" uuid,
	"body" text NOT NULL,
	"nudge" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_from_member_id_members_id_fk" FOREIGN KEY ("from_member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_to_member_id_members_id_fk" FOREIGN KEY ("to_member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_to_idx" ON "messages" USING btree ("to_member_id","created_at");--> statement-breakpoint
CREATE INDEX "messages_from_idx" ON "messages" USING btree ("from_member_id","created_at");--> statement-breakpoint
INSERT INTO "messages" ("id", "from_member_id", "to_member_id", "body", "nudge", "created_at")
SELECT "id", "from_member_id", "to_member_id",
  CASE "kind"::text WHEN 'cheer' THEN 'You’ve got this!' WHEN 'help' THEN 'Need a hand?' ELSE 'Catch me if you can!' END,
  "kind"::text, date_trunc('milliseconds', "created_at")
FROM "cheers";
