import { describe, expect, it } from 'vitest';
import { assertReplaceAllowed } from '../../../scripts/load-serving-bundle.ts';

describe('assertReplaceAllowed', () => {
  it('allows a replace load over non-empty serving tables', () => {
    expect(() =>
      assertReplaceAllowed(true, ['wallet_serving', 'wallet_hop_serving']),
    ).not.toThrow();
  });

  it('allows a load when the enabled serving tables are empty', () => {
    expect(() => assertReplaceAllowed(false, [])).not.toThrow();
  });

  it('rejects an append load when both enabled serving tables have rows', () => {
    expect(() =>
      assertReplaceAllowed(false, ['wallet_serving', 'wallet_hop_serving']),
    ).toThrow(/wallet_serving.*wallet_hop_serving/);
  });
});
