import { describe, expect, it, vi } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { Effect } from 'effect';
import type { FastifyRequest } from 'fastify';
import { DecisionsResolver } from '../../../../src/modules/decisions/decisions.resolver.ts';
import { DecisionsService } from '../../../../src/modules/decisions/decisions.service.ts';
import { makeFakeDb } from '../../../support/effect-test.ts';

const ADDRESS = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';

const RECORD = {
  id: 'decision-1',
  walletAddress: ADDRESS,
  decision: 'flagged' as const,
  rationale: 'Sanctions hit',
  actorId: 'actor-1',
  actorName: 'Ada Reviewer',
  actorEmail: 'ada@b.test',
  createdAt: '2026-11-12T04:00:00.000Z',
};

function requestWithUser(user: {
  id?: string;
  name?: string | null;
  email?: string | null;
} | null): FastifyRequest {
  return { user } as unknown as FastifyRequest;
}

describe('DecisionsResolver.recordDecision', () => {
  it('passes the actor from the request context to the service', async () => {
    const service = {
      record: vi.fn(() => Effect.succeed(RECORD)),
      list: vi.fn(),
    };
    const resolver = new DecisionsResolver(service as never);

    const result = await resolver.recordDecision(
      ADDRESS,
      'flagged',
      'Sanctions hit',
      requestWithUser({
        id: 'actor-1',
        name: 'Ada Reviewer',
        email: 'ada@b.test',
      }),
    );

    expect(result).toEqual(RECORD);
    expect(service.record).toHaveBeenCalledWith(
      { address: ADDRESS, decision: 'flagged', rationale: 'Sanctions hit' },
      { id: 'actor-1', name: 'Ada Reviewer', email: 'ada@b.test' },
    );
  });

  it('normalizes missing name and email to null', async () => {
    const service = {
      record: vi.fn(() => Effect.succeed(RECORD)),
      list: vi.fn(),
    };
    const resolver = new DecisionsResolver(service as never);

    await resolver.recordDecision(
      ADDRESS,
      'flagged',
      'Sanctions hit',
      requestWithUser({ id: 'actor-1' }),
    );

    expect(service.record).toHaveBeenCalledWith(
      { address: ADDRESS, decision: 'flagged', rationale: 'Sanctions hit' },
      { id: 'actor-1', name: null, email: null },
    );
  });

  it('rejects an unauthenticated request before calling the service', async () => {
    const service = {
      record: vi.fn(() => Effect.succeed(RECORD)),
      list: vi.fn(),
    };
    const resolver = new DecisionsResolver(service as never);

    const attempt = resolver.recordDecision(
      ADDRESS,
      'flagged',
      '',
      requestWithUser(null),
    );

    await expect(attempt).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(attempt).rejects.toMatchObject({
      response: {
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
      },
    });
    expect(service.record).not.toHaveBeenCalled();
  });
});

describe('DecisionsResolver.walletDecisions', () => {
  it('delegates to the service with the address', async () => {
    const service = {
      record: vi.fn(),
      list: vi.fn(() => Effect.succeed([RECORD])),
    };
    const resolver = new DecisionsResolver(service as never);

    const result = await resolver.walletDecisions(ADDRESS);

    expect(result).toEqual([RECORD]);
    expect(service.list).toHaveBeenCalledWith({ address: ADDRESS });
  });

  it('rejects invalid input through the service validation', async () => {
    const db = makeFakeDb();
    const resolver = new DecisionsResolver(new DecisionsService(db as never));

    await expect(resolver.walletDecisions('not-a-wallet')).rejects.toThrow();
    expect(db.execute).not.toHaveBeenCalled();
  });
});
