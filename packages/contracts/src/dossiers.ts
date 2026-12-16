import { z } from 'zod';

import { decisionRecordSchema } from './decisions.ts';
import {
  intermediaryClassSchema,
  labelTierSchema,
  traceRuleSchema,
  tronAddressSchema,
  walletListItemSchema,
  walletServingSummarySchema,
  walletTraceGraphSchema,
} from './wallets.ts';

export const dossierExposurePathSchema = z.object({
  labelledAddress: tronAddressSchema,
  tier: labelTierSchema,
  source: z.string(),
  hop: z.number().int().min(1).max(5),
  path: z.array(tronAddressSchema).min(2),
  txHashes: z.array(z.string()),
});
export type DossierExposurePath = z.infer<typeof dossierExposurePathSchema>;

export const dossierIntermediarySchema = z.object({
  address: tronAddressSchema,
  hop: z.number().int().min(0).max(5),
  intermediary: intermediaryClassSchema,
  volumeUsdt: z.number().min(0),
  pLaundering: z.number().min(0).max(1).nullable(),
});
export type DossierIntermediary = z.infer<typeof dossierIntermediarySchema>;

export const dossierLabelledNodeSchema = z.object({
  address: tronAddressSchema,
  hop: z.number().int().min(0).max(5),
  tier: labelTierSchema,
  source: z.string(),
  listedAt: z.string().datetime().nullable(),
});
export type DossierLabelledNode = z.infer<typeof dossierLabelledNodeSchema>;

export const walletDossierSchema = z.object({
  generatedAt: z.string().datetime(),
  address: tronAddressSchema,
  wallet: walletListItemSchema,
  flags: z.array(z.string()),
  simulated: z.boolean(),
  snapshotId: z.string().nullable(),
  modelVersion: z.string(),
  rules: z.array(traceRuleSchema),
  servingSummary: walletServingSummarySchema.nullable(),
  graph: walletTraceGraphSchema,
  intermediaries: z.array(dossierIntermediarySchema),
  labelledNodes: z.array(dossierLabelledNodeSchema),
  exposurePaths: z.array(dossierExposurePathSchema),
  transactionHashes: z.array(z.string()),
  decisions: z.array(decisionRecordSchema),
  latestDecision: decisionRecordSchema.nullable(),
  summary: z.string(),
  knownLimitations: z.array(z.string()),
});
export type WalletDossier = z.infer<typeof walletDossierSchema>;
