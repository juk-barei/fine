import { describe, expect, it } from 'vitest';

import {
  decisionInputError,
  decisionInputSchema,
  decisionRecordSchema,
  MIN_CLEAR_RATIONALE,
} from '../src/index.ts';

const ADDRESS = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';

describe('decision record contract', () => {
  it('parses a decision record with nullable actor identity fields', () => {
    const result = decisionRecordSchema.safeParse({
      id: 'dec_1',
      walletAddress: ADDRESS,
      decision: 'cleared',
      rationale: 'Verified with the customer',
      actorId: 'usr_1',
      actorName: 'Ada',
      actorEmail: null,
      createdAt: '2026-11-11T13:27:15.701Z',
    });

    expect(result.success).toBe(true);
  });

  it('rejects an unknown outcome and a malformed wallet address', () => {
    const base = {
      id: 'dec_1',
      walletAddress: ADDRESS,
      decision: 'flagged',
      rationale: '',
      actorId: 'usr_1',
      actorName: null,
      actorEmail: null,
      createdAt: '2026-11-11T13:27:15.701Z',
    };

    expect(decisionRecordSchema.safeParse({ ...base, decision: 'open' }).success).toBe(
      false,
    );
    expect(
      decisionRecordSchema.safeParse({ ...base, walletAddress: '0x1234' }).success,
    ).toBe(false);
  });
});

describe('decision input validation', () => {
  it('defaults an omitted rationale to an empty string and trims input', () => {
    expect(
      decisionInputSchema.parse({ address: ADDRESS, decision: 'flagged' }).rationale,
    ).toBe('');
    expect(
      decisionInputSchema.parse({
        address: ADDRESS,
        decision: 'flagged',
        rationale: '  repeated transfers  ',
      }).rationale,
    ).toBe('repeated transfers');
  });

  it('requires a rationale of at least 10 characters for a clear', () => {
    expect(MIN_CLEAR_RATIONALE).toBe(10);
    const short = decisionInputSchema.parse({
      address: ADDRESS,
      decision: 'cleared',
      rationale: '  short   ',
    });
    expect(decisionInputError(short)).toBe(
      'Clear requires a rationale of at least 10 characters.',
    );

    const exact = decisionInputSchema.parse({
      address: ADDRESS,
      decision: 'cleared',
      rationale: '0123456789',
    });
    expect(decisionInputError(exact)).toBeNull();
  });

  it('accepts a flag without any rationale', () => {
    const flagged = decisionInputSchema.parse({
      address: ADDRESS,
      decision: 'flagged',
    });
    expect(decisionInputError(flagged)).toBeNull();
  });

  it('rejects an overlong rationale', () => {
    expect(
      decisionInputSchema.safeParse({
        address: ADDRESS,
        decision: 'flagged',
        rationale: 'x'.repeat(2001),
      }).success,
    ).toBe(false);
  });
});
