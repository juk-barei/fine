import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Effect } from 'effect';
import { sql } from 'drizzle-orm';
import { InjectDrizzle } from '@nest-native/drizzle';
import {
  decisionInputError,
  decisionInputSchema,
  decisionRecordSchema,
  walletAddressInputSchema,
  type DecisionRecord,
} from '@repo/contracts';
import { ERROR_CODES } from '../../common/errors/codes.ts';
import { extractRows } from '../../common/db.ts';
import {
  parse,
  runInTransaction,
  tryDb,
  withResilience,
  type DbFailure,
} from '../../common/effect/index.ts';
import { domainError, type DomainError } from '../../domain/shared/errors.ts';
import type { AppDatabase } from '../../database.ts';

type DecisionError = DomainError | DbFailure;

type DecisionRow = {
  id: string;
  wallet_address: string;
  decision: string;
  rationale: string;
  actor_id: string;
  actor_name?: string | null;
  actor_email?: string | null;
  created_at: Date | string;
};

function toDecisionRecord(
  row: DecisionRow,
  actorName: string | null,
  actorEmail: string | null,
): DecisionRecord {
  const createdAt =
    row.created_at instanceof Date
      ? row.created_at.toISOString()
      : new Date(row.created_at).toISOString();
  return decisionRecordSchema.parse({
    id: row.id,
    walletAddress: row.wallet_address,
    decision: row.decision,
    rationale: row.rationale,
    actorId: row.actor_id,
    actorName,
    actorEmail,
    createdAt,
  });
}

@Injectable()
export class DecisionsService {
  constructor(@InjectDrizzle() private readonly db: AppDatabase) {}

  record(
    input: unknown,
    actor: { id: string; name: string | null; email: string | null },
  ): Effect.Effect<DecisionRecord, DecisionError> {
    const self = this;
    return Effect.gen(function* () {
      const parsed = yield* parse(decisionInputSchema, input);
      const validationMessage = decisionInputError(parsed);
      if (validationMessage !== null) {
        return yield* Effect.fail(
          domainError(ERROR_CODES.VALIDATION_ERROR, validationMessage, 400),
        );
      }

      const id = randomUUID();

      const row = yield* runInTransaction(self.db, (tx) =>
        Effect.gen(function* () {
          const updated = extractRows<{ address: string }>(
            yield* tryDb(() =>
              tx.execute(sql`
                update wallets
                set decision_status = ${parsed.decision}
                where address = ${parsed.address}
                returning address
              `),
            ),
          );

          if (updated.length === 0) {
            return yield* Effect.fail(
              domainError(
                ERROR_CODES.NOT_FOUND,
                'Wallet has not been screened',
                404,
              ),
            );
          }

          const inserted = extractRows<DecisionRow>(
            yield* tryDb(() =>
              tx.execute(sql`
                insert into wallet_decisions
                  (id, wallet_address, decision, rationale, actor_id)
                values
                  (${id}, ${parsed.address}, ${parsed.decision},
                   ${parsed.rationale}, ${actor.id})
                returning id, wallet_address, decision, rationale, actor_id,
                          created_at
              `),
            ),
          );

          const insertedRow = inserted[0];
          if (!insertedRow) {
            return yield* Effect.fail(
              domainError(
                ERROR_CODES.INTERNAL_SERVER_ERROR,
                'Decision insert returned no rows',
                500,
              ),
            );
          }

          return insertedRow;
        }),
      );

      return toDecisionRecord(row, actor.name, actor.email);
    });
  }

  list(input: unknown): Effect.Effect<DecisionRecord[], DecisionError> {
    const self = this;
    return withResilience(
      Effect.gen(function* () {
        const { address } = yield* parse(walletAddressInputSchema, input);

        const rows = extractRows<DecisionRow>(
          yield* tryDb(() =>
            self.db.execute(sql`
              select d.id, d.wallet_address, d.decision, d.rationale,
                     d.actor_id, u.name as actor_name, u.email as actor_email,
                     d.created_at
              from wallet_decisions d
              left join "user" u on u.id = d.actor_id
              where d.wallet_address = ${address}
              order by d.created_at desc, d.id desc
            `),
          ),
        );

        return rows.map((row) =>
          toDecisionRecord(
            row,
            row.actor_name ?? null,
            row.actor_email ?? null,
          ),
        );
      }),
      { idempotent: true },
    );
  }
}
