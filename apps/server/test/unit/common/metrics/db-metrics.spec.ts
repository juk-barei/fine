import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  recordDbQuery,
  setDbQueryRecorder,
  type DbQueryRecorder,
} from '../../../../src/common/metrics/db-metrics.ts';
import { tryDb } from '../../../../src/common/effect/db.ts';
import { DbFailure } from '../../../../src/common/effect/failures.ts';
import { runEffect, runEffectResult } from '../../../support/effect-test.ts';

afterEach(() => {
  setDbQueryRecorder(null);
});

describe('db-metrics recorder hook', () => {
  it('records samples while a recorder is set and becomes a no-op after clear', () => {
    const recorder = vi.fn<DbQueryRecorder>();
    setDbQueryRecorder(recorder);

    recordDbQuery('wallets.list', 12.5);

    expect(recorder).toHaveBeenCalledTimes(1);
    expect(recorder).toHaveBeenCalledWith('wallets.list', 12.5);

    setDbQueryRecorder(null);
    expect(() => recordDbQuery('wallets.list', 3)).not.toThrow();
    expect(recorder).toHaveBeenCalledTimes(1);
  });

  it('is a no-op when no recorder has ever been set', () => {
    setDbQueryRecorder(null);
    expect(() => recordDbQuery('query', 1)).not.toThrow();
  });
});

describe('tryDb recording', () => {
  it('records one sample with the default label on success', async () => {
    const recorder = vi.fn<DbQueryRecorder>();
    setDbQueryRecorder(recorder);

    const result = await runEffect(tryDb(async () => 'ok'));

    expect(result).toBe('ok');
    expect(recorder).toHaveBeenCalledTimes(1);
    const [label, duration] = recorder.mock.calls[0];
    expect(label).toBe('query');
    expect(typeof duration).toBe('number');
    expect(duration).toBeGreaterThanOrEqual(0);
  });

  it('records one sample with a custom label', async () => {
    const recorder = vi.fn<DbQueryRecorder>();
    setDbQueryRecorder(recorder);

    await runEffect(tryDb(async () => 42, 'wallets.byAddress'));

    expect(recorder).toHaveBeenCalledTimes(1);
    expect(recorder.mock.calls[0][0]).toBe('wallets.byAddress');
  });

  it('records one sample when the query rejects and still fails with DbFailure', async () => {
    const recorder = vi.fn<DbQueryRecorder>();
    setDbQueryRecorder(recorder);

    const outcome = await runEffectResult(
      tryDb(async () => {
        throw new Error('boom');
      }, 'wallets.failing'),
    );

    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toBeInstanceOf(DbFailure);
    }
    expect(recorder).toHaveBeenCalledTimes(1);
    const [label, duration] = recorder.mock.calls[0];
    expect(label).toBe('wallets.failing');
    expect(duration).toBeGreaterThanOrEqual(0);
  });

  it('keeps behavior unchanged when no recorder is set', async () => {
    setDbQueryRecorder(null);

    expect(await runEffect(tryDb(async () => 'ok', 'label'))).toBe('ok');

    const outcome = await runEffectResult(
      tryDb(async () => {
        throw new Error('nope');
      }),
    );
    expect(outcome._tag).toBe('Failure');
    if (outcome._tag === 'Failure') {
      expect(outcome.failure).toBeInstanceOf(DbFailure);
    }
  });
});
