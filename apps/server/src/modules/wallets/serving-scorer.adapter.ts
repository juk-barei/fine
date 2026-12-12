import { Injectable } from '@nestjs/common';
import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import { InjectDrizzle } from '@nest-native/drizzle';
import { extractRows } from '../../common/db.ts';
import type { AppDatabase } from '../../database.ts';
import { DbFailure, tryDb } from '../../common/effect/index.ts';
import { screenAddress } from '../../domain/screening/screening.ts';
import {
  mapServingRowToScreening,
  unseenServingScreening,
  type ServingScreeningOutcome,
  type WalletServingRow,
} from '../../domain/screening/serving-screening.ts';
import {
  resolveWalletDataSourceMode,
  type WalletScorer,
  type WalletScorerOutcome,
  type WalletServingEnricher,
} from './scoring.ts';

export const WALLET_SERVING_COLUMNS = sql`
  address, wallet_class, min_hop_level, primary_seed_address, seed_count,
  blacklisted_utc, total_tx_count, usdt_tx_count, trx_tx_count_excl_4444,
  usdt_volume, tx_lifetime_days, min_passthrough_sec_usdt,
  in_out_vol_ratio_usdt, burst_ratio_usdt, burst_ratio_usdt_any,
  in_degree_usdt, out_degree_usdt, fan_out_in_ratio_usdt, amount_cv_usdt,
  jaccard_index, cv_delta_t_all, s1_pass, s2_pass, s3_pass, s4_pass,
  s5_score, s6_pass, risk_score, snapshot_id, updated_at
`;

/**
 * Checks whether the Option B `wallet_serving` table is populated in PostgreSQL.
 * Treats undefined table (`42P01`) as not yet loaded so `auto` mode degrades cleanly.
 */
export function checkServingTableReady(
  db: AppDatabase,
): Effect.Effect<boolean, never> {
  return Effect.tryPromise({
    try: async () => {
      const result = await db.execute(
        sql`select exists(select 1 from wallet_serving limit 1) as ready`,
      );
      const rows = extractRows<{ ready: boolean }>(result);
      return rows[0]?.ready === true;
    },
    catch: () => false,
  }).pipe(Effect.catch(() => Effect.succeed(false)));
}

/**
 * Option B PostgreSQL scorer backed by `wallet_serving` (`< 5 ms` PK lookup).
 *
 * Respects `WALLET_DATA_SOURCE`:
 *  - `serving`: always reads `wallet_serving` (returns unseen-wallet notice on 404).
 *  - `mock`: always uses the deterministic synthetic scorer.
 *  - `auto` (default): uses `wallet_serving` once loaded in PostgreSQL, otherwise
 *    falls back to the deterministic mock scorer.
 */
@Injectable()
export class ServingWalletScorer implements WalletScorer, WalletServingEnricher {
  private cachedReady: boolean | null = null;

  constructor(@InjectDrizzle() private readonly db: AppDatabase) {}

  private isServingActive(): Effect.Effect<boolean, never> {
    const mode = resolveWalletDataSourceMode();
    if (mode === 'mock') return Effect.succeed(false);
    if (mode === 'serving') return Effect.succeed(true);
    if (this.cachedReady === true) return Effect.succeed(true);

    return checkServingTableReady(this.db).pipe(
      Effect.tap((ready) =>
        Effect.sync(() => {
          if (ready) this.cachedReady = true;
        }),
      ),
    );
  }

  private queryServingRow(
    address: string,
  ): Effect.Effect<WalletServingRow | null, DbFailure> {
    return tryDb(() =>
      this.db.execute(sql`
        select ${WALLET_SERVING_COLUMNS}
        from wallet_serving
        where address = ${address}
        limit 1
      `),
    ).pipe(
      Effect.map((result) => extractRows<WalletServingRow>(result)[0] ?? null),
    );
  }

  screen(address: string): Effect.Effect<WalletScorerOutcome, DbFailure> {
    const self = this;
    return Effect.gen(function* () {
      const active = yield* self.isServingActive();
      if (!active) {
        return screenAddress(address);
      }

      const row = yield* self.queryServingRow(address);
      return row ? mapServingRowToScreening(row) : unseenServingScreening();
    });
  }

  lookup(
    address: string,
  ): Effect.Effect<ServingScreeningOutcome | null, DbFailure> {
    const self = this;
    return Effect.gen(function* () {
      const active = yield* self.isServingActive();
      if (!active) {
        return null;
      }

      const row = yield* self.queryServingRow(address);
      return row ? mapServingRowToScreening(row) : unseenServingScreening();
    });
  }
}
