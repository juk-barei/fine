import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nest-native/drizzle';
import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  adminIndexStatsSchema,
  adminMetricsSchema,
  type AdminIndexStats,
  type AdminMetrics,
} from '@repo/contracts';
import { extractRows } from '../../common/db.ts';
import type { AppDatabase } from '../../database.ts';
import {
  DbFailure,
  parse,
  tryDb,
  withResilience,
} from '../../common/effect/index.ts';
import type { DomainError } from '../../domain/shared/errors.ts';

type AdminError = DomainError | DbFailure;

type IngestionRunRow = {
  id: string;
  source: string;
  status: string;
  rows_ingested: number | string;
  duration_ms: number | string | null;
  started_at: Date | string;
  finished_at: Date | string | null;
};

type LatencyRow = {
  sample_count: number | string | null;
  p50_ms: number | string | null;
  p95_ms: number | string | null;
};

type DbQueryStatRow = {
  label: string;
  query_count: number | string;
  max_duration_ms: number | string;
  avg_duration_ms: number | string;
};

type ModelRunRow = {
  id: string;
  model_version: string;
  wallet_count: number | string;
  duration_ms: number | string;
  started_at: Date | string;
};

type SourceRotationRow = {
  id: string;
  from_source: string;
  to_source: string;
  reason: string;
  occurred_at: Date | string;
};

type IndexStatsRow = {
  wallet_count: number | string;
  hop_count: number | string;
  snapshot_id: string | null;
  recorded_at: Date | string;
};

type IndexSnapshotRow = {
  wallet_count: number | string;
  hop_count: number | string;
  snapshot_id: string | null;
};

type IndexStatsInsertedRow = {
  wallet_count: number | string;
  hop_count: number | string;
  snapshot_id: string | null;
  recorded_at: Date | string;
};

function toIso(value: Date | string): string {
  return value instanceof Date
    ? value.toISOString()
    : new Date(value).toISOString();
}

function toNumber(value: number | string | null | undefined): number {
  return value === null || value === undefined ? 0 : Number(value);
}

@Injectable()
export class AdminService {
  constructor(@InjectDrizzle() private readonly db: AppDatabase) {}

  metrics(): Effect.Effect<AdminMetrics, AdminError> {
    const self = this;
    return withResilience(
      Effect.gen(function* () {
        const ingestionRows = extractRows<IngestionRunRow>(
          yield* tryDb(
            () =>
              self.db.execute(sql`
                select id, source, status, rows_ingested, duration_ms,
                       started_at, finished_at
                from ingestion_runs
                order by started_at desc
                limit 50
              `),
            'admin.metrics.ingestion_runs',
          ),
        );

        const latencyRows = extractRows<LatencyRow>(
          yield* tryDb(
            () =>
              self.db.execute(sql`
                select
                  count(*)::int as sample_count,
                  coalesce(percentile_cont(0.5) within group (order by duration_ms), 0) as p50_ms,
                  coalesce(percentile_cont(0.95) within group (order by duration_ms), 0) as p95_ms
                from api_request_samples
                where recorded_at >= now() - interval '24 hours'
              `),
            'admin.metrics.latency',
          ),
        );

        const dbQueryRows = extractRows<DbQueryStatRow>(
          yield* tryDb(
            () =>
              self.db.execute(sql`
                select label,
                       count(*)::int as query_count,
                       max(duration_ms) as max_duration_ms,
                       avg(duration_ms) as avg_duration_ms
                from db_query_samples
                where recorded_at >= now() - interval '24 hours'
                group by label
                order by max_duration_ms desc
                limit 20
              `),
            'admin.metrics.db_query_stats',
          ),
        );

        const modelRows = extractRows<ModelRunRow>(
          yield* tryDb(
            () =>
              self.db.execute(sql`
                select id, model_version, wallet_count, duration_ms, started_at
                from model_scoring_runs
                order by started_at desc
                limit 20
              `),
            'admin.metrics.model_scoring_runs',
          ),
        );

        const rotationRows = extractRows<SourceRotationRow>(
          yield* tryDb(
            () =>
              self.db.execute(sql`
                select id, from_source, to_source, reason, occurred_at
                from source_rotation_events
                order by occurred_at desc
                limit 50
              `),
            'admin.metrics.source_rotation_events',
          ),
        );

        const indexRows = extractRows<IndexStatsRow>(
          yield* tryDb(
            () =>
              self.db.execute(sql`
                select wallet_count, hop_count, snapshot_id, recorded_at
                from index_stats
                order by recorded_at desc
                limit 1
              `),
            'admin.metrics.index_stats',
          ),
        );

        const latencyRow = latencyRows[0];
        const indexRow = indexRows[0];

        const payload = {
          ingestionRuns: ingestionRows.map((row) => ({
            id: row.id,
            source: row.source,
            status: row.status,
            rows: toNumber(row.rows_ingested),
            durationMs:
              row.duration_ms === null ? null : toNumber(row.duration_ms),
            startedAt: toIso(row.started_at),
            finishedAt:
              row.finished_at === null ? null : toIso(row.finished_at),
          })),
          latency: latencyRow
            ? {
                p50Ms: toNumber(latencyRow.p50_ms),
                p95Ms: toNumber(latencyRow.p95_ms),
                sampleCount: toNumber(latencyRow.sample_count),
              }
            : { p50Ms: 0, p95Ms: 0, sampleCount: 0 },
          dbQueryStats: dbQueryRows.map((row) => ({
            label: row.label,
            queryCount: toNumber(row.query_count),
            maxDurationMs: toNumber(row.max_duration_ms),
            avgDurationMs: toNumber(row.avg_duration_ms),
          })),
          modelRuns: modelRows.map((row) => ({
            id: row.id,
            modelVersion: row.model_version,
            walletCount: toNumber(row.wallet_count),
            durationMs: toNumber(row.duration_ms),
            startedAt: toIso(row.started_at),
          })),
          sourceRotations: rotationRows.map((row) => ({
            id: row.id,
            fromSource: row.from_source,
            toSource: row.to_source,
            reason: row.reason,
            occurredAt: toIso(row.occurred_at),
          })),
          index: indexRow
            ? {
                walletCount: toNumber(indexRow.wallet_count),
                hopCount: toNumber(indexRow.hop_count),
                snapshotId: indexRow.snapshot_id,
                updatedAt: toIso(indexRow.recorded_at),
              }
            : {
                walletCount: 0,
                hopCount: 0,
                snapshotId: null,
                updatedAt: null,
              },
        };

        return yield* parse(adminMetricsSchema, payload);
      }),
      { idempotent: true },
    );
  }

  refreshIndexStats(): Effect.Effect<AdminIndexStats, AdminError> {
    const self = this;
    return Effect.gen(function* () {
      const snapshotRows = extractRows<IndexSnapshotRow>(
        yield* tryDb(
          () =>
            self.db.execute(sql`
              select
                (select count(*)::int from wallet_serving) as wallet_count,
                (select count(*)::int from wallet_hop_serving) as hop_count,
                (select snapshot_id from wallet_serving limit 1) as snapshot_id
            `),
          'admin.refresh_index_stats.snapshot',
        ),
      );

      const snapshot = snapshotRows[0];
      if (!snapshot) {
        return yield* Effect.fail(
          new DbFailure({
            sqlState: undefined,
            detail: 'index stats snapshot query returned no row',
            cause: undefined,
          }),
        );
      }

      const insertedRows = extractRows<IndexStatsInsertedRow>(
        yield* tryDb(
          () =>
            self.db.execute(sql`
              insert into index_stats (id, wallet_count, hop_count, snapshot_id)
              values (
                ${randomUUID()},
                ${toNumber(snapshot.wallet_count)},
                ${toNumber(snapshot.hop_count)},
                ${snapshot.snapshot_id}
              )
              returning wallet_count, hop_count, snapshot_id, recorded_at
            `),
          'admin.refresh_index_stats.insert',
        ),
      );

      const inserted = insertedRows[0];
      if (!inserted) {
        return yield* Effect.fail(
          new DbFailure({
            sqlState: undefined,
            detail: 'index stats insert returned no row',
            cause: undefined,
          }),
        );
      }

      return yield* parse(adminIndexStatsSchema, {
        walletCount: toNumber(inserted.wallet_count),
        hopCount: toNumber(inserted.hop_count),
        snapshotId: inserted.snapshot_id,
        updatedAt: toIso(inserted.recorded_at),
      });
    });
  }
}
