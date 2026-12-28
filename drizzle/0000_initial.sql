CREATE TYPE "public"."activity_kind" AS ENUM('tonal', 'run', 'other');--> statement-breakpoint
CREATE TYPE "public"."connection_status" AS ENUM('connected', 'reconnect_needed');--> statement-breakpoint
CREATE TYPE "public"."job_status" AS ENUM('running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."plan_source" AS ENUM('tonal', 'manual');--> statement-breakpoint
CREATE TYPE "public"."plan_status" AS ENUM('active', 'finished', 'archived');--> statement-breakpoint
CREATE TYPE "public"."planned_status" AS ENUM('planned', 'done', 'missed', 'moved', 'excused');--> statement-breakpoint
CREATE TYPE "public"."session_source" AS ENUM('tonal', 'import', 'manual');--> statement-breakpoint
CREATE TYPE "public"."week_status" AS ENUM('open', 'locked', 'paused', 'reopened');--> statement-breakpoint
CREATE TABLE "check_ins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"went_well" text,
	"change_next_week" text,
	"submitted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "job_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job" text NOT NULL,
	"period" text NOT NULL,
	"status" "job_status" NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "members" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"display_name" text NOT NULL,
	"color" text NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"show_details" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "members_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE "plan_days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"week_number" integer NOT NULL,
	"weekday" smallint NOT NULL,
	"title" text NOT NULL,
	"kind" "activity_kind" NOT NULL,
	"target_minutes" integer,
	"target_distance" double precision
);
--> statement-breakpoint
CREATE TABLE "planned_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"plan_id" uuid,
	"date" date NOT NULL,
	"title" text NOT NULL,
	"kind" "activity_kind" NOT NULL,
	"status" "planned_status" DEFAULT 'planned' NOT NULL,
	"reason" text,
	"note" text,
	"session_id" uuid
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" "activity_kind" NOT NULL,
	"source" "plan_source" NOT NULL,
	"tonal_program_id" text,
	"coach" text,
	"start_date" date NOT NULL,
	"weeks" integer NOT NULL,
	"status" "plan_status" DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "reactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"from_member_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"emoji" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"source" "session_source" NOT NULL,
	"external_id" text NOT NULL,
	"kind" "activity_kind" NOT NULL,
	"title" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"minutes" integer NOT NULL,
	"distance" double precision,
	"rating" smallint,
	"details" jsonb,
	"plan_id" uuid,
	"duplicate_of" uuid,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "strength_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"date" date NOT NULL,
	"upper" double precision,
	"lower" double precision,
	"core" double precision,
	"overall" double precision
);
--> statement-breakpoint
CREATE TABLE "tonal_connections" (
	"member_id" uuid PRIMARY KEY NOT NULL,
	"tonal_user_id" text NOT NULL,
	"encrypted_refresh_token" text NOT NULL,
	"key_version" integer NOT NULL,
	"status" "connection_status" DEFAULT 'connected' NOT NULL,
	"last_synced_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "week_commitments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"locked_at" timestamp with time zone,
	"is_recovery" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "weekly_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"member_id" uuid NOT NULL,
	"week_start" date NOT NULL,
	"consistency" double precision,
	"effort" double precision,
	"accountability" double precision,
	"total" integer,
	"status" "week_status" DEFAULT 'open' NOT NULL,
	"rules_version" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "check_ins" ADD CONSTRAINT "check_ins_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_days" ADD CONSTRAINT "plan_days_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_sessions" ADD CONSTRAINT "planned_sessions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_sessions" ADD CONSTRAINT "planned_sessions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_sessions" ADD CONSTRAINT "planned_sessions_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_from_member_id_members_id_fk" FOREIGN KEY ("from_member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reactions" ADD CONSTRAINT "reactions_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_duplicate_of_sessions_id_fk" FOREIGN KEY ("duplicate_of") REFERENCES "public"."sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strength_scores" ADD CONSTRAINT "strength_scores_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tonal_connections" ADD CONSTRAINT "tonal_connections_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "week_commitments" ADD CONSTRAINT "week_commitments_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_scores" ADD CONSTRAINT "weekly_scores_member_id_members_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "check_ins_member_week_idx" ON "check_ins" USING btree ("member_id","week_start");--> statement-breakpoint
CREATE UNIQUE INDEX "job_runs_job_period_idx" ON "job_runs" USING btree ("job","period");--> statement-breakpoint
CREATE INDEX "plan_days_plan_week_idx" ON "plan_days" USING btree ("plan_id","week_number");--> statement-breakpoint
CREATE INDEX "planned_sessions_member_date_idx" ON "planned_sessions" USING btree ("member_id","date");--> statement-breakpoint
CREATE INDEX "plans_member_idx" ON "plans" USING btree ("member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "reactions_from_session_emoji_idx" ON "reactions" USING btree ("from_member_id","session_id","emoji");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_member_source_external_idx" ON "sessions" USING btree ("member_id","source","external_id");--> statement-breakpoint
CREATE INDEX "sessions_member_started_idx" ON "sessions" USING btree ("member_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "strength_scores_member_date_idx" ON "strength_scores" USING btree ("member_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "week_commitments_member_week_idx" ON "week_commitments" USING btree ("member_id","week_start");--> statement-breakpoint
CREATE UNIQUE INDEX "weekly_scores_member_week_idx" ON "weekly_scores" USING btree ("member_id","week_start");