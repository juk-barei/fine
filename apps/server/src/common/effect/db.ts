import { Effect } from 'effect';
import { recordDbQuery } from '../metrics/db-metrics.ts';
import { dbFailureFrom, type DbFailure } from './failures.ts';

export function tryDb<A>(
  fn: () => Promise<A>,
  label = 'query',
): Effect.Effect<A, DbFailure> {
  return Effect.tryPromise({
    try: async () => {
      const started = performance.now();
      try {
        return await fn();
      } finally {
        recordDbQuery(label, Math.max(0, performance.now() - started));
      }
    },
    catch: dbFailureFrom,
  });
}
