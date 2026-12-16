import { describe, expect, it } from 'vitest';

import {
  DEFAULT_HIGH_SCORE_THRESHOLD,
  DEFAULT_INDIRECT_EXPOSURE_THRESHOLD,
  DEFAULT_MODERATE_SCORE_THRESHOLD,
  DEFAULT_RULE_COUNT_THRESHOLD,
  settingsChangeSchema,
  updateSettingsInputSchema,
  userSettingsSchema,
} from '../src/index.ts';

const VALID_SETTINGS = {
  highScoreThreshold: 0.7,
  moderateScoreThreshold: 0.4,
  ruleCountThreshold: 4,
  indirectExposureThreshold: 2,
};

describe('settings contract', () => {
  it('exports the documented defaults', () => {
    expect(DEFAULT_HIGH_SCORE_THRESHOLD).toBe(0.7);
    expect(DEFAULT_MODERATE_SCORE_THRESHOLD).toBe(0.4);
    expect(DEFAULT_RULE_COUNT_THRESHOLD).toBe(4);
    expect(DEFAULT_INDIRECT_EXPOSURE_THRESHOLD).toBe(2);
  });

  it('parses user settings with a nullable updatedAt', () => {
    expect(
      userSettingsSchema.safeParse({ ...VALID_SETTINGS, updatedAt: null }).success,
    ).toBe(true);
    expect(
      userSettingsSchema.safeParse({
        ...VALID_SETTINGS,
        updatedAt: '2026-11-11T13:27:15.701Z',
      }).success,
    ).toBe(true);
  });

  it('rejects out-of-bounds threshold values', () => {
    expect(
      userSettingsSchema.safeParse({ ...VALID_SETTINGS, updatedAt: null, highScoreThreshold: 1.1 })
        .success,
    ).toBe(false);
    expect(
      updateSettingsInputSchema.safeParse({
        ...VALID_SETTINGS,
        moderateScoreThreshold: -0.1,
      }).success,
    ).toBe(false);
    expect(
      updateSettingsInputSchema.safeParse({ ...VALID_SETTINGS, ruleCountThreshold: 0 })
        .success,
    ).toBe(false);
    expect(
      updateSettingsInputSchema.safeParse({ ...VALID_SETTINGS, ruleCountThreshold: 7 })
        .success,
    ).toBe(false);
    expect(
      updateSettingsInputSchema.safeParse({
        ...VALID_SETTINGS,
        indirectExposureThreshold: 101,
      }).success,
    ).toBe(false);
    expect(
      updateSettingsInputSchema.safeParse({
        ...VALID_SETTINGS,
        ruleCountThreshold: 2.5,
      }).success,
    ).toBe(false);
  });

  it('requires all four fields on update input', () => {
    expect(
      updateSettingsInputSchema.safeParse({
        highScoreThreshold: 0.7,
        moderateScoreThreshold: 0.4,
      }).success,
    ).toBe(false);
  });

  it('parses a settings change row', () => {
    expect(
      settingsChangeSchema.safeParse({
        id: 'chg_1',
        actorId: 'usr_1',
        actorName: null,
        field: 'highScoreThreshold',
        oldValue: '0.7',
        newValue: '0.8',
        changedAt: '2026-11-11T13:27:15.701Z',
      }).success,
    ).toBe(true);
  });
});
