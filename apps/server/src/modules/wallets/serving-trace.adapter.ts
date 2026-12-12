import { Injectable } from '@nestjs/common';
import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import { InjectDrizzle } from '@nest-native/drizzle';
import { extractRows } from '../../common/db.ts';
import type { AppDatabase } from '../../database.ts';
import { DbFailure, tryDb } from '../../common/effect/index.ts';
import {
  servingRowToNodeProfile,
  type WalletServingRow,
} from '../../domain/screening/serving-screening.ts';
import type {
  TraceNeighbourhood,
  TraceTransfer,
} from '../../domain/trace/trace-graph.ts';
import { mockTraceNeighbourhood } from './wallets.mock.ts';
import {
  resolveWalletDataSourceMode,
  type TraceSource,
} from './scoring.ts';
import {
  checkServingTableReady,
  WALLET_SERVING_COLUMNS,
} from './serving-scorer.adapter.ts';

interface WalletHopServingRow {
  wallet_address: string;
  seed_address: string;
  parent_address: string | null;
  via_tx_hash: string | null;
  hop_level: number;
  direction: string | null;
  via_tx_status: string | null;
}

const MAX_FRONTIER_PER_HOP = 250;
const MAX_EDGES_PER_BRANCH = 350;
const MAX_TOTAL_TRANSFERS = 2_000;
const TX_HASH_HEX = /^[0-9a-f]{64}$/;
const TRON_ADDRESS = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

function normalizeTxHash(raw: string | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().replace(/^0x/, '');
  return TX_HASH_HEX.test(cleaned) ? cleaned : null;
}

function isValidTronAddress(raw: string | null | undefined): raw is string {
  return typeof raw === 'string' && TRON_ADDRESS.test(raw.trim());
}

/**
 * Checks whether `wallet_hop_serving` is populated alongside `wallet_serving`.
 */
function checkHopTableReady(db: AppDatabase): Effect.Effect<boolean, never> {
  return Effect.tryPromise({
    try: async () => {
      const result = await db.execute(
        sql`select exists(select 1 from wallet_hop_serving limit 1) as ready`,
      );
      const rows = extractRows<{ ready: boolean }>(result);
      return rows[0]?.ready === true;
    },
    catch: () => false,
  }).pipe(Effect.catch(() => Effect.succeed(false)));
}

/**
 * Option B trace source backed by `wallet_hop_serving` + `wallet_serving`.
 *
 * Performs an iterative, bounded BFS up to `depth` (`1..5`) expanding outward
 * from the opened wallet over both `idx_hop_wallet` and `idx_hop_parent`, then
 * batch-fetches `wallet_serving` profiles in one PK lookup so `buildTraceGraph`
 * runs its exact pure policy on real Phase-1 snapshot data (`simulated: false`).
 */
@Injectable()
export class ServingTraceSource implements TraceSource {
  private cachedReady: boolean | null = null;

  constructor(@InjectDrizzle() private readonly db: AppDatabase) {}

  private isHopServingActive(): Effect.Effect<boolean, never> {
    const mode = resolveWalletDataSourceMode();
    if (mode === 'mock') return Effect.succeed(false);
    if (mode === 'serving') return Effect.succeed(true);
    if (this.cachedReady === true) return Effect.succeed(true);

    const self = this;
    return Effect.gen(function* () {
      const [walletsReady, hopsReady] = yield* Effect.all([
        checkServingTableReady(self.db),
        checkHopTableReady(self.db),
      ]);
      const ready = walletsReady && hopsReady;
      if (ready) self.cachedReady = true;
      return ready;
    });
  }

  loadNeighbourhood(
    address: string,
    depth: number,
  ): Effect.Effect<TraceNeighbourhood, DbFailure> {
    const self = this;
    return Effect.gen(function* () {
      const active = yield* self.isHopServingActive();
      if (!active) {
        return mockTraceNeighbourhood(address, depth);
      }

      const visited = new Set<string>([address]);
      const discovered = new Set<string>([address]);
      const transfers: TraceTransfer[] = [];
      const seenEdges = new Set<string>();
      let frontier: string[] = [address];

      for (let step = 0; step < depth; step += 1) {
        if (frontier.length === 0 || transfers.length >= MAX_TOTAL_TRANSFERS) {
          break;
        }

        const batch = frontier.slice(0, MAX_FRONTIER_PER_HOP);
        const remaining = MAX_TOTAL_TRANSFERS - transfers.length;
        const branchLimit = Math.min(
          MAX_EDGES_PER_BRANCH,
          Math.max(1, Math.ceil(remaining / 2)),
        );
        const inList = sql.join(
          batch.map((addr) => sql`${addr}`),
          sql`, `,
        );

        const hopRows = extractRows<WalletHopServingRow>(
          yield* tryDb(() =>
            self.db.execute(sql`
              (
                select wallet_address, seed_address, parent_address,
                       via_tx_hash, hop_level, direction, via_tx_status
                from wallet_hop_serving
                where wallet_address in (${inList})
                limit ${branchLimit}
              )
              union all
              (
                select wallet_address, seed_address, parent_address,
                       via_tx_hash, hop_level, direction, via_tx_status
                from wallet_hop_serving
                where parent_address in (${inList})
                limit ${branchLimit}
              )
            `),
          ),
        );

        const nextFrontier: string[] = [];
        for (const row of hopRows) {
          if (transfers.length >= MAX_TOTAL_TRANSFERS) break;
          const child = row.wallet_address?.trim();
          const parent = row.parent_address?.trim();
          const txHash = normalizeTxHash(row.via_tx_hash);

          if (!isValidTronAddress(child) || !isValidTronAddress(parent) || !txHash) {
            continue;
          }
          if (child === parent) continue;

          const dir = (row.direction ?? 'FORWARD').toUpperCase();
          const from = dir === 'BACKWARD' ? child : parent;
          const to = dir === 'BACKWARD' ? parent : child;
          const edgeKey = `${txHash}:${from}:${to}`;
          if (seenEdges.has(edgeKey)) continue;
          seenEdges.add(edgeKey);

          transfers.push({
            txHash,
            from,
            to,
            amountUsdt: null,
            timestamp: null,
            txStatus: row.via_tx_status ?? null,
          });

          discovered.add(from);
          discovered.add(to);

          if (!visited.has(from)) {
            visited.add(from);
            nextFrontier.push(from);
          }
          if (!visited.has(to)) {
            visited.add(to);
            nextFrontier.push(to);
          }
        }

        frontier = nextFrontier;
      }

      const addresses = [...discovered];
      const profileRows = new Map<string, WalletServingRow>();

      // Batch PK lookups in chunks of 500 so large neighbourhoods stay fast.
      for (let i = 0; i < addresses.length; i += 500) {
        const chunk = addresses.slice(i, i + 500);
        const chunkList = sql.join(
          chunk.map((addr) => sql`${addr}`),
          sql`, `,
        );
        const rows = extractRows<WalletServingRow>(
          yield* tryDb(() =>
            self.db.execute(sql`
              select ${WALLET_SERVING_COLUMNS}
              from wallet_serving
              where address in (${chunkList})
            `),
          ),
        );
        for (const row of rows) {
          profileRows.set(row.address, row);
        }
      }

      return {
        simulated: false,
        transfers,
        profileOf: (addr: string) =>
          servingRowToNodeProfile(addr, profileRows.get(addr)),
      };
    });
  }
}
