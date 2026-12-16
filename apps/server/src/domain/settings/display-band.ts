import type { WalletBand } from '@repo/contracts';

/**
 * Pure display-band derivation for per-user thresholds (ADR-0005).
 *
 * Display thresholds never lower a wallet's stored band: a wallet's stored
 * cohort/rule band is a floor, and the higher of the stored band, the
 * score-derived band and any rule-count escalation wins. Rules escalate only.
 *
 * Pure per ADR-0001: no Nest, Drizzle, Effect, clock or I/O imports.
 */
export interface BandThresholds {
  highScoreThreshold: number;
  moderateScoreThreshold: number;
  ruleCountThreshold: number;
}

const BAND_RANK: Record<WalletBand, number> = {
  low: 0,
  moderate: 1,
  high: 2,
};

function maxBand(candidates: readonly (WalletBand | null)[]): WalletBand | null {
  let best: WalletBand | null = null;
  for (const candidate of candidates) {
    if (candidate === null) continue;
    if (best === null || BAND_RANK[candidate] > BAND_RANK[best]) {
      best = candidate;
    }
  }
  return best;
}

export function bandFromScore(
  score: number | null,
  thresholds: {
    highScoreThreshold: number;
    moderateScoreThreshold: number;
  },
): WalletBand | null {
  if (score === null) return null;
  if (score >= thresholds.highScoreThreshold) return 'high';
  if (score >= thresholds.moderateScoreThreshold) return 'moderate';
  return 'low';
}

export function applyDisplayBand(input: {
  storedBand: WalletBand | null;
  score: number | null;
  triggeredRuleCount: number | null | undefined;
  thresholds: BandThresholds;
}): WalletBand | null {
  const { storedBand, score, triggeredRuleCount, thresholds } = input;
  const ruleEscalated: WalletBand | null =
    triggeredRuleCount != null &&
    thresholds.ruleCountThreshold > 0 &&
    triggeredRuleCount >= thresholds.ruleCountThreshold
      ? 'high'
      : null;

  return maxBand([
    storedBand,
    bandFromScore(score, thresholds),
    ruleEscalated,
  ]);
}
