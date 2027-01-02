CREATE TABLE "activity_goals" (
	"member_id" uuid NOT NULL,
	"from_week" date NOT NULL,
	"level" text NOT NULL,
	"minutes" integer NOT NULL,
	CONSTRAINT "activity_goals_member_id_from_week_pk" PRIMARY KEY("member_id","from_week")
);
--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "age_range" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "purpose" text;--> statement-breakpoint
ALTER TABLE "members" ADD COLUMN "share_purpose" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "weekly_scores" ADD COLUMN "goal" double precision;--> statement-breakpoint
ALTER TABLE "activity_goals" ADD CONSTRAINT "activity_goals_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;