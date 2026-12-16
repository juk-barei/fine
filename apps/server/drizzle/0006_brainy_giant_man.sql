CREATE TABLE "api_request_samples" (
	"id" text PRIMARY KEY NOT NULL,
	"route" varchar(255),
	"operation" varchar(255),
	"duration_ms" double precision NOT NULL,
	"status_code" integer,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "db_query_samples" (
	"id" text PRIMARY KEY NOT NULL,
	"label" varchar(120) NOT NULL,
	"duration_ms" double precision NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "index_stats" (
	"id" text PRIMARY KEY NOT NULL,
	"wallet_count" bigint NOT NULL,
	"hop_count" bigint NOT NULL,
	"snapshot_id" varchar(80),
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ingestion_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"source" varchar(32) NOT NULL,
	"status" varchar(32) NOT NULL,
	"rows_ingested" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "model_scoring_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"model_version" varchar(64) NOT NULL,
	"wallet_count" integer DEFAULT 0 NOT NULL,
	"duration_ms" double precision DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settings_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"field" text NOT NULL,
	"old_value" text NOT NULL,
	"new_value" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "source_rotation_events" (
	"id" text PRIMARY KEY NOT NULL,
	"from_source" varchar(32) NOT NULL,
	"to_source" varchar(32) NOT NULL,
	"reason" text NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"high_score_threshold" double precision DEFAULT 0.7 NOT NULL,
	"moderate_score_threshold" double precision DEFAULT 0.4 NOT NULL,
	"rule_count_threshold" integer DEFAULT 4 NOT NULL,
	"indirect_exposure_threshold" double precision DEFAULT 2 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_decisions" (
	"id" text PRIMARY KEY NOT NULL,
	"wallet_address" text NOT NULL,
	"decision" text NOT NULL,
	"rationale" text DEFAULT '' NOT NULL,
	"actor_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_decisions" ADD CONSTRAINT "wallet_decisions_wallet_address_wallets_address_fk" FOREIGN KEY ("wallet_address") REFERENCES "public"."wallets"("address") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_decisions" ADD CONSTRAINT "wallet_decisions_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_api_request_samples_recorded" ON "api_request_samples" USING btree ("recorded_at");--> statement-breakpoint
CREATE INDEX "idx_db_query_samples_recorded" ON "db_query_samples" USING btree ("recorded_at");--> statement-breakpoint
CREATE INDEX "idx_settings_changes_user_changed" ON "settings_changes" USING btree ("user_id","changed_at");--> statement-breakpoint
CREATE INDEX "idx_wallet_decisions_wallet_created" ON "wallet_decisions" USING btree ("wallet_address","created_at");--> statement-breakpoint
CREATE INDEX "idx_wallet_decisions_actor" ON "wallet_decisions" USING btree ("actor_id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "prevent_wallet_decision_mutation"() RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'wallet_decisions is append-only: % is not allowed', TG_OP USING ERRCODE = '55000';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "wallet_decisions_append_only" BEFORE UPDATE OR DELETE ON "wallet_decisions" FOR EACH ROW EXECUTE FUNCTION "prevent_wallet_decision_mutation"();
--> statement-breakpoint
REVOKE UPDATE, DELETE ON "wallet_decisions" FROM PUBLIC;