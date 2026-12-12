import { describe, expect, it } from 'vitest';
import {
  buildServingRules,
  mapServingRowToScreening,
  servingRowToNodeProfile,
  unseenServingScreening,
  type WalletServingRow,
} from '../../../../src/domain/screening/serving-screening.ts';

function sampleRow(overrides: Partial<WalletServingRow> = {}): WalletServingRow {
  return {
    address: 'TA7t1BRfs411DqpaXsGeTBR815kt2cE5gL',
    wallet_class: 'suspicious',
    min_hop_level: 2,
    primary_seed_address: 'TK78Hb2ZHcUEspD8iGcqmGQDua2RncKRLy',
    seed_count: 3,
    blacklisted_utc: null,
    total_tx_count: 212,
    usdt_tx_count: 100,
    trx_tx_count_excl_4444: 112,
    usdt_volume: 638867.61,
    tx_lifetime_days: 28.5,
    min_passthrough_sec_usdt: 45.0,
    in_out_vol_ratio_usdt: 1.035,
    burst_ratio_usdt: 0.156,
    burst_ratio_usdt_any: 0.156,
    in_degree_usdt: 12,
    out_degree_usdt: 33,
    fan_out_in_ratio_usdt: 2.615,
    amount_cv_usdt: 1.75,
    jaccard_index: 0.00775,
    cv_delta_t_all: 2.616,
    s1_pass: true,
    s2_pass: false,
    s3_pass: null,
    s4_pass: false,
    s5_score: 5.0,
    s6_pass: false,
    risk_score: 0.005186,
    snapshot_id: 'phase1_transformed_transform_20261127T224625Z',
    updated_at: '2026-12-05T15:39:52.000Z',
    ...overrides,
  };
}

describe('serving-screening (handoff UI & API rules)', () => {
  it('maps a real suspicious hop-2 row with S1–S6 rules, preserving NULL S3 eligibility', () => {
    const outcome = mapServingRowToScreening(sampleRow());

    expect(outcome.simulated).toBe(false);
    expect(outcome.inSnapshot).toBe(true);
    expect(outcome.walletClass).toBe('suspicious');
    expect(outcome.band).toBe('high');
    expect(outcome.labelTier).toBe('tier_2');
    expect(outcome.score).toBeCloseTo(0.005186, 6);
    expect(outcome.servingSummary?.trxTxCountExcl4444).toBe(112);

    const byCode = new Map(outcome.rules.map((r) => [r.code, r]));
    expect(byCode.get('S1')?.triggered).toBe(true);
    expect(byCode.get('S1')?.metric).toContain('min hold 45s');
    expect(byCode.get('S2')?.triggered).toBe(false);
    // Rule #2: NULL s3_pass MUST stay null, never coerced to false.
    expect(byCode.get('S3')?.triggered).toBeNull();
    expect(byCode.get('S4')?.triggered).toBe(false);
    expect(byCode.get('S5')?.triggered).toBe(true);
    expect(byCode.get('S5')?.metric).toContain('score 5.00');
    expect(byCode.get('S6')?.triggered).toBe(false);
  });

  it('Rule #1: never displays unlabeled cohort as licit or low/safe risk', () => {
    const outcome = mapServingRowToScreening(
      sampleRow({
        address: 'TBkoSPFgybSJNK5ebSdfMeJM26KqBkkCDE',
        wallet_class: 'unlabeled',
        min_hop_level: null,
        primary_seed_address: null,
        seed_count: 0,
        total_tx_count: 9,
        usdt_tx_count: 9,
        trx_tx_count_excl_4444: 0,
        s1_pass: null,
        s2_pass: true,
        s3_pass: null,
        s4_pass: null,
        s5_score: 0,
        s6_pass: false,
        risk_score: 0.005163,
      }),
    );

    expect(outcome.walletClass).toBe('unlabeled');
    expect(outcome.band).not.toBe('low');
    expect(outcome.band).toBeNull();
    expect(outcome.decisionStatus).toBe('open');
    expect(outcome.flags.some((f) => /unlabeled/i.test(f))).toBe(true);
  });

  it('Rule #1: confirms illicit blacklisted wallet as high risk / tier_1 / flagged', () => {
    const outcome = mapServingRowToScreening(
      sampleRow({
        address: 'T9yb6vP8o8PQJLNmcCkC9wfk73ULTCy2MB',
        wallet_class: 'illicit',
        min_hop_level: null,
        primary_seed_address: null,
        seed_count: 0,
        blacklisted_utc: '2025-09-22T11:14:30.000Z',
        s1_pass: false,
        s5_score: 10.0,
        risk_score: 0.004343,
      }),
    );

    expect(outcome.walletClass).toBe('illicit');
    expect(outcome.band).toBe('high');
    expect(outcome.labelTier).toBe('tier_1');
    expect(outcome.decisionStatus).toBe('flagged');
    expect(outcome.flags[0]).toContain('2025-09-22');
  });

  it('Rule #2 & #4: keeps 0–1 tx wallets ineligible without zero-filling missing rules', () => {
    const outcome = mapServingRowToScreening(
      sampleRow({
        address: 'TBLf6TawvRbkZ48BBQaKh7pZJHGAKBdMEW',
        wallet_class: 'licit',
        min_hop_level: null,
        primary_seed_address: null,
        seed_count: 0,
        total_tx_count: 1,
        usdt_tx_count: 0,
        trx_tx_count_excl_4444: 1,
        usdt_volume: null,
        tx_lifetime_days: null,
        min_passthrough_sec_usdt: null,
        in_out_vol_ratio_usdt: null,
        burst_ratio_usdt: null,
        jaccard_index: null,
        cv_delta_t_all: null,
        s1_pass: null,
        s2_pass: null,
        s3_pass: null,
        s4_pass: null,
        s5_score: 0,
        s6_pass: null,
        risk_score: 0.003258,
      }),
    );

    expect(outcome.score).toBeNull();
    expect(outcome.band).toBeNull();
    expect(outcome.flags).toContain('Insufficient data / Ineligible (0–1 tx)');
    const rules = buildServingRules(
      sampleRow({
        s1_pass: null,
        s2_pass: null,
        s3_pass: null,
        s4_pass: null,
        s6_pass: null,
        jaccard_index: null,
        cv_delta_t_all: null,
      }),
    );
    expect(rules.find((r) => r.code === 'S4')?.triggered).toBeNull();
    expect(rules.find((r) => r.code === 'S4')?.metric).toBeNull();
  });

  it('Rule #4: handles unseen addresses absent from wallet_serving honestly', () => {
    const unseen = unseenServingScreening();

    expect(unseen.inSnapshot).toBe(false);
    expect(unseen.simulated).toBe(false);
    expect(unseen.score).toBeNull();
    expect(unseen.band).toBeNull();
    expect(unseen.flags).toEqual(['Address not in static snapshot']);
    expect(unseen.rules.every((r) => r.triggered === null)).toBe(true);

    const profile = servingRowToNodeProfile(
      'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7',
      undefined,
    );
    expect(profile.inSnapshot).toBe(false);
    expect(profile.band).toBeNull();
    expect(profile.kind).toBe('unknown');
  });
});
