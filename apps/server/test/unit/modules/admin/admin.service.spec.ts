import { describe, expect, it, vi } from 'vitest';
import { Effect } from 'effect';
import { AdminService } from '../../../../src/modules/admin/admin.service.ts';
import { AdminResolver } from '../../../../src/modules/admin/admin.resolver.ts';
import { makeFakeDb, runEffect } from '../../../support/effect-test.ts';

function createService() {
  const db = makeFakeDb();
  const service = new AdminService(db as never);
  return { db, service };
}

describe('AdminService.metrics', () => {
  it('maps rows, numeric strings and timestamps to the admin metrics contract', async () => {
    const { db, service } = createService();
    db.execute
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'ing-1',
            source: 'dune',
            status: 'success',
            rows_ingested: '1234',
            duration_ms: '450',
            started_at: '2026-12-15T10:00:00.000Z',
            finished_at: new Date('2026-12-15T10:07:30.000Z'),
          },
          {
            id: 'ing-2',
            source: 'tronscan',
            status: 'running',
            rows_ingested: 0,
            duration_ms: null,
            started_at: new Date('2026-12-15T11:00:00.000Z'),
            finished_at: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          { sample_count: '42', p50_ms: '12.5', p95_ms: '88.75' },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            label: 'wallets.list',
            query_count: '10',
            max_duration_ms: '120.5',
            avg_duration_ms: '30.25',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'model-1',
            model_version: 'v2',
            wallet_count: '9876',
            duration_ms: '1500.5',
            started_at: '2026-12-15T09:00:00.000Z',
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'rot-1',
            from_source: 'dune',
            to_source: 'tronscan',
            reason: 'quota',
            occurred_at: new Date('2026-12-15T08:00:00.000Z'),
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            wallet_count: '9876867',
            hop_count: '6965210',
            snapshot_id: 'snap-1',
            recorded_at: '2026-12-15T07:00:00.000Z',
          },
        ],
      });

    const result = await runEffect(service.metrics());

    expect(db.execute).toHaveBeenCalledTimes(6);
    expect(result).toEqual({
      ingestionRuns: [
        {
          id: 'ing-1',
          source: 'dune',
          status: 'success',
          rows: 1234,
          durationMs: 450,
          startedAt: '2026-12-15T10:00:00.000Z',
          finishedAt: '2026-12-15T10:07:30.000Z',
        },
        {
          id: 'ing-2',
          source: 'tronscan',
          status: 'running',
          rows: 0,
          durationMs: null,
          startedAt: '2026-12-15T11:00:00.000Z',
          finishedAt: null,
        },
      ],
      latency: { p50Ms: 12.5, p95Ms: 88.75, sampleCount: 42 },
      dbQueryStats: [
        {
          label: 'wallets.list',
          queryCount: 10,
          maxDurationMs: 120.5,
          avgDurationMs: 30.25,
        },
      ],
      modelRuns: [
        {
          id: 'model-1',
          modelVersion: 'v2',
          walletCount: 9876,
          durationMs: 1500.5,
          startedAt: '2026-12-15T09:00:00.000Z',
        },
      ],
      sourceRotations: [
        {
          id: 'rot-1',
          fromSource: 'dune',
          toSource: 'tronscan',
          reason: 'quota',
          occurredAt: '2026-12-15T08:00:00.000Z',
        },
      ],
      index: {
        walletCount: 9876867,
        hopCount: 6965210,
        snapshotId: 'snap-1',
        updatedAt: '2026-12-15T07:00:00.000Z',
      },
    });
  });

  it('defaults empty latency and index rows', async () => {
    const { db, service } = createService();
    db.execute
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{ sample_count: 0, p50_ms: '0', p95_ms: '0' }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });

    const result = await runEffect(service.metrics());

    expect(result.ingestionRuns).toEqual([]);
    expect(result.latency).toEqual({ p50Ms: 0, p95Ms: 0, sampleCount: 0 });
    expect(result.dbQueryStats).toEqual([]);
    expect(result.modelRuns).toEqual([]);
    expect(result.sourceRotations).toEqual([]);
    expect(result.index).toEqual({
      walletCount: 0,
      hopCount: 0,
      snapshotId: null,
      updatedAt: null,
    });
  });
});

describe('AdminService.refreshIndexStats', () => {
  it('counts serving tables and returns the persisted snapshot stats', async () => {
    const { db, service } = createService();
    db.execute
      .mockResolvedValueOnce({
        rows: [
          {
            wallet_count: '9876867',
            hop_count: '6965210',
            snapshot_id: null,
          },
        ],
      })
      .mockResolvedValueOnce({
        rows: [
          {
            wallet_count: '9876867',
            hop_count: '6965210',
            snapshot_id: null,
            recorded_at: new Date('2026-12-15T12:30:00.000Z'),
          },
        ],
      });

    const result = await runEffect(service.refreshIndexStats());

    expect(db.execute).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      walletCount: 9876867,
      hopCount: 6965210,
      snapshotId: null,
      updatedAt: '2026-12-15T12:30:00.000Z',
    });
  });
});

describe('AdminResolver', () => {
  it('delegates queries and mutations through runGraphQL', async () => {
    const metrics = {
      ingestionRuns: [],
      latency: { p50Ms: 0, p95Ms: 0, sampleCount: 0 },
      dbQueryStats: [],
      modelRuns: [],
      sourceRotations: [],
      index: { walletCount: 0, hopCount: 0, snapshotId: null, updatedAt: null },
    };
    const stats = {
      walletCount: 1,
      hopCount: 2,
      snapshotId: 'snap',
      updatedAt: '2026-12-15T12:30:00.000Z',
    };
    const service = {
      metrics: vi.fn(() => Effect.succeed(metrics)),
      refreshIndexStats: vi.fn(() => Effect.succeed(stats)),
    };
    const resolver = new AdminResolver(service as never);

    expect(await resolver.adminMetrics()).toEqual(metrics);
    expect(await resolver.refreshIndexStats()).toEqual(stats);
    expect(service.metrics).toHaveBeenCalledTimes(1);
    expect(service.refreshIndexStats).toHaveBeenCalledTimes(1);
  });
});
