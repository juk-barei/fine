import { describe, expect, it, vi } from 'vitest';
import { Effect } from 'effect';
import { Param, type SQL } from 'drizzle-orm';
import {
  walletDossierSchema,
  type WalletDetail,
  type WalletTraceGraph,
} from '@repo/contracts';
import { DossiersService } from '../../../../src/modules/dossiers/dossiers.service.ts';
import { DossierPdfUnavailableError } from '../../../../src/modules/dossiers/dossier-pdf.ts';
import {
  makeFakeDb,
  runEffect,
  runEffectResult,
} from '../../../support/effect-test.ts';

const ADDRESS =
  'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
const OTHER_ADDRESS =
  'TJRabPrwbZy45sbavfcjinPJC18kjpRTv8';
const TX_HASH = 'a'.repeat(64);

function boundParams(query: SQL): unknown[] {
  const collect = (chunks: readonly unknown[]): unknown[] =>
    chunks.flatMap((chunk) => {
      if (chunk instanceof Param) return [(chunk as Param).value];
      if (typeof chunk === 'string' || typeof chunk === 'number') {
        return [chunk];
      }
      const nested = (chunk as { queryChunks?: unknown } | null)?.queryChunks;
      if (Array.isArray(nested)) return collect(nested);
      return [];
    });
  return collect(query.queryChunks);
}

function detailFor(address: string): WalletDetail {
  return {
    wallet: {
      address,
      score: 0.75,
      band: 'high',
      confidence: 'medium',
      labelTier: 'tier_1',
      decisionStatus: 'open',
      walletClass: 'suspicious',
      lastAnalysed: '2026-12-01T00:00:00.000Z',
    },
    flags: ['flagged by test'],
    simulated: false,
    rules: [
      {
        code: 'S1',
        triggered: true,
        summary: 'Direct exposure',
        metric: '1 hop',
      },
    ],
    servingSummary: {
      walletClass: 'suspicious',
      totalTxCount: 2,
      usdtTxCount: 2,
      trxTxCountExcl4444: 0,
      usdtVolume: 1000,
      txLifetimeDays: 10,
      minHopLevel: 1,
      primarySeedAddress: null,
      seedCount: 1,
      s5Score: 0.5,
      blacklistedUtc: null,
      snapshotId: 'snap-test',
    },
  };
}

function graphFor(address: string): WalletTraceGraph {
  const counterparty = address === ADDRESS ? OTHER_ADDRESS : ADDRESS;
  return {
    simulated: false,
    nodes: [
      {
        address,
        hop: 0,
        kind: 'subject',
        title: null,
        badge: null,
        band: 'high',
        pLaundering: null,
        confidence: 'medium',
        volumeUsdt: 1000,
        intermediary: null,
        walletClass: 'suspicious',
        labels: [],
        rules: [],
        subject: true,
      },
      {
        address: counterparty,
        hop: 1,
        kind: 'counterparty',
        title: null,
        badge: null,
        band: 'moderate',
        pLaundering: 0.2,
        confidence: 'low',
        volumeUsdt: 500,
        intermediary: 'pass_through',
        walletClass: 'suspicious',
        labels: [],
        rules: [],
        subject: false,
      },
    ],
    edges: [
      {
        id: TX_HASH,
        from: address,
        to: counterparty,
        amountUsdt: 500,
        txHash: TX_HASH,
        timestamp: null,
        hop: 1,
        direction: 'outbound',
      },
    ],
    disclosure: {
      depthRequested: 5,
      depthReached: 1,
      minValueUsdt: 0,
      nodesReturned: 2,
      nodeCap: 500,
      truncated: false,
      coverage: 'complete',
      loadedTransfers: 1,
      reportedTransfers: 1,
      reason: null,
    },
  };
}

function makeWallets() {
  return {
    getByAddress: vi.fn((input: { address: string }) =>
      Effect.succeed(detailFor(input.address)),
    ),
    graph: vi.fn((input: { address: string }) =>
      Effect.succeed(graphFor(input.address)),
    ),
  };
}

describe('DossiersService.dossier', () => {
  it('builds and validates a dossier from wallet, graph and decisions', async () => {
    const db = makeFakeDb();
    const wallets = makeWallets();
    const rows = [
      {
        id: 'd2',
        wallet_address: ADDRESS,
        decision: 'flagged',
        rationale: 'Flagged after review',
        actor_id: 'u2',
        actor_name: 'សុខា',
        actor_email: 'sokha@example.test',
        created_at: new Date('2026-12-01T10:00:00.000Z'),
      },
      {
        id: 'd1',
        wallet_address: ADDRESS,
        decision: 'cleared',
        rationale: 'Cleared after review',
        actor_id: 'u1',
        actor_name: null,
        actor_email: null,
        created_at: '2026-11-20T09:00:00.000Z',
      },
    ];
    db.execute.mockResolvedValueOnce({ rows });
    const service = new DossiersService(db as never, wallets as never);

    const dossier = await runEffect(service.dossier({ address: ADDRESS }));

    expect(walletDossierSchema.safeParse(dossier).success).toBe(true);
    expect(wallets.getByAddress).toHaveBeenCalledWith({ address: ADDRESS });
    expect(wallets.graph).toHaveBeenCalledWith({ address: ADDRESS });
    expect(db.execute).toHaveBeenCalledTimes(1);
    expect(dossier.address).toBe(ADDRESS);
    expect(dossier.snapshotId).toBe('snap-test');
    expect(dossier.modelVersion).toBe('phase-1:snap-test');
    expect(dossier.decisions).toHaveLength(2);
    expect(dossier.latestDecision).toMatchObject({
      id: 'd2',
      decision: 'flagged',
      actorName: 'សុខា',
      actorEmail: 'sokha@example.test',
      createdAt: '2026-12-01T10:00:00.000Z',
    });
    expect(dossier.decisions[1]).toMatchObject({
      id: 'd1',
      actorName: null,
      actorEmail: null,
      createdAt: '2026-11-20T09:00:00.000Z',
    });
  });

  it('fails NOT_FOUND when the wallet has not been screened', async () => {
    const db = makeFakeDb();
    const wallets = {
      getByAddress: vi.fn(() => Effect.succeed(null)),
      graph: vi.fn(),
    };
    const service = new DossiersService(db as never, wallets as never);

    const outcome = await runEffectResult(
      service.dossier({ address: ADDRESS }),
    );

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({
        code: 'NOT_FOUND',
        message: 'Wallet has not been screened',
        statusCode: 404,
      });
    }
    expect(wallets.graph).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('rejects a malformed address before touching wallet or database state', async () => {
    const db = makeFakeDb();
    const wallets = makeWallets();
    const service = new DossiersService(db as never, wallets as never);

    const outcome = await runEffectResult(
      service.dossier({ address: 'not-a-tron-address' }),
    );

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({ code: 'VALIDATION_ERROR' });
    }
    expect(wallets.getByAddress).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });
});

describe('DossiersService.html and pdf', () => {
  it('renders printable HTML through the dossier pipeline', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({ rows: [] });
    const wallets = makeWallets();
    const service = new DossiersService(db as never, wallets as never);

    const html = await runEffect(service.html({ address: ADDRESS }));

    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('FINE Wallet Dossier');
    expect(html).toContain(ADDRESS);
  });

  it('renders PDF through the injected renderer', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({ rows: [] });
    const wallets = makeWallets();
    const renderer = vi.fn(async (_html: string) => Buffer.from('%PDF-test'));
    const service = new DossiersService(
      db as never,
      wallets as never,
      renderer,
    );

    const pdf = await runEffect(service.pdf({ address: ADDRESS }));

    expect(pdf.toString('utf8')).toBe('%PDF-test');
    expect(renderer).toHaveBeenCalledTimes(1);
    expect(renderer.mock.calls[0][0]).toContain(ADDRESS);
  });

  it('maps an unavailable PDF renderer to UPSTREAM_UNAVAILABLE (503)', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({ rows: [] });
    const wallets = makeWallets();
    const renderer = vi.fn(async () => {
      throw new DossierPdfUnavailableError();
    });
    const service = new DossiersService(
      db as never,
      wallets as never,
      renderer,
    );

    const outcome = await runEffectResult(service.pdf({ address: ADDRESS }));

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'PDF renderer is not available',
        statusCode: 503,
      });
    }
  });
});

describe('DossiersService.archive', () => {
  it('fails NO_DATA when no wallet matches the filter', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({ rows: [] });
    const wallets = makeWallets();
    const renderer = vi.fn(async () => Buffer.from('unused'));
    const service = new DossiersService(
      db as never,
      wallets as never,
      renderer,
    );

    const outcome = await runEffectResult(service.archive('flagged'));

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({
        code: 'NO_DATA',
        message: 'No wallets match this filter',
        statusCode: 404,
      });
    }
    const [query] = db.execute.mock.calls[0];
    expect(boundParams(query as SQL)).toContain('flagged');
    expect(renderer).not.toHaveBeenCalled();
  });

  it('rejects an invalid status filter before querying', async () => {
    const db = makeFakeDb();
    const service = new DossiersService(
      db as never,
      makeWallets() as never,
    );

    const outcome = await runEffectResult(service.archive('bogus'));

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({ code: 'VALIDATION_ERROR' });
    }
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('builds a stable ZIP with one PDF per matching wallet', async () => {
    const db = makeFakeDb();
    db.execute
      .mockResolvedValueOnce({
        rows: [{ address: ADDRESS }, { address: OTHER_ADDRESS }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const wallets = makeWallets();
    const renderer = vi.fn(async (_html: string) =>
      Buffer.from('rendered-pdf'),
    );
    const service = new DossiersService(
      db as never,
      wallets as never,
      renderer,
    );

    const archive = await runEffect(service.archive(null));

    expect(archive.readUInt32LE(0)).toBe(0x04034b50);
    const firstIndex = archive.indexOf(
      Buffer.from(`${ADDRESS}.pdf`, 'utf8'),
    );
    const secondIndex = archive.indexOf(
      Buffer.from(`${OTHER_ADDRESS}.pdf`, 'utf8'),
    );
    expect(firstIndex).toBeGreaterThan(-1);
    expect(secondIndex).toBeGreaterThan(firstIndex);
    expect(renderer).toHaveBeenCalledTimes(2);
    expect(renderer.mock.calls[0][0]).toContain(ADDRESS);
    expect(renderer.mock.calls[1][0]).toContain(OTHER_ADDRESS);
    const eocd = archive.length - 22;
    expect(archive.readUInt32LE(eocd)).toBe(0x06054b50);
    expect(archive.readUInt16LE(eocd + 10)).toBe(2);
  });

  it('fails the whole archive when any PDF renderer is unavailable', async () => {
    const db = makeFakeDb();
    db.execute
      .mockResolvedValueOnce({
        rows: [{ address: ADDRESS }, { address: OTHER_ADDRESS }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    const wallets = makeWallets();
    let renderCount = 0;
    const renderer = vi.fn(async (_html: string) => {
      renderCount += 1;
      if (renderCount === 2) throw new DossierPdfUnavailableError();
      return Buffer.from('first');
    });
    const service = new DossiersService(
      db as never,
      wallets as never,
      renderer,
    );

    const outcome = await runEffectResult(service.archive(null));

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({
        code: 'UPSTREAM_UNAVAILABLE',
        message: 'PDF renderer is not available',
        statusCode: 503,
      });
    }
  });
});
