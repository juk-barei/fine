import { afterEach, describe, expect, it } from 'vitest';
import { walletTraceGraphSchema } from '@repo/contracts';
import { buildTraceGraph } from '../../../../src/domain/trace/trace-graph.ts';
import { ServingWalletScorer } from '../../../../src/modules/wallets/serving-scorer.adapter.ts';
import { ServingTraceSource } from '../../../../src/modules/wallets/serving-trace.adapter.ts';
import { isServingOutcome } from '../../../../src/modules/wallets/scoring.ts';
import { makeFakeDb, runEffect } from '../../../support/effect-test.ts';

const SEED = 'TRwNWpLaRVbsLzx2zPdySZ25MFN13HPNV7';
const CHILD = 'TEy5KRCiYiZuUgPGMR3qMkyTkHHHw5WCtP';
const TX_HASH =
  '129a6a1399286bebc5d69264e2e38f29bf4d7e42fd793cf8e3b3711266fbe28f';

const ORIGINAL_SOURCE = process.env.WALLET_DATA_SOURCE;

afterEach(() => {
  if (ORIGINAL_SOURCE === undefined) delete process.env.WALLET_DATA_SOURCE;
  else process.env.WALLET_DATA_SOURCE = ORIGINAL_SOURCE;
});

function servingDbRow(address: string, walletClass: string, volume: number) {
  return {
    address,
    wallet_class: walletClass,
    min_hop_level: walletClass === 'illicit' ? null : 1,
    primary_seed_address: walletClass === 'illicit' ? null : SEED,
    seed_count: walletClass === 'illicit' ? 0 : 1,
    blacklisted_utc:
      walletClass === 'illicit' ? '2025-09-22T11:14:30.000Z' : null,
    total_tx_count: 42,
    usdt_tx_count: 20,
    trx_tx_count_excl_4444: 22,
    usdt_volume: volume,
    tx_lifetime_days: 12.4,
    min_passthrough_sec_usdt: 60,
    in_out_vol_ratio_usdt: 0.98,
    burst_ratio_usdt: 0.72,
    burst_ratio_usdt_any: 0.72,
    in_degree_usdt: 4,
    out_degree_usdt: 6,
    fan_out_in_ratio_usdt: 1.5,
    amount_cv_usdt: 0.4,
    jaccard_index: 0.12,
    cv_delta_t_all: 0.85,
    s1_pass: true,
    s2_pass: true,
    s3_pass: null,
    s4_pass: true,
    s5_score: walletClass === 'illicit' ? 10.0 : 5.0,
    s6_pass: false,
    risk_score: 0.0085,
    snapshot_id: 'phase1_transformed_transform_20261127T224625Z',
    updated_at: '2026-12-05T15:39:52.000Z',
  };
}

describe('ServingWalletScorer', () => {
  it('reads pre-scored rows from wallet_serving when WALLET_DATA_SOURCE=serving', async () => {
    process.env.WALLET_DATA_SOURCE = 'serving';
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({
      rows: [servingDbRow(SEED, 'illicit', 500_000)],
    });

    const scorer = new ServingWalletScorer(db as never);
    const outcome = await runEffect(scorer.screen(SEED));

    expect(isServingOutcome(outcome)).toBe(true);
    if (isServingOutcome(outcome)) {
      expect(outcome.inSnapshot).toBe(true);
      expect(outcome.simulated).toBe(false);
      expect(outcome.walletClass).toBe('illicit');
      expect(outcome.band).toBe('high');
      expect(outcome.rules).toHaveLength(6);
    }
  });

  it('returns unseen snapshot status when the address is not in wallet_serving', async () => {
    process.env.WALLET_DATA_SOURCE = 'serving';
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({ rows: [] });

    const scorer = new ServingWalletScorer(db as never);
    const outcome = await runEffect(scorer.screen(CHILD));

    expect(isServingOutcome(outcome)).toBe(true);
    if (isServingOutcome(outcome)) {
      expect(outcome.inSnapshot).toBe(false);
      expect(outcome.score).toBeNull();
      expect(outcome.band).toBeNull();
      expect(outcome.flags).toContain('Address not in static snapshot');
    }
  });
});

describe('ServingTraceSource', () => {
  it('loads Option B wallet_hop_serving lineage and wallet_serving profiles into buildTraceGraph', async () => {
    process.env.WALLET_DATA_SOURCE = 'serving';
    const db = makeFakeDb();
    // Hop 1 query over wallet_hop_serving
    db.execute.mockResolvedValueOnce({
      rows: [
        {
          wallet_address: CHILD,
          seed_address: SEED,
          parent_address: SEED,
          via_tx_hash: TX_HASH,
          hop_level: 1,
          direction: 'FORWARD',
          via_tx_status: 'ok',
        },
      ],
    });
    // Batch wallet_serving profile query
    db.execute.mockResolvedValueOnce({
      rows: [
        servingDbRow(SEED, 'illicit', 500_000),
        servingDbRow(CHILD, 'suspicious', 120_000),
      ],
    });

    const source = new ServingTraceSource(db as never);
    const neighbourhood = await runEffect(source.loadNeighbourhood(SEED, 1));

    const graph = walletTraceGraphSchema.parse(
      buildTraceGraph({
        address: SEED,
        depth: 1,
        minValueUsdt: 0,
        ...neighbourhood,
      }),
    );

    expect(graph.simulated).toBe(false);
    expect(graph.nodes).toHaveLength(2);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0]).toMatchObject({
      from: SEED,
      to: CHILD,
      amountUsdt: null,
      timestamp: null,
      direction: 'outbound',
      txStatus: 'ok',
    });

    const childNode = graph.nodes.find((n) => n.address === CHILD);
    expect(childNode?.walletClass).toBe('suspicious');
    expect(childNode?.volumeUsdt).toBe(120_000);
    expect(childNode?.trxTxCountExcl4444).toBe(22);
    expect(childNode?.rules.find((r) => r.code === 'S3')?.triggered).toBeNull();
  });
});
