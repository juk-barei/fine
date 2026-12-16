import { describe, expect, it } from 'vitest';
import { Param, type SQL } from 'drizzle-orm';
import { decisionRecordSchema } from '@repo/contracts';
import { DecisionsService } from '../../../../src/modules/decisions/decisions.service.ts';
import {
  makeFakeDb,
  runEffect,
  runEffectResult,
} from '../../../support/effect-test.ts';

const ADDRESS = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
const ACTOR = {
  id: 'actor-1',
  name: 'Ada Reviewer',
  email: 'ada@b.test',
};

function boundParams(query: SQL): unknown[] {
  return query.queryChunks.flatMap((chunk) => {
    if (chunk instanceof Param) return [chunk.value];
    if (chunk === null || typeof chunk !== 'object') return [chunk];
    return [];
  });
}

function decisionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'decision-1',
    wallet_address: ADDRESS,
    decision: 'flagged',
    rationale: '',
    actor_id: ACTOR.id,
    created_at: '2026-11-12T04:00:00.000Z',
    ...overrides,
  };
}

describe('DecisionsService.record', () => {
  it('updates the wallet status and appends a decision in one transaction', async () => {
    const db = makeFakeDb();
    db.execute
      .mockResolvedValueOnce({ rows: [{ address: ADDRESS }] })
      .mockResolvedValueOnce({
        rows: [decisionRow({ rationale: 'Sanctions hit' })],
      });
    const service = new DecisionsService(db as never);

    const result = await runEffect(
      service.record(
        { address: ADDRESS, decision: 'flagged', rationale: 'Sanctions hit' },
        ACTOR,
      ),
    );

    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.execute).toHaveBeenCalledTimes(2);
    expect(result).toEqual({
      id: 'decision-1',
      walletAddress: ADDRESS,
      decision: 'flagged',
      rationale: 'Sanctions hit',
      actorId: ACTOR.id,
      actorName: ACTOR.name,
      actorEmail: ACTOR.email,
      createdAt: '2026-11-12T04:00:00.000Z',
    });
    expect(decisionRecordSchema.safeParse(result).success).toBe(true);

    const updateParams = boundParams(db.execute.mock.calls[0][0] as SQL);
    const insertParams = boundParams(db.execute.mock.calls[1][0] as SQL);
    expect(updateParams).toContain('flagged');
    expect(insertParams).toContain('Sanctions hit');
    expect(insertParams).toContain(ACTOR.id);
  });

  it('accepts a cleared decision with a sufficient rationale', async () => {
    const db = makeFakeDb();
    db.execute
      .mockResolvedValueOnce({ rows: [{ address: ADDRESS }] })
      .mockResolvedValueOnce({
        rows: [
          decisionRow({
            decision: 'cleared',
            rationale: 'Reviewed and confirmed clean',
          }),
        ],
      });
    const service = new DecisionsService(db as never);

    const result = await runEffect(
      service.record(
        {
          address: ADDRESS,
          decision: 'cleared',
          rationale: '  Reviewed and confirmed clean  ',
        },
        ACTOR,
      ),
    );

    expect(result.decision).toBe('cleared');
    expect(result.rationale).toBe('Reviewed and confirmed clean');
    expect(boundParams(db.execute.mock.calls[1][0] as SQL)).toContain(
      'Reviewed and confirmed clean',
    );
  });

  it('rejects a cleared decision with a rationale shorter than 10 characters without touching the database', async () => {
    const db = makeFakeDb();
    const service = new DecisionsService(db as never);

    const outcome = await runEffectResult(
      service.record(
        { address: ADDRESS, decision: 'cleared', rationale: 'too short' },
        ACTOR,
      ),
    );

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({
        code: 'VALIDATION_ERROR',
        statusCode: 400,
      });
    }
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('rejects a malformed address without touching the database', async () => {
    const db = makeFakeDb();
    const service = new DecisionsService(db as never);

    const outcome = await runEffectResult(
      service.record({ address: '0xnot-a-wallet', decision: 'flagged' }, ACTOR),
    );

    expect(outcome._tag).toBe('Failure');
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('fails NOT_FOUND when the wallet has not been screened', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({ rows: [] });
    const service = new DecisionsService(db as never);

    const outcome = await runEffectResult(
      service.record({ address: ADDRESS, decision: 'flagged' }, ACTOR),
    );

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toMatchObject({
        code: 'NOT_FOUND',
        statusCode: 404,
      });
    }
    expect(db.execute).toHaveBeenCalledTimes(1);
  });
});

describe('DecisionsService.list', () => {
  it('maps joined actor columns and normalizes timestamps to ISO strings', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({
      rows: [
        decisionRow({
          id: 'decision-2',
          actor_name: 'Ada Reviewer',
          actor_email: 'ada@b.test',
          created_at: new Date('2026-11-13T05:00:00.000Z'),
        }),
        decisionRow({
          id: 'decision-1',
          decision: 'cleared',
          rationale: 'Reviewed and confirmed clean',
          actor_id: 'actor-2',
          actor_name: null,
          actor_email: null,
          created_at: '2026-11-12T04:00:00.000Z',
        }),
      ],
    });
    const service = new DecisionsService(db as never);

    const result = await runEffect(service.list({ address: ADDRESS }));

    expect(result).toEqual([
      {
        id: 'decision-2',
        walletAddress: ADDRESS,
        decision: 'flagged',
        rationale: '',
        actorId: ACTOR.id,
        actorName: 'Ada Reviewer',
        actorEmail: 'ada@b.test',
        createdAt: '2026-11-13T05:00:00.000Z',
      },
      {
        id: 'decision-1',
        walletAddress: ADDRESS,
        decision: 'cleared',
        rationale: 'Reviewed and confirmed clean',
        actorId: 'actor-2',
        actorName: null,
        actorEmail: null,
        createdAt: '2026-11-12T04:00:00.000Z',
      },
    ]);
    expect(decisionRecordSchema.array().safeParse(result).success).toBe(true);
    expect(boundParams(db.execute.mock.calls[0][0] as SQL)).toContain(ADDRESS);
  });

  it('rejects a malformed address without querying the database', async () => {
    const db = makeFakeDb();
    const service = new DecisionsService(db as never);

    const outcome = await runEffectResult(service.list({ address: 'bad' }));

    expect(outcome._tag).toBe('Failure');
    expect(db.execute).not.toHaveBeenCalled();
  });
});
