import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import { InjectDrizzle } from '@nest-native/drizzle';
import {
  ERROR_CODES,
  settingsChangeSchema,
  updateSettingsInputSchema,
  type SettingsChange,
} from '@repo/contracts';
import { extractRows } from '../../common/db.ts';
import type { AppDatabase } from '../../database.ts';
import {
  DbFailure,
  parse,
  runInTransaction,
  tryDb,
  withResilience,
} from '../../common/effect/index.ts';
import { domainError, type DomainError } from '../../domain/shared/errors.ts';
import {
  loadUserSettings,
  rowToResolvedSettings,
  type ResolvedSettings,
  type UserSettingsRow,
} from './settings.repository.ts';

type SettingsError = DomainError | DbFailure;

type SettingsChangeRow = {
  id: string;
  actor_id: string;
  actor_name: string | null;
  field: string;
  old_value: string;
  new_value: string;
  changed_at: Date | string;
};

const SETTINGS_FIELDS = [
  'highScoreThreshold',
  'moderateScoreThreshold',
  'ruleCountThreshold',
  'indirectExposureThreshold',
] as const;

@Injectable()
export class SettingsService {
  private readonly logger = new Logger(SettingsService.name);

  constructor(@InjectDrizzle() private readonly db: AppDatabase) {}

  get(userId: string): Effect.Effect<ResolvedSettings, SettingsError> {
    return loadUserSettings(this.db, userId);
  }

  history(userId: string): Effect.Effect<SettingsChange[], SettingsError> {
    const self = this;
    return withResilience(
      Effect.gen(function* () {
        const rows = extractRows<SettingsChangeRow>(
          yield* tryDb(() =>
            self.db.execute(sql`
              select c.id, c.actor_id, u.name as actor_name, c.field,
                     c.old_value, c.new_value, c.changed_at
              from settings_changes c
              left join "user" u on u.id = c.actor_id
              where c.user_id = ${userId}
              order by c.changed_at desc, c.id desc
              limit 20
            `),
          ),
        );

        return rows.map((row) =>
          settingsChangeSchema.parse({
            id: row.id,
            actorId: row.actor_id,
            actorName: row.actor_name,
            field: row.field,
            oldValue: row.old_value,
            newValue: row.new_value,
            changedAt: new Date(row.changed_at).toISOString(),
          }),
        );
      }),
      { idempotent: true },
    );
  }

  update(
    input: unknown,
    userId: string,
    actorId: string,
  ): Effect.Effect<ResolvedSettings, SettingsError> {
    const self = this;
    return Effect.gen(function* () {
      const parsed = yield* parse(updateSettingsInputSchema, input);
      if (parsed.moderateScoreThreshold > parsed.highScoreThreshold) {
        return yield* Effect.fail(
          domainError(
            ERROR_CODES.VALIDATION_ERROR,
            'Moderate threshold cannot exceed high threshold',
            400,
          ),
        );
      }

      const current = yield* loadUserSettings(self.db, userId);
      const changes = SETTINGS_FIELDS.filter(
        (field) => current[field] !== parsed[field],
      ).map((field) => ({
        field,
        oldValue: String(current[field]),
        newValue: String(parsed[field]),
      }));

      const updated = yield* runInTransaction(self.db, (tx) =>
        Effect.gen(function* () {
          const rows = extractRows<UserSettingsRow>(
            yield* tryDb(() =>
              tx.execute(sql`
                insert into user_settings
                  (user_id, high_score_threshold, moderate_score_threshold,
                   rule_count_threshold, indirect_exposure_threshold)
                values
                  (${userId}, ${parsed.highScoreThreshold},
                   ${parsed.moderateScoreThreshold}, ${parsed.ruleCountThreshold},
                   ${parsed.indirectExposureThreshold})
                on conflict (user_id) do update set
                  high_score_threshold = excluded.high_score_threshold,
                  moderate_score_threshold = excluded.moderate_score_threshold,
                  rule_count_threshold = excluded.rule_count_threshold,
                  indirect_exposure_threshold = excluded.indirect_exposure_threshold,
                  updated_at = now()
                returning high_score_threshold, moderate_score_threshold,
                          rule_count_threshold, indirect_exposure_threshold,
                          updated_at
              `),
            ),
          );

          const row = rows[0];
          if (!row) {
            return yield* Effect.fail(
              domainError(
                ERROR_CODES.INTERNAL_SERVER_ERROR,
                'Settings upsert returned no row',
                500,
              ),
            );
          }

          for (const change of changes) {
            yield* tryDb(() =>
              tx.execute(sql`
                insert into settings_changes
                  (id, user_id, actor_id, field, old_value, new_value)
                values
                  (${randomUUID()}, ${userId}, ${actorId}, ${change.field},
                   ${change.oldValue}, ${change.newValue})
              `),
            );
          }

          return rowToResolvedSettings(row);
        }),
      );

      self.logger.log(
        JSON.stringify({
          event: 'settings.updated',
          userId,
          actorId,
          changedFields: changes.map((change) => change.field),
        }),
      );

      return updated;
    });
  }
}
