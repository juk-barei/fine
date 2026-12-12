import type {
  DecisionStatus,
  IntermediaryClass,
  LabelTier,
  TraceLabel,
  TraceNodeKind,
  TraceRule,
  WalletBand,
  WalletCohort,
  WalletConfidence,
  WalletServingSummary,
} from '@repo/contracts';
import type { TraceNodeProfile } from '../trace/trace-graph.ts';

/**
 * Pure domain mapper for the DPA Phase-1 `wallet_serving` serving table
 * (handoff-webapp-team.md / WA_guides.md).
 *
 * Pure per ADR-0001: no Nest, Drizzle, Effect, clock or I/O imports.
 * Enforces all five handoff UI & API rules:
 *   1. Distinct 4 cohorts (`illicit`, `suspicious`, `licit`, `unlabeled`);
 *      never display `unlabeled` as `licit` or "safe".
 *   2. Respect `NULL` eligibility on `s1_pass`–`s6_pass` and rule metrics:
 *      `null` stays `null` (insufficient activity), never `0.0` or `false`.
 *   3. Use `trx_tx_count_excl_4444` for TRX UI metrics.
 *   4. Unseen live wallets return `"Address not in static snapshot"`;
 *      0–1 tx wallets return `"Insufficient data / Ineligible (0–1 tx)"`
 *      without zero-filling missing features.
 *   5. Explainability: emit both per-rule `S1`–`S6` status + underlying metrics
 *      and overall summary alongside `risk_score`.
 */

export interface WalletServingRow {
  address: string;
  wallet_class: string;
  min_hop_level: number | null;
  primary_seed_address: string | null;
  seed_count: number;
  blacklisted_utc: Date | string | null;

  total_tx_count: number | string;
  usdt_tx_count: number | string;
  trx_tx_count_excl_4444: number | string;
  usdt_volume: number | string | null;
  tx_lifetime_days: number | string | null;

  min_passthrough_sec_usdt: number | string | null;
  in_out_vol_ratio_usdt: number | string | null;
  burst_ratio_usdt: number | string | null;
  burst_ratio_usdt_any: number | string | null;
  in_degree_usdt: number | string | null;
  out_degree_usdt: number | string | null;
  fan_out_in_ratio_usdt: number | string | null;
  amount_cv_usdt: number | string | null;
  jaccard_index: number | string | null;
  cv_delta_t_all: number | string | null;

  s1_pass: boolean | null;
  s2_pass: boolean | null;
  s3_pass: boolean | null;
  s4_pass: boolean | null;
  s5_score: number | string | null;
  s6_pass: boolean | null;
  risk_score: number | string | null;

  snapshot_id: string;
  updated_at: Date | string;
}

export interface ServingScreeningOutcome {
  readonly score: number | null;
  readonly band: WalletBand | null;
  readonly confidence: WalletConfidence | null;
  readonly labelTier: LabelTier | null;
  readonly decisionStatus: DecisionStatus | null;
  readonly walletClass: WalletCohort | null;
  readonly flags: readonly string[];
  readonly rules: readonly TraceRule[];
  readonly inSnapshot: boolean;
  readonly simulated: false;
  readonly servingSummary: WalletServingSummary | null;
  readonly lastAnalysed: string | null;
}

function toNum(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toIso(value: Date | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeCohort(raw: string): WalletCohort {
  if (
    raw === 'illicit' ||
    raw === 'suspicious' ||
    raw === 'licit' ||
    raw === 'unlabeled'
  ) {
    return raw;
  }
  return 'unlabeled';
}

function shortLabel(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

function formatDurationSeconds(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${(seconds / 60).toFixed(1)}m`;
  return `${(seconds / 3600).toFixed(1)}h`;
}

/** Build the six explainable Phase-1 rules (`S1`–`S6`), preserving `NULL` eligibility. */
export function buildServingRules(row: WalletServingRow): TraceRule[] {
  const minPassthrough = toNum(row.min_passthrough_sec_usdt);
  const inOutRatio = toNum(row.in_out_vol_ratio_usdt);
  const burstRatio = toNum(row.burst_ratio_usdt);
  const lifetimeDays = toNum(row.tx_lifetime_days);
  const inDeg = toNum(row.in_degree_usdt);
  const outDeg = toNum(row.out_degree_usdt);
  const amountCv = toNum(row.amount_cv_usdt);
  const jaccard = toNum(row.jaccard_index);
  const s5Score = toNum(row.s5_score);
  const cvDeltaT = toNum(row.cv_delta_t_all);

  const s1Parts: string[] = [];
  if (minPassthrough !== null) {
    s1Parts.push(`min hold ${formatDurationSeconds(minPassthrough)}`);
  }
  if (inOutRatio !== null) {
    s1Parts.push(`in/out ${inOutRatio.toFixed(2)}`);
  }

  const s2Parts: string[] = [];
  if (burstRatio !== null) {
    s2Parts.push(`burst ${(burstRatio * 100).toFixed(1)}%`);
  }
  if (lifetimeDays !== null) {
    s2Parts.push(`lifetime ${lifetimeDays.toFixed(1)}d`);
  }

  const s3Parts: string[] = [];
  if (inDeg !== null || outDeg !== null) {
    s3Parts.push(`in ${inDeg ?? 0} / out ${outDeg ?? 0}`);
  }
  if (amountCv !== null) {
    s3Parts.push(`amount CV ${amountCv.toFixed(2)}`);
  }
  if (row.s3_pass === null) {
    s3Parts.push('pending 1.5h batch');
  }

  const s5Parts: string[] = [];
  if (s5Score !== null) {
    s5Parts.push(`score ${s5Score.toFixed(2)}`);
  }
  if (row.min_hop_level !== null && row.min_hop_level !== undefined) {
    s5Parts.push(`min hop ${row.min_hop_level}`);
  }
  if (row.seed_count > 0) {
    s5Parts.push(`${row.seed_count} seed${row.seed_count === 1 ? '' : 's'}`);
  }

  return [
    {
      code: 'S1',
      triggered: row.s1_pass ?? null,
      summary: 'Pass-through speed (short hold + high outflow ratio)',
      metric: s1Parts.length > 0 ? s1Parts.join(' · ') : null,
    },
    {
      code: 'S2',
      triggered: row.s2_pass ?? null,
      summary: 'Temporal burstiness & short wallet lifetime',
      metric: s2Parts.length > 0 ? s2Parts.join(' · ') : null,
    },
    {
      code: 'S3',
      triggered: row.s3_pass ?? null,
      summary: 'Topology: spraying & funneling (1.5h window)',
      metric: s3Parts.length > 0 ? s3Parts.join(' · ') : null,
    },
    {
      code: 'S4',
      triggered: row.s4_pass ?? null,
      summary: 'TRON TRX gas vs. USDT counterpart overlap (Jaccard)',
      metric: jaccard !== null ? `Jaccard ${jaccard.toFixed(3)}` : null,
    },
    {
      code: 'S5',
      triggered: s5Score === null ? null : s5Score > 0,
      summary: 'Network hop proximity to blacklisted illicit seed',
      metric: s5Parts.length > 0 ? s5Parts.join(' · ') : null,
    },
    {
      code: 'S6',
      triggered: row.s6_pass ?? null,
      summary: 'Inter-arrival time consistency (automated cadence)',
      metric: cvDeltaT !== null ? `CV(Δt) ${cvDeltaT.toFixed(2)}` : null,
    },
  ];
}

/**
 * Unseen wallet response when an address is absent from `wallet_serving`.
 * Enforces Rule #4: never fill missing features with `0` or claim "low risk".
 */
export function unseenServingScreening(): ServingScreeningOutcome {
  return {
    score: null,
    band: null,
    confidence: null,
    labelTier: null,
    decisionStatus: null,
    walletClass: null,
    flags: ['Address not in static snapshot'],
    rules: [
      {
        code: 'S1',
        triggered: null,
        summary: 'Pass-through speed (short hold + high outflow ratio)',
        metric: null,
      },
      {
        code: 'S2',
        triggered: null,
        summary: 'Temporal burstiness & short wallet lifetime',
        metric: null,
      },
      {
        code: 'S3',
        triggered: null,
        summary: 'Topology: spraying & funneling (1.5h window)',
        metric: null,
      },
      {
        code: 'S4',
        triggered: null,
        summary: 'TRON TRX gas vs. USDT counterpart overlap (Jaccard)',
        metric: null,
      },
      {
        code: 'S5',
        triggered: null,
        summary: 'Network hop proximity to blacklisted illicit seed',
        metric: null,
      },
      {
        code: 'S6',
        triggered: null,
        summary: 'Inter-arrival time consistency (automated cadence)',
        metric: null,
      },
    ],
    inSnapshot: false,
    simulated: false,
    servingSummary: null,
    lastAnalysed: null,
  };
}

/**
 * Convert one `wallet_serving` row into an explainable screening outcome.
 */
export function mapServingRowToScreening(
  row: WalletServingRow,
): ServingScreeningOutcome {
  const walletClass = normalizeCohort(row.wallet_class);
  const totalTxCount = Math.max(0, Math.trunc(toNum(row.total_tx_count) ?? 0));
  const usdtTxCount = Math.max(0, Math.trunc(toNum(row.usdt_tx_count) ?? 0));
  const trxTxCountExcl4444 = Math.max(
    0,
    Math.trunc(toNum(row.trx_tx_count_excl_4444) ?? 0),
  );
  const usdtVolume = toNum(row.usdt_volume);
  const txLifetimeDays = toNum(row.tx_lifetime_days);
  const s5Score = toNum(row.s5_score);
  const rawRiskScore = toNum(row.risk_score);
  const riskScore =
    rawRiskScore === null ? null : Math.min(1, Math.max(0, rawRiskScore));
  const blacklistedUtc = toIso(row.blacklisted_utc);
  const updatedAt = toIso(row.updated_at);

  const rules = buildServingRules(row);
  const behavioralTriggered = rules.filter(
    (rule) => rule.code !== 'S5' && rule.triggered === true,
  );
  const insufficientActivity = totalTxCount <= 1;

  // Cohort + rule + S5 banding. Enforces Rule #1 (`unlabeled` is NEVER `low`/safe)
  // and Rule #4 (`0–1 tx` wallets without illicit/seed designation remain unscored/ineligible).
  let band: WalletBand | null;
  let confidence: WalletConfidence | null;
  let labelTier: LabelTier | null;
  let decisionStatus: DecisionStatus | null;

  if (walletClass === 'illicit' || blacklistedUtc !== null) {
    band = 'high';
    confidence = 'high';
    labelTier = 'tier_1';
    decisionStatus = 'flagged';
  } else if (walletClass === 'suspicious') {
    const strongProximity = (s5Score ?? 0) >= 10 || ((s5Score ?? 0) >= 5 && behavioralTriggered.length >= 1);
    band = strongProximity ? 'high' : 'moderate';
    confidence = strongProximity ? 'high' : 'medium';
    labelTier = 'tier_2';
    decisionStatus = strongProximity ? 'flagged' : 'open';
  } else if (walletClass === 'unlabeled') {
    // Rule #1: Never display `unlabeled` as `licit` or "safe" (`low`).
    band = behavioralTriggered.length >= 2 ? 'moderate' : null;
    confidence = 'low';
    labelTier = 'tier_3';
    decisionStatus = 'open';
  } else {
    // `licit`
    if (insufficientActivity) {
      band = null;
      confidence = 'low';
      labelTier = null;
      decisionStatus = 'open';
    } else if (behavioralTriggered.length >= 2) {
      band = 'moderate';
      confidence = 'medium';
      labelTier = 'tier_3';
      decisionStatus = 'open';
    } else {
      band = 'low';
      confidence = totalTxCount >= 5 ? 'high' : 'medium';
      labelTier = null;
      decisionStatus = 'cleared';
    }
  }

  const flags: string[] = [];
  if (walletClass === 'illicit') {
    flags.push(
      blacklistedUtc
        ? `Confirmed illicit cohort (blacklisted ${blacklistedUtc.slice(0, 10)})`
        : 'Confirmed illicit cohort (Tier 1)',
    );
  } else if (walletClass === 'suspicious') {
    const hopText =
      row.min_hop_level !== null && row.min_hop_level !== undefined
        ? `${row.min_hop_level}-hop exposure`
        : 'hop-linked exposure';
    flags.push(
      `Suspicious cohort: ${hopText} to ${Math.max(1, row.seed_count)} blacklisted seed(s)`,
    );
  } else if (walletClass === 'unlabeled') {
    flags.push('Unlabeled cohort (unverified / provisional — not confirmed licit)');
  }

  if (insufficientActivity) {
    flags.push('Insufficient data / Ineligible (0–1 tx)');
  }

  for (const rule of behavioralTriggered) {
    flags.push(
      rule.metric
        ? `${rule.code} triggered: ${rule.summary} (${rule.metric})`
        : `${rule.code} triggered: ${rule.summary}`,
    );
  }

  const servingSummary: WalletServingSummary = {
    walletClass,
    totalTxCount,
    usdtTxCount,
    trxTxCountExcl4444,
    usdtVolume,
    txLifetimeDays,
    minHopLevel: row.min_hop_level ?? null,
    primarySeedAddress: row.primary_seed_address ?? null,
    seedCount: Math.max(0, Math.trunc(row.seed_count ?? 0)),
    s5Score,
    blacklistedUtc,
    snapshotId: row.snapshot_id,
  };

  return {
    score: insufficientActivity && walletClass !== 'illicit' && (s5Score ?? 0) === 0 ? null : riskScore,
    band,
    confidence,
    labelTier,
    decisionStatus,
    walletClass,
    flags,
    rules,
    inSnapshot: true,
    simulated: false,
    servingSummary,
    lastAnalysed: updatedAt,
  };
}

function intermediaryFromServing(row: WalletServingRow): IntermediaryClass | null {
  if (row.s1_pass === true) return 'pass_through';
  const fanRatio = toNum(row.fan_out_in_ratio_usdt);
  if (fanRatio !== null && fanRatio >= 3) return 'peel_chain';
  const inDeg = toNum(row.in_degree_usdt);
  const outDeg = toNum(row.out_degree_usdt);
  if (inDeg !== null && outDeg !== null && inDeg >= 5 && outDeg <= 2) {
    return 'consolidation';
  }
  return null;
}

function kindFromServing(walletClass: WalletCohort, blacklistedUtc: string | null): TraceNodeKind {
  if (walletClass === 'illicit' || blacklistedUtc !== null) return 'sanctioned';
  if (walletClass === 'suspicious') return 'counterparty';
  if (walletClass === 'unlabeled') return 'unknown';
  return 'counterparty';
}

function labelsFromServing(
  walletClass: WalletCohort,
  blacklistedUtc: string | null,
  seedCount: number,
  minHopLevel: number | null,
): TraceLabel[] {
  if (walletClass === 'illicit' || blacklistedUtc !== null) {
    return [
      {
        tier: 'tier_1',
        source: 'Phase-1 Blacklist Snapshot',
        listedAt: blacklistedUtc,
      },
    ];
  }
  if (walletClass === 'suspicious') {
    const hopNote =
      minHopLevel !== null ? `hop ${minHopLevel}` : 'seed-linked';
    return [
      {
        tier: 'tier_2',
        source: `Seed lineage (${hopNote}, ${Math.max(1, seedCount)} seed${seedCount === 1 ? '' : 's'})`,
        listedAt: null,
      },
    ];
  }
  if (walletClass === 'unlabeled') {
    return [
      {
        tier: 'tier_3',
        source: 'Unlabeled (unverified / provisional)',
        listedAt: null,
      },
    ];
  }
  return [];
}

/**
 * Convert a `wallet_serving` row (or `undefined` if unseen) into a `TraceNodeProfile`
 * consumed by the pure `buildTraceGraph` policy.
 */
export function servingRowToNodeProfile(
  address: string,
  row: WalletServingRow | undefined,
): TraceNodeProfile {
  if (!row) {
    const unseen = unseenServingScreening();
    return {
      kind: 'unknown',
      title: shortLabel(address),
      badge: 'Not in snapshot',
      band: null,
      pLaundering: null,
      confidence: null,
      volumeUsdt: 0,
      intermediary: null,
      walletClass: null,
      totalTxCount: null,
      usdtTxCount: null,
      trxTxCountExcl4444: null,
      txLifetimeDays: null,
      s5Score: null,
      inSnapshot: false,
      labels: [],
      rules: unseen.rules,
    };
  }

  const outcome = mapServingRowToScreening(row);
  const summary = outcome.servingSummary!;
  const badge =
    summary.walletClass === 'unlabeled'
      ? 'Unlabeled'
      : summary.walletClass === 'illicit'
        ? 'Illicit'
        : summary.walletClass === 'suspicious'
          ? 'Suspicious'
          : 'Licit';

  return {
    kind: kindFromServing(summary.walletClass, summary.blacklistedUtc),
    title: shortLabel(address),
    badge,
    band: outcome.band,
    pLaundering: outcome.score,
    confidence: outcome.confidence,
    volumeUsdt: Math.max(0, summary.usdtVolume ?? 0),
    intermediary: intermediaryFromServing(row),
    walletClass: summary.walletClass,
    totalTxCount: summary.totalTxCount,
    usdtTxCount: summary.usdtTxCount,
    trxTxCountExcl4444: summary.trxTxCountExcl4444,
    txLifetimeDays: summary.txLifetimeDays,
    s5Score: summary.s5Score,
    inSnapshot: true,
    labels: labelsFromServing(
      summary.walletClass,
      summary.blacklistedUtc,
      summary.seedCount,
      summary.minHopLevel,
    ),
    rules: outcome.rules,
  };
}
