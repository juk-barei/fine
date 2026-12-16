import { z } from 'zod';

export const DEFAULT_HIGH_SCORE_THRESHOLD = 0.7;
export const DEFAULT_MODERATE_SCORE_THRESHOLD = 0.4;
export const DEFAULT_RULE_COUNT_THRESHOLD = 4;
export const DEFAULT_INDIRECT_EXPOSURE_THRESHOLD = 2;

export const userSettingsSchema = z.object({
  highScoreThreshold: z.number().min(0).max(1),
  moderateScoreThreshold: z.number().min(0).max(1),
  ruleCountThreshold: z.number().int().min(1).max(6),
  indirectExposureThreshold: z.number().min(0).max(100),
  updatedAt: z.string().datetime().nullable(),
});
export type UserSettings = z.infer<typeof userSettingsSchema>;

export const updateSettingsInputSchema = z.object({
  highScoreThreshold: z.number().min(0).max(1),
  moderateScoreThreshold: z.number().min(0).max(1),
  ruleCountThreshold: z.number().int().min(1).max(6),
  indirectExposureThreshold: z.number().min(0).max(100),
});
export type UpdateSettingsInput = z.infer<typeof updateSettingsInputSchema>;

export const settingsChangeSchema = z.object({
  id: z.string(),
  actorId: z.string(),
  actorName: z.string().nullable(),
  field: z.string(),
  oldValue: z.string(),
  newValue: z.string(),
  changedAt: z.string().datetime(),
});
export type SettingsChange = z.infer<typeof settingsChangeSchema>;
