import { Effect } from 'effect';
import { beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { Logger } from '@nestjs/common';
import {
  DEFAULT_HIGH_SCORE_THRESHOLD,
  DEFAULT_INDIRECT_EXPOSURE_THRESHOLD,
  DEFAULT_MODERATE_SCORE_THRESHOLD,
  DEFAULT_RULE_COUNT_THRESHOLD,
} from '@repo/contracts';
import { Param, type SQL } from 'drizzle-orm';
import { SettingsService } from '../../../../src/modules/settings/settings.service.ts';
import {
  loadUserSettings,
  defaultsFromConstants,
} from '../../../../src/modules/settings/settings.repository.ts';
import {
  makeFakeDb,
  runEffect,
  runEffectResult,
} from '../../../support/effect-test.ts';

const USER_ID = 'user-1';

function settingsRow(overrides: Record<string, unknown> = {}) {
  return {
    high_score_threshold: '0.7',
    moderate_score_threshold: '0.4',
    rule_count_threshold: '4',
    indirect_exposure_threshold: '2',
    updated_at: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function boundParams(query: SQL): unknown[] {
  const params: unknown[] = [];
  for (const chunk of query.queryChunks) {
    if (chunk instanceof Param) {
      params.push((chunk as Param).value);
    } else if (
      typeof chunk === 'string' ||
      typeof chunk === 'number' ||
      typeof chunk === 'boolean' ||
      chunk === null ||
      chunk === undefined
    ) {
      params.push(chunk);
    }
  }
  return params;
}

async function failureOf<A, E>(
  effect: Effect.Effect<A, E, never>,
): Promise<E> {
  const result = await runEffectResult(effect);
  if (result._tag === 'Success') {
    throw new Error('Expected the effect to fail');
  }
  return result.failure;
}

let logSpy: MockInstance;

beforeEach(() => {
  logSpy = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
});

describe('loadUserSettings', () => {
  it('returns contract defaults without querying when there is no user id', async () => {
    const db = makeFakeDb();
    const settings = await runEffect(loadUserSettings(db, null));

    expect(settings).toEqual(defaultsFromConstants());
    expect(settings).toEqual({
      highScoreThreshold: DEFAULT_HIGH_SCORE_THRESHOLD,
      moderateScoreThreshold: DEFAULT_MODERATE_SCORE_THRESHOLD,
      ruleCountThreshold: DEFAULT_RULE_COUNT_THRESHOLD,
      indirectExposureThreshold: DEFAULT_INDIRECT_EXPOSURE_THRESHOLD,
      updatedAt: null,
    });
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('falls back to defaults when no row exists', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({ rows: [] });
    const service = new SettingsService(db as never);

    const settings = await runEffect(service.get(USER_ID));

    expect(settings).toEqual(defaultsFromConstants());
  });

  it('maps a stored row to numbers and an ISO timestamp', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({
      rows: [
        settingsRow({
          high_score_threshold: '0.85',
          moderate_score_threshold: '0.35',
          rule_count_threshold: 3,
          indirect_exposure_threshold: '5.5',
          updated_at: new Date('2026-12-02T11:30:00.000Z'),
        }),
      ],
    });
    const service = new SettingsService(db as never);

    const settings = await runEffect(service.get(USER_ID));

    expect(settings).toEqual({
      highScoreThreshold: 0.85,
      moderateScoreThreshold: 0.35,
      ruleCountThreshold: 3,
      indirectExposureThreshold: 5.5,
      updatedAt: '2026-12-02T11:30:00.000Z',
    });
  });
});

describe('SettingsService.update', () => {
  it('upserts settings and logs only changed fields', async () => {
    const db = makeFakeDb();
    db.execute
      .mockResolvedValueOnce({ rows: [settingsRow()] })
      .mockResolvedValueOnce({
        rows: [
          settingsRow({
            high_score_threshold: '0.8',
            updated_at: '2026-12-03T09:00:00.000Z',
          }),
        ],
      })
      .mockResolvedValueOnce({ rows: [] });
    const service = new SettingsService(db as never);

    const result = await runEffect(
      service.update(
        {
          highScoreThreshold: 0.8,
          moderateScoreThreshold: 0.4,
          ruleCountThreshold: 4,
          indirectExposureThreshold: 2,
        },
        USER_ID,
        'actor-1',
      ),
    );

    expect(result).toEqual({
      highScoreThreshold: 0.8,
      moderateScoreThreshold: 0.4,
      ruleCountThreshold: 4,
      indirectExposureThreshold: 2,
      updatedAt: '2026-12-03T09:00:00.000Z',
    });
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.execute).toHaveBeenCalledTimes(3);

    const upsertQuery = db.execute.mock.calls[1][0] as SQL;
    expect(boundParams(upsertQuery)).toEqual([
      USER_ID,
      0.8,
      0.4,
      4,
      2,
    ]);

    const changeQuery = db.execute.mock.calls[2][0] as SQL;
    const changeParams = boundParams(changeQuery);
    expect(changeParams).toContain(USER_ID);
    expect(changeParams).toContain('actor-1');
    expect(changeParams).toContain('highScoreThreshold');
    expect(changeParams).toContain('0.7');
    expect(changeParams).toContain('0.8');

    expect(logSpy).toHaveBeenCalledWith(
      expect.stringContaining('settings.updated'),
    );
  });

  it('rejects a moderate threshold above the high threshold before touching the database', async () => {
    const db = makeFakeDb();
    const service = new SettingsService(db as never);

    const failure = await failureOf(
      service.update(
        {
          highScoreThreshold: 0.4,
          moderateScoreThreshold: 0.6,
          ruleCountThreshold: 4,
          indirectExposureThreshold: 2,
        },
        USER_ID,
        USER_ID,
      ),
    );

    expect(failure).toMatchObject({
      code: 'VALIDATION_ERROR',
      statusCode: 400,
      message: 'Moderate threshold cannot exceed high threshold',
    });
    expect(db.execute).not.toHaveBeenCalled();
    expect(db.transaction).not.toHaveBeenCalled();
  });

  it('rejects invalid input without touching the database', async () => {
    const db = makeFakeDb();
    const service = new SettingsService(db as never);

    const failure = await failureOf(
      service.update(
        {
          highScoreThreshold: 2,
          moderateScoreThreshold: 0.4,
          ruleCountThreshold: 4,
          indirectExposureThreshold: 2,
        },
        USER_ID,
        USER_ID,
      ),
    );

    expect(failure).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(db.execute).not.toHaveBeenCalled();
  });

  it('fails when the upsert returns no row', async () => {
    const db = makeFakeDb();
    db.execute
      .mockResolvedValueOnce({ rows: [settingsRow()] })
      .mockResolvedValueOnce({ rows: [] });
    const service = new SettingsService(db as never);

    const failure = await failureOf(
      service.update(
        {
          highScoreThreshold: 0.8,
          moderateScoreThreshold: 0.4,
          ruleCountThreshold: 4,
          indirectExposureThreshold: 2,
        },
        USER_ID,
        USER_ID,
      ),
    );

    expect(failure).toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
  });
});

describe('SettingsService.history', () => {
  it('maps history rows with actor name and ISO timestamp', async () => {
    const db = makeFakeDb();
    db.execute.mockResolvedValueOnce({
      rows: [
        {
          id: 'change-2',
          actor_id: 'actor-1',
          actor_name: 'Ada',
          field: 'highScoreThreshold',
          old_value: '0.7',
          new_value: '0.8',
          changed_at: new Date('2026-12-03T09:00:00.000Z'),
        },
        {
          id: 'change-1',
          actor_id: 'actor-2',
          actor_name: null,
          field: 'ruleCountThreshold',
          old_value: '4',
          new_value: '3',
          changed_at: '2026-12-01T08:00:00.000Z',
        },
      ],
    });
    const service = new SettingsService(db as never);

    const history = await runEffect(service.history(USER_ID));

    expect(history).toEqual([
      {
        id: 'change-2',
        actorId: 'actor-1',
        actorName: 'Ada',
        field: 'highScoreThreshold',
        oldValue: '0.7',
        newValue: '0.8',
        changedAt: '2026-12-03T09:00:00.000Z',
      },
      {
        id: 'change-1',
        actorId: 'actor-2',
        actorName: null,
        field: 'ruleCountThreshold',
        oldValue: '4',
        newValue: '3',
        changedAt: '2026-12-01T08:00:00.000Z',
      },
    ]);
  });
});
