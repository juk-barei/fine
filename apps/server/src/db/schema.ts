import { sql } from 'drizzle-orm';
import {
  pgTable,
  text,
  varchar,
  smallint,
  integer,
  bigint,
  doublePrecision,
  timestamp,
  boolean,
  index,
  numeric,
  check,
} from 'drizzle-orm/pg-core';

// better-auth tables (https://www.better-auth.com/docs/concepts/database)

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  firstName: text('first_name'),
  lastName: text('last_name'),
  email: text('email').unique().notNull(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  role: text('role').default('user').notNull(),
  banned: boolean('banned').default(false),
  banReason: text('ban_reason'),
  banExpires: timestamp('ban_expires'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .references(() => user.id, { onDelete: 'cascade' })
      .notNull(),
    token: text('token').unique().notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    impersonatedBy: text('impersonated_by'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('session_user_id_idx').on(t.userId)],
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .references(() => user.id, { onDelete: 'cascade' })
      .notNull(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (t) => [index('account_user_id_idx').on(t.userId)],
);

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Project tables. The wallet read model: list-only columns, every field but
// the address nullable until scoring and labelling exist. One screening run
// persists its result whole — flags included — so a read is a row projection,
// never a re-derivation (ADR: read model only).
export const wallets = pgTable(
  'wallets',
  {
    address: text('address').primaryKey(),
    score: numeric('score', { precision: 8, scale: 6 }),
    band: text('band'),
    confidence: text('confidence'),
    labelTier: text('label_tier'),
    decisionStatus: text('decision_status'),
    walletClass: text('wallet_class'),
    simulated: boolean('simulated').default(true).notNull(),
    flags: text('flags').array(),
    lastAnalysed: timestamp('last_analysed'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (t) => [
    index('wallets_score_idx').on(t.score),
    check('wallets_address_tron', sql`${t.address} ~ '^T[1-9A-HJ-NP-Za-km-z]{33}$'`),
  ],
);

/**
 * Option B pre-built serving table from the DPA team (`wallet_serving.sql`).
 * Holds 9,876,867 pre-filtered, pre-scored wallets (`S1`–`S6` + `risk_score`).
 */
export const walletServing = pgTable(
  'wallet_serving',
  {
    address: varchar('address', { length: 40 }).primaryKey(),
    walletClass: varchar('wallet_class', { length: 16 }).notNull(),
    minHopLevel: smallint('min_hop_level'),
    primarySeedAddress: varchar('primary_seed_address', { length: 40 }),
    seedCount: integer('seed_count').notNull(),
    blacklistedUtc: timestamp('blacklisted_utc', { withTimezone: true }),

    // Headline behavioral summary for UI display
    totalTxCount: bigint('total_tx_count', { mode: 'number' }).notNull(),
    usdtTxCount: bigint('usdt_tx_count', { mode: 'number' }).notNull(),
    trxTxCountExcl4444: bigint('trx_tx_count_excl_4444', { mode: 'number' }).notNull(),
    usdtVolume: doublePrecision('usdt_volume'),
    txLifetimeDays: doublePrecision('tx_lifetime_days'),

    // Rule metrics (S1..S6)
    minPassthroughSecUsdt: doublePrecision('min_passthrough_sec_usdt'),
    inOutVolRatioUsdt: doublePrecision('in_out_vol_ratio_usdt'),
    burstRatioUsdt: doublePrecision('burst_ratio_usdt'),
    burstRatioUsdtAny: doublePrecision('burst_ratio_usdt_any'),
    inDegreeUsdt: bigint('in_degree_usdt', { mode: 'number' }),
    outDegreeUsdt: bigint('out_degree_usdt', { mode: 'number' }),
    fanOutInRatioUsdt: doublePrecision('fan_out_in_ratio_usdt'),
    amountCvUsdt: doublePrecision('amount_cv_usdt'),
    jaccardIndex: doublePrecision('jaccard_index'),
    cvDeltaTAll: doublePrecision('cv_delta_t_all'),

    // Log1p & eligibility inputs (retained for live/unseen or Phase-2 ML scoring)
    log1pTotalTxCount: doublePrecision('log1p_total_tx_count'),
    log1pUsdtVolume: doublePrecision('log1p_usdt_volume'),
    log1pTxLifetimeDays: doublePrecision('log1p_tx_lifetime_days'),
    log1pCvDeltaTAll: doublePrecision('log1p_cv_delta_t_all'),
    log1pCvDeltaTOut: doublePrecision('log1p_cv_delta_t_out'),
    log1pMinPassthroughSecUsdt: doublePrecision('log1p_min_passthrough_sec_usdt'),
    eligH1: boolean('elig_h1'),
    eligH2Ge5: boolean('elig_h2_ge5'),
    eligH4: boolean('elig_h4'),
    eligH6All: boolean('elig_h6_all'),
    eligH6Out: boolean('elig_h6_out'),

    // Precomputed rule flags & calibrated risk score
    s1Pass: boolean('s1_pass'),
    s2Pass: boolean('s2_pass'),
    s3Pass: boolean('s3_pass'),
    s4Pass: boolean('s4_pass'),
    s5Score: doublePrecision('s5_score'),
    s6Pass: boolean('s6_pass'),
    riskScore: doublePrecision('risk_score'),

    snapshotId: varchar('snapshot_id', { length: 80 }).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_wallet_serving_class_risk').on(t.walletClass, sql`${t.riskScore} DESC NULLS LAST`),
    index('idx_wallet_serving_seed')
      .on(t.primarySeedAddress)
      .where(sql`${t.primarySeedAddress} IS NOT NULL`),
  ],
);

/**
 * Option B hop lineage table (`wallet_hop_serving.csv`, 6,965,210 edges).
 * Indexes cover `wallet_address`, `parent_address`, and `seed_address` so
 * outward multi-hop graph traversal from any wallet hits an index in < 5 ms.
 */
export const walletHopServing = pgTable(
  'wallet_hop_serving',
  {
    walletAddress: varchar('wallet_address', { length: 40 }).notNull(),
    seedAddress: varchar('seed_address', { length: 40 }).notNull(),
    parentAddress: varchar('parent_address', { length: 40 }),
    viaTxHash: varchar('via_tx_hash', { length: 80 }),
    hopLevel: smallint('hop_level').notNull(),
    direction: varchar('direction', { length: 16 }),
    viaTxStatus: varchar('via_tx_status', { length: 32 }),
  },
  (t) => [
    index('idx_hop_wallet').on(t.walletAddress, t.hopLevel),
    index('idx_hop_parent').on(t.parentAddress, t.hopLevel),
    index('idx_hop_seed').on(t.seedAddress, t.hopLevel),
  ],
);

export const walletDecisions = pgTable(
  'wallet_decisions',
  {
    id: text('id').primaryKey(),
    walletAddress: text('wallet_address')
      .notNull()
      .references(() => wallets.address, { onDelete: 'restrict' }),
    decision: text('decision').notNull(),
    rationale: text('rationale').default('').notNull(),
    actorId: text('actor_id')
      .notNull()
      .references(() => user.id, { onDelete: 'restrict' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    index('idx_wallet_decisions_wallet_created').on(t.walletAddress, t.createdAt),
    index('idx_wallet_decisions_actor').on(t.actorId),
  ],
);

export const userSettings = pgTable('user_settings', {
  userId: text('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  highScoreThreshold: doublePrecision('high_score_threshold').default(0.7).notNull(),
  moderateScoreThreshold: doublePrecision('moderate_score_threshold')
    .default(0.4)
    .notNull(),
  ruleCountThreshold: integer('rule_count_threshold').default(4).notNull(),
  indirectExposureThreshold: doublePrecision('indirect_exposure_threshold')
    .default(2)
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const settingsChanges = pgTable(
  'settings_changes',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    actorId: text('actor_id').notNull(),
    field: text('field').notNull(),
    oldValue: text('old_value').notNull(),
    newValue: text('new_value').notNull(),
    changedAt: timestamp('changed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index('idx_settings_changes_user_changed').on(t.userId, t.changedAt)],
);

export const ingestionRuns = pgTable('ingestion_runs', {
  id: text('id').primaryKey(),
  source: varchar('source', { length: 32 }).notNull(),
  status: varchar('status', { length: 32 }).notNull(),
  rowsIngested: integer('rows_ingested').default(0).notNull(),
  durationMs: integer('duration_ms'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
});

export const modelScoringRuns = pgTable('model_scoring_runs', {
  id: text('id').primaryKey(),
  modelVersion: varchar('model_version', { length: 64 }).notNull(),
  walletCount: integer('wallet_count').default(0).notNull(),
  durationMs: doublePrecision('duration_ms').default(0).notNull(),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
});

export const sourceRotationEvents = pgTable('source_rotation_events', {
  id: text('id').primaryKey(),
  fromSource: varchar('from_source', { length: 32 }).notNull(),
  toSource: varchar('to_source', { length: 32 }).notNull(),
  reason: text('reason').notNull(),
  occurredAt: timestamp('occurred_at', { withTimezone: true }).defaultNow().notNull(),
});

export const apiRequestSamples = pgTable(
  'api_request_samples',
  {
    id: text('id').primaryKey(),
    route: varchar('route', { length: 255 }),
    operation: varchar('operation', { length: 255 }),
    durationMs: doublePrecision('duration_ms').notNull(),
    statusCode: integer('status_code'),
    recordedAt: timestamp('recorded_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index('idx_api_request_samples_recorded').on(t.recordedAt)],
);

export const dbQuerySamples = pgTable(
  'db_query_samples',
  {
    id: text('id').primaryKey(),
    label: varchar('label', { length: 120 }).notNull(),
    durationMs: doublePrecision('duration_ms').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [index('idx_db_query_samples_recorded').on(t.recordedAt)],
);

export const indexStats = pgTable('index_stats', {
  id: text('id').primaryKey(),
  walletCount: bigint('wallet_count', { mode: 'number' }).notNull(),
  hopCount: bigint('hop_count', { mode: 'number' }).notNull(),
  snapshotId: varchar('snapshot_id', { length: 80 }),
  recordedAt: timestamp('recorded_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const schema = {
  user,
  session,
  account,
  verification,
  wallets,
  walletServing,
  walletHopServing,
  walletDecisions,
  userSettings,
  settingsChanges,
  ingestionRuns,
  modelScoringRuns,
  sourceRotationEvents,
  apiRequestSamples,
  dbQuerySamples,
  indexStats,
};
