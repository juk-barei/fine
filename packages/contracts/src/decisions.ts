import { z } from 'zod';

import { tronAddressSchema } from './wallets.ts';

export const decisionOutcomeSchema = z.enum(['flagged', 'cleared']);

export const MIN_CLEAR_RATIONALE = 10;

export const decisionRecordSchema = z.object({
  id: z.string(),
  walletAddress: tronAddressSchema,
  decision: decisionOutcomeSchema,
  rationale: z.string(),
  actorId: z.string(),
  actorName: z.string().nullable(),
  actorEmail: z.string().nullable(),
  createdAt: z.string().datetime(),
});
export type DecisionOutcome = z.infer<typeof decisionOutcomeSchema>;
export type DecisionRecord = z.infer<typeof decisionRecordSchema>;

export const decisionInputSchema = z.object({
  address: tronAddressSchema,
  decision: decisionOutcomeSchema,
  rationale: z.string().trim().max(2000).default(''),
});
export type DecisionInput = z.infer<typeof decisionInputSchema>;

/**
 * Clearing a wallet needs a rationale long enough to justify the decision;
 * flagging does not. Kept as a pure helper so the SDL emitter never meets a
 * refine on a schema it serves.
 */
export function decisionInputError(input: DecisionInput): string | null {
  if (
    input.decision === 'cleared' &&
    input.rationale.trim().length < MIN_CLEAR_RATIONALE
  ) {
    return 'Clear requires a rationale of at least 10 characters.';
  }
  return null;
}
