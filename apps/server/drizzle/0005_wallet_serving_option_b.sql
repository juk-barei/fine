ALTER TABLE "wallets" ALTER COLUMN "score" TYPE numeric(8, 6);
--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN IF NOT EXISTS "wallet_class" text;
--> statement-breakpoint
ALTER TABLE "wallets" ADD COLUMN IF NOT EXISTS "simulated" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wallet_serving" (
  "address" varchar(40) NOT NULL,
  "wallet_class" varchar(16) NOT NULL,
  "min_hop_level" smallint,
  "primary_seed_address" varchar(40),
  "seed_count" integer NOT NULL,
  "blacklisted_utc" timestamp with time zone,
  "total_tx_count" bigint NOT NULL,
  "usdt_tx_count" bigint NOT NULL,
  "trx_tx_count_excl_4444" bigint NOT NULL,
  "usdt_volume" double precision,
  "tx_lifetime_days" double precision,
  "min_passthrough_sec_usdt" double precision,
  "in_out_vol_ratio_usdt" double precision,
  "burst_ratio_usdt" double precision,
  "burst_ratio_usdt_any" double precision,
  "in_degree_usdt" bigint,
  "out_degree_usdt" bigint,
  "fan_out_in_ratio_usdt" double precision,
  "amount_cv_usdt" double precision,
  "jaccard_index" double precision,
  "cv_delta_t_all" double precision,
  "log1p_total_tx_count" double precision,
  "log1p_usdt_volume" double precision,
  "log1p_tx_lifetime_days" double precision,
  "log1p_cv_delta_t_all" double precision,
  "log1p_cv_delta_t_out" double precision,
  "log1p_min_passthrough_sec_usdt" double precision,
  "elig_h1" boolean,
  "elig_h2_ge5" boolean,
  "elig_h4" boolean,
  "elig_h6_all" boolean,
  "elig_h6_out" boolean,
  "s1_pass" boolean,
  "s2_pass" boolean,
  "s3_pass" boolean,
  "s4_pass" boolean,
  "s5_score" double precision,
  "s6_pass" boolean,
  "risk_score" double precision,
  "snapshot_id" varchar(80) NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "wallet_serving_pkey" PRIMARY KEY("address")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_wallet_serving_class_risk" ON "wallet_serving" ("wallet_class", "risk_score" DESC NULLS LAST);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_wallet_serving_seed" ON "wallet_serving" ("primary_seed_address") WHERE "primary_seed_address" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "wallet_hop_serving" (
  "wallet_address" varchar(40) NOT NULL,
  "seed_address" varchar(40) NOT NULL,
  "parent_address" varchar(40),
  "via_tx_hash" varchar(80),
  "hop_level" smallint NOT NULL,
  "direction" varchar(16),
  "via_tx_status" varchar(32)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_hop_wallet" ON "wallet_hop_serving" ("wallet_address", "hop_level");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_hop_parent" ON "wallet_hop_serving" ("parent_address", "hop_level");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_hop_seed" ON "wallet_hop_serving" ("seed_address", "hop_level");
