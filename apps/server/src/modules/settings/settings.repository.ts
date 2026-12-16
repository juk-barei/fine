import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import {
  DEFAULT_HIGH_SCORE_THRESHOLD,
  DEFAULT_MODERATE_SCORE_THRESHOLD,
  DEFAULT_RULE_COUNT_THRESHOLD,
  DEFAULT_INDIRECT_EXPOSURE_THRESHOLD,
} from '@repo/contracts';
import { extractRows } from '../../common/db.ts';
import type { AppDatabase } from '../../database.ts';
import { DbFailure, tryDb } from '../../common/effect/index.ts';

export type ResolvedSettings = {
  highScoreThreshold: number;
  moderateScoreThreshold: number;
  ruleCountThreshold: number;
  indirectExposureThreshold: number;
  updatedAt: string | null;
};

export interface UserSettingsRow {
  high_score_threshold: number | string;
  moderate_score_threshold: number | string;
  rule_count_threshold: number | string;
  indirect_exposure_threshold: number | string;
  updated_at: Date | string | null;
}

export function defaultsFromConstants(): ResolvedSettings {
  return {
    highScoreThreshold: DEFAULT_HIGH_SCORE_THRESHOLD,
    moderateScoreThreshold: DEFAULT_MODERATE_SCORE_THRESHOLD,
    ruleCountThreshold: DEFAULT_RULE_COUNT_THRESHOLD,
    indirectExposureThreshold: DEFAULT_INDIRECT_EXPOSURE_THRESHOLD,
    updatedAt: null,
  };
}

export function rowToResolvedSettings(row: UserSettingsRow): ResolvedSettings {
  const updatedAt =
    row.updated_at === null || row.updated_at === undefined
      ? null
      : new Date(row.updated_at).toISOString();
  return {
    highScoreThreshold: Number(row.high_score_threshold),
    moderateScoreThreshold: Number(row.moderate_score_threshold),
    ruleCountThreshold: Number(row.rule_count_threshold),
    indirectExposureThreshold: Number(row.indirect_exposure_threshold),
    updatedAt,
  };
}

export function loadUserSettings(
  db: Pick<AppDatabase, 'execute'>,
  userId: string | null | undefined,
): Effect.Effect<ResolvedSettings, DbFailure> {
  if (!userId) return Effect.succeed(defaultsFromConstants());
  return Effect.gen(function* () {
    const rows = extractRows<UserSettingsRow>(
      yield* tryDb(() =>
        db.execute(sql`
          select high_score_threshold, moderate_score_threshold,
                 rule_count_threshold, indirect_exposure_threshold, updated_at
          from user_settings
          where user_id = ${userId}
          limit 1
        `),
      ),
    );
    const row = rows[0];
    return row ? rowToResolvedSettings(row) : defaultsFromConstants();
  });
}
