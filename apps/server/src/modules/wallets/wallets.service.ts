import { Inject, Injectable, Optional } from '@nestjs/common';
import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import { InjectDrizzle } from '@nest-native/drizzle';
import {
  walletAddressInputSchema,
  walletGraphInputSchema,
  walletListInputSchema,
  walletTraceGraphSchema,
  type WalletListItem,
  type WalletPage,
  type WalletDetail,
  type WalletScreening,
  type WalletTraceGraph,
} from '@repo/contracts';
import type { ServingScreeningOutcome } from '../../domain/screening/serving-screening.ts';
import { extractRows } from '../../common/db.ts';
import type { AppDatabase } from '../../database.ts';
import {
  DbFailure,
  parse,
  tryDb,
  withResilience,
  type ValidationFailure,
} from '../../common/effect/index.ts';
import { buildTraceGraph } from '../../domain/trace/trace-graph.ts';
import { applyDisplayBand } from '../../domain/settings/display-band.ts';
import {
  loadUserSettings,
  type ResolvedSettings,
} from '../settings/settings.repository.ts';
import { mockTraceNeighbourhood } from './wallets.mock.ts';
import {
  asEffect,
  isServingOutcome,
  TRACE_SOURCE,
  WALLET_SCORER,
  WALLET_SERVING_ENRICHER,
  type TraceSource,
  type WalletScorer,
  type WalletScorerOutcome,
  type WalletServingEnricher,
} from './scoring.ts';

type WalletError = ValidationFailure | DbFailure;

type WalletRow = {
  address: string;
  score: string | null;
  band: string | null;
  confidence: string | null;
  label_tier: string | null;
  decision_status: string | null;
  wallet_class?: string | null;
  simulated?: boolean | null;
  flags: string[] | null;
  last_analysed: Date | string | null;
  triggered_rule_count?: number | string | null;
};

function toWalletListItem(
  row: WalletRow,
  settings: ResolvedSettings | null = null,
): WalletListItem {
  const score = row.score === null ? null : Number(row.score);
  const triggeredRuleCount =
    row.triggered_rule_count === null || row.triggered_rule_count === undefined
      ? null
      : Number(row.triggered_rule_count);
  const storedBand = row.band as WalletListItem['band'];
  const band = settings
    ? applyDisplayBand({
        storedBand,
        score,
        triggeredRuleCount,
        thresholds: settings,
      })
    : storedBand;
  return {
    address: row.address,
    score,
    band,
    confidence: row.confidence as WalletListItem['confidence'],
    labelTier: row.label_tier as WalletListItem['labelTier'],
    decisionStatus: row.decision_status as WalletListItem['decisionStatus'],
    ...(row.wallet_class !== undefined
      ? { walletClass: row.wallet_class as WalletListItem['walletClass'] }
      : {}),
    ...(row.triggered_rule_count !== null &&
    row.triggered_rule_count !== undefined
      ? { triggeredRuleCount }
      : {}),
    // Raw `execute` returns timestamps as strings on this driver; a Drizzle
    // select would hand back a Date. Accept both rather than guess.
    lastAnalysed:
      row.last_analysed === null
        ? null
        : new Date(row.last_analysed).toISOString(),
  };
}

/**
 * The read path's single source of truth: whatever the last screening
 * persisted is exactly what the caller sees, never a fresh re-derivation.
 * Rows scored before the flags column existed read as flagless until the
 * backfill re-scores them.
 */
function toDetail(
  row: WalletRow,
  serving?: ServingScreeningOutcome | null,
): WalletDetail {
  const wallet = toWalletListItem(row);
  const base: WalletDetail = {
    wallet:
      serving && serving.walletClass !== undefined && wallet.walletClass === undefined
        ? { ...wallet, walletClass: serving.walletClass }
        : wallet,
    flags: row.flags ?? [],
    simulated:
      serving !== undefined && serving !== null
        ? false
        : (row.simulated ?? true),
  };

  if (serving) {
    return {
      ...base,
      inSnapshot: serving.inSnapshot,
      rules: [...serving.rules],
      servingSummary: serving.servingSummary,
    };
  }

  return base;
}

/**
 * One screening result as the wire contract presents it. `simulated` reflects
 * the active scorer adapter (`true` for deterministic mock, `false` for the
 * Option B `wallet_serving` snapshot).
 */
function presentScreening(
  address: string,
  screening: WalletScorerOutcome,
  lastAnalysed: string | null,
): WalletScreening {
  if (isServingOutcome(screening)) {
    return {
      wallet: {
        address,
        score: screening.score,
        band: screening.band,
        confidence: screening.confidence,
        labelTier: screening.labelTier,
        decisionStatus: screening.decisionStatus,
        walletClass: screening.walletClass,
        lastAnalysed: screening.lastAnalysed ?? lastAnalysed,
      },
      flags: [...screening.flags],
      simulated: false,
      inSnapshot: screening.inSnapshot,
      rules: [...screening.rules],
      servingSummary: screening.servingSummary,
    };
  }

  return {
    wallet: {
      address,
      score: screening.score,
      band: screening.band,
      confidence: screening.confidence,
      labelTier: screening.labelTier,
      decisionStatus: screening.decisionStatus,
      lastAnalysed,
    },
    flags: [...screening.flags],
    simulated: true,
  };
}

@Injectable()
export class WalletsService {
  constructor(
    @InjectDrizzle() private readonly db: AppDatabase,
    @Inject(WALLET_SCORER) private readonly scorer: WalletScorer,
    @Optional() @Inject(TRACE_SOURCE) private readonly traceSource?: TraceSource,
    @Optional()
    @Inject(WALLET_SERVING_ENRICHER)
    private readonly servingEnricher?: WalletServingEnricher,
  ) {}

  list(
    input: unknown,
    userId?: string | null,
  ): Effect.Effect<WalletPage, WalletError> {
    const self = this;
    return withResilience(
      Effect.gen(function* () {
        const query = yield* parse(walletListInputSchema, input);
        const filter = query.status
          ? sql`where decision_status = ${query.status}`
          : sql`where true`;

        const rows = extractRows<WalletRow>(
          yield* tryDb(() =>
            self.db.execute(sql`
              select address, score, band, confidence, label_tier,
                     decision_status, last_analysed,
                     (select ((ws.s1_pass is true)::int +
                              (ws.s2_pass is true)::int +
                              (ws.s3_pass is true)::int +
                              (ws.s4_pass is true)::int +
                              ((ws.s5_score is not null and ws.s5_score > 0))::int +
                              (ws.s6_pass is true)::int)
                      from wallet_serving ws
                      where ws.address = wallets.address) as triggered_rule_count
              from wallets
              ${filter}
              order by score desc nulls last, address asc
              limit ${query.limit} offset ${query.offset}
            `),
          ),
        );

        const totals = extractRows<{ total: number | string }>(
          yield* tryDb(() =>
            self.db.execute(
              sql`select count(*)::int as total from wallets ${filter}`,
            ),
          ),
        );

        const settings = userId
          ? yield* loadUserSettings(self.db, userId)
          : null;

        return {
          nodes: rows.map((row) => toWalletListItem(row, settings)),
          total: Number(totals[0]?.total ?? 0),
        };
      }),
      { idempotent: true },
    );
  }

  /**
   * Screen one wallet through the scorer port and persist the result whole —
   * flags included — so every later read projects the row and nothing else.
   */
  screen(input: unknown): Effect.Effect<WalletScreening, WalletError> {
    const self = this;
    return withResilience(
      Effect.gen(function* () {
        const { address } = yield* parse(walletAddressInputSchema, input);
        const screening = yield* asEffect(self.scorer.screen(address));
        const serving = isServingOutcome(screening) ? screening : null;

        const rows = extractRows<WalletRow>(
          yield* tryDb(() =>
            self.db.execute(sql`
              insert into wallets
                (address, score, band, confidence, label_tier, decision_status,
                 flags, last_analysed)
              values
                (${address}, ${screening.score}, ${screening.band},
                 ${screening.confidence}, ${screening.labelTier},
                 ${screening.decisionStatus}, ${sql.param([...screening.flags])},
                 now())
              on conflict (address) do update set
                score = excluded.score,
                band = excluded.band,
                confidence = excluded.confidence,
                label_tier = excluded.label_tier,
                decision_status = excluded.decision_status,
                flags = excluded.flags,
                last_analysed = excluded.last_analysed
              returning address, score, band, confidence, label_tier,
                        decision_status, flags, last_analysed
            `),
          ),
        );

        const row = rows[0];
        if (!row) {
          return yield* Effect.fail(
            new DbFailure({
              sqlState: undefined,
              detail: 'screening upsert returned no row',
              cause: undefined,
            }),
          );
        }

        return toDetail(row, serving);
      }),
      { idempotent: true },
    );
  }

  getByAddress(
    input: unknown,
    userId?: string | null,
  ): Effect.Effect<WalletDetail | null, WalletError> {
    const self = this;
    return withResilience(
      Effect.gen(function* () {
        const { address } = yield* parse(walletAddressInputSchema, input);

        const rows = extractRows<WalletRow>(
          yield* tryDb(() =>
            self.db.execute(sql`
              select address, score, band, confidence, label_tier,
                     decision_status, flags, last_analysed
              from wallets
              where address = ${address}
              limit 1
            `),
          ),
        );

        const row = rows[0];
        if (!row) return null;

        const serving = self.servingEnricher
          ? yield* self.servingEnricher.lookup(address)
          : null;

        const detail = toDetail(row, serving);
        if (!userId) return detail;

        const settings = yield* loadUserSettings(self.db, userId);
        const triggeredRuleCount = serving
          ? serving.rules.filter((rule) => rule.triggered === true).length
          : (detail.flags ?? []).filter((flag) =>
              /^S[1-6]\striggered:/i.test(flag),
            ).length;
        const band = applyDisplayBand({
          storedBand: detail.wallet.band,
          score: detail.wallet.score,
          triggeredRuleCount,
          thresholds: settings,
        });

        return {
          ...detail,
          wallet: {
            ...detail.wallet,
            band,
            triggeredRuleCount,
          },
        };
      }),
      { idempotent: true },
    );
  }

  /**
   * The landing page's anonymous screening: the scorer's fresh result,
   * presented and forgotten. No row is written — persisting is the signed-in
   * investigator's action, so a later `screen` overwriting the row is the
   * intended outcome, not a disagreement.
   */
  preview(input: unknown): Effect.Effect<WalletScreening, WalletError> {
    const self = this;
    return Effect.gen(function* () {
      const { address } = yield* parse(walletAddressInputSchema, input);
      const screening = yield* asEffect(self.scorer.screen(address));

      return presentScreening(address, screening, new Date().toISOString());
    });
  }

  /**
   * The trace graph is its own query: depth and the minimum transfer value
   * refetch the graph without re-reading the wallet row. The service composes
   * the trace source adapter with the domain trace policy; the payload is
   * parsed against the shared contract before it leaves the service.
   */
  graph(input: unknown): Effect.Effect<WalletTraceGraph, WalletError> {
    const self = this;
    return Effect.gen(function* () {
      const { address, depth, minValueUsdt } = yield* parse(
        walletGraphInputSchema,
        input,
      );

      const neighbourhood = self.traceSource
        ? yield* asEffect(self.traceSource.loadNeighbourhood(address, depth))
        : mockTraceNeighbourhood(address, depth);

      return walletTraceGraphSchema.parse(
        buildTraceGraph({
          address,
          depth,
          minValueUsdt,
          ...neighbourhood,
        }),
      );
    });
  }
}
