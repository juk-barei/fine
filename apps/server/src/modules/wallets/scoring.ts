import { Effect } from 'effect';
import type { DbFailure } from '../../common/effect/index.ts';
import type { Screening } from '../../domain/screening/screening.ts';
import type { ServingScreeningOutcome } from '../../domain/screening/serving-screening.ts';
import type { TraceNeighbourhood } from '../../domain/trace/trace-graph.ts';

export type WalletScorerOutcome = Screening | ServingScreeningOutcome;

export function isServingOutcome(
  outcome: WalletScorerOutcome,
): outcome is ServingScreeningOutcome {
  return 'inSnapshot' in outcome;
}

/**
 * The one-method seam between the imperative shell and the scorer.
 * Supports both synchronous pure scorers (deterministic mock) and Effect-based
 * PostgreSQL scorers (`ServingWalletScorer` backed by `wallet_serving`).
 */
export const WALLET_SCORER = Symbol('WALLET_SCORER');

export interface WalletScorer {
  screen(
    address: string,
  ): WalletScorerOutcome | Effect.Effect<WalletScorerOutcome, DbFailure>;
}

/**
 * Optional read-model enricher so `getByAddress` can attach live `S1`–`S6`
 * rule explanations and summary metrics from `wallet_serving` when present.
 */
export const WALLET_SERVING_ENRICHER = Symbol('WALLET_SERVING_ENRICHER');

export interface WalletServingEnricher {
  lookup(
    address: string,
  ): Effect.Effect<ServingScreeningOutcome | null, DbFailure>;
}

/**
 * The seam between the imperative shell and the trace graph's transfer &
 * profile source (`ServingTraceSource` backed by `wallet_hop_serving` +
 * `wallet_serving`, or the deterministic mock neighbourhood).
 */
export const TRACE_SOURCE = Symbol('TRACE_SOURCE');

export interface TraceSource {
  loadNeighbourhood(
    address: string,
    depth: number,
  ): TraceNeighbourhood | Effect.Effect<TraceNeighbourhood, DbFailure>;
}

export type WalletDataSourceMode = 'serving' | 'mock' | 'auto';

export function resolveWalletDataSourceMode(): WalletDataSourceMode {
  const raw = (process.env.WALLET_DATA_SOURCE ?? 'auto').trim().toLowerCase();
  if (raw === 'serving' || raw === 'mock' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

export function asEffect<A>(
  value: A | Effect.Effect<A, DbFailure>,
): Effect.Effect<A, DbFailure> {
  return Effect.isEffect(value)
    ? (value as Effect.Effect<A, DbFailure>)
    : Effect.succeed(value);
}
