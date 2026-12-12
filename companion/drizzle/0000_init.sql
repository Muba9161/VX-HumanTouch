CREATE TYPE "public"."connect_code_status" AS ENUM('pending', 'redeemed', 'connected', 'expired');--> statement-breakpoint
CREATE TYPE "public"."project_host" AS ENUM('github', 'forgejo', 'folder');--> statement-breakpoint
CREATE TYPE "public"."project_status" AS ENUM('pending', 'connected', 'paused', 'disconnected');--> statement-breakpoint
CREATE TYPE "public"."report_kind" AS ENUM('daily', 'weekly');--> statement-breakpoint
CREATE TYPE "public"."sync_direction" AS ENUM('project-to-hub', 'hub-to-project', 'log');--> statement-breakpoint
CREATE TYPE "public"."sync_status" AS ENUM('ok', 'unchanged', 'failed', 'skipped');--> statement-breakpoint
CREATE TABLE "sessions" (
	"id_hash" text PRIMARY KEY NOT NULL,
	"forgejo_user_id" bigint NOT NULL,
	"username" text NOT NULL,
	"full_name" text DEFAULT '' NOT NULL,
	"is_admin" boolean DEFAULT false NOT NULL,
	"is_exec" boolean DEFAULT false NOT NULL,
	"access_token_sealed" text NOT NULL,
	"refresh_token_sealed" text,
	"access_token_expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "connect_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code_hash" text NOT NULL,
	"for_user" text NOT NULL,
	"created_by" text NOT NULL,
	"project_slug" text NOT NULL,
	"division" text DEFAULT '' NOT NULL,
	"host" "project_host" NOT NULL,
	"status" "connect_code_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"redeemed_at" timestamp with time zone,
	"redeemed_ip" text,
	"connected_at" timestamp with time zone,
	CONSTRAINT "connect_codes_code_hash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"slug" text PRIMARY KEY NOT NULL,
	"host" "project_host" NOT NULL,
	"repo_url" text DEFAULT '' NOT NULL,
	"division" text DEFAULT '' NOT NULL,
	"connected_by" text NOT NULL,
	"status" "project_status" DEFAULT 'pending' NOT NULL,
	"registration_pr_number" integer,
	"registration_pr_url" text,
	"secret_setup" text DEFAULT 'none' NOT NULL,
	"scheduler" text DEFAULT 'off' NOT NULL,
	"files" integer DEFAULT 0 NOT NULL,
	"bytes" bigint DEFAULT 0 NOT NULL,
	"last_sync_at" timestamp with time zone,
	"last_ok_sync_at" timestamp with time zone,
	"last_sync_status" "sync_status",
	"last_sync_detail" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"disconnected_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "sync_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_slug" text NOT NULL,
	"direction" "sync_direction" NOT NULL,
	"status" "sync_status" NOT NULL,
	"detail" text DEFAULT '' NOT NULL,
	"pr_number" integer,
	"pr_url" text,
	"via" text DEFAULT 'cli' NOT NULL,
	"actor" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "log_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_slug" text NOT NULL,
	"kind" "report_kind" NOT NULL,
	"name" text NOT NULL,
	"period" text NOT NULL,
	"status" text NOT NULL,
	"commits" integer DEFAULT 0 NOT NULL,
	"pull_requests" integer DEFAULT 0 NOT NULL,
	"people" text[] DEFAULT '{}' NOT NULL,
	"done" text DEFAULT '' NOT NULL,
	"blocked" text DEFAULT '' NOT NULL,
	"hub_path" text NOT NULL,
	"content_sha256" text NOT NULL,
	"delivered_by" text NOT NULL,
	"delivered_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor" text NOT NULL,
	"action" text NOT NULL,
	"target" text DEFAULT '' NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sessions_username_idx" ON "sessions" USING btree ("username");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "connect_codes_project_idx" ON "connect_codes" USING btree ("project_slug");--> statement-breakpoint
CREATE INDEX "connect_codes_user_idx" ON "connect_codes" USING btree ("for_user");--> statement-breakpoint
CREATE INDEX "sync_events_project_idx" ON "sync_events" USING btree ("project_slug","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "log_reports_project_name_idx" ON "log_reports" USING btree ("project_slug","name");--> statement-breakpoint
CREATE INDEX "log_reports_period_idx" ON "log_reports" USING btree ("kind","period");--> statement-breakpoint
CREATE INDEX "audit_events_created_idx" ON "audit_events" USING btree ("created_at");