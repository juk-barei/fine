import { z } from 'zod';

export const adminIngestionRunSchema = z.object({
  id: z.string(),
  source: z.string(),
  status: z.string(),
  rows: z.number().int().min(0),
  durationMs: z.number().min(0).nullable(),
  startedAt: z.string().datetime(),
  finishedAt: z.string().datetime().nullable(),
});
export type AdminIngestionRun = z.infer<typeof adminIngestionRunSchema>;

export const adminLatencySchema = z.object({
  p50Ms: z.number().min(0),
  p95Ms: z.number().min(0),
  sampleCount: z.number().int().min(0),
});
export type AdminLatency = z.infer<typeof adminLatencySchema>;

export const adminDbQueryStatSchema = z.object({
  label: z.string(),
  queryCount: z.number().int().min(0),
  maxDurationMs: z.number().min(0),
  avgDurationMs: z.number().min(0),
});
export type AdminDbQueryStat = z.infer<typeof adminDbQueryStatSchema>;

export const adminModelRunSchema = z.object({
  id: z.string(),
  modelVersion: z.string(),
  walletCount: z.number().int().min(0),
  durationMs: z.number().min(0),
  startedAt: z.string().datetime(),
});
export type AdminModelRun = z.infer<typeof adminModelRunSchema>;

export const adminSourceRotationSchema = z.object({
  id: z.string(),
  fromSource: z.string(),
  toSource: z.string(),
  reason: z.string(),
  occurredAt: z.string().datetime(),
});
export type AdminSourceRotation = z.infer<typeof adminSourceRotationSchema>;

export const adminIndexStatsSchema = z.object({
  walletCount: z.number().int().min(0),
  hopCount: z.number().int().min(0),
  snapshotId: z.string().nullable(),
  updatedAt: z.string().datetime().nullable(),
});
export type AdminIndexStats = z.infer<typeof adminIndexStatsSchema>;

export const adminMetricsSchema = z.object({
  ingestionRuns: z.array(adminIngestionRunSchema),
  latency: adminLatencySchema,
  dbQueryStats: z.array(adminDbQueryStatSchema),
  modelRuns: z.array(adminModelRunSchema),
  sourceRotations: z.array(adminSourceRotationSchema),
  index: adminIndexStatsSchema,
});
export type AdminMetrics = z.infer<typeof adminMetricsSchema>;
