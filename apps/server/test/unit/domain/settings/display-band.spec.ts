import { describe, expect, it } from 'vitest';
import {
  applyDisplayBand,
  bandFromScore,
  type BandThresholds,
} from '../../../../src/domain/settings/display-band.ts';

const THRESHOLDS: BandThresholds = {
  highScoreThreshold: 0.7,
  moderateScoreThreshold: 0.4,
  ruleCountThreshold: 4,
};

describe('bandFromScore', () => {
  it('returns null for a null score', () => {
    expect(bandFromScore(null, THRESHOLDS)).toBeNull();
  });

  it('classifies scores at and above the configured thresholds', () => {
    expect(bandFromScore(0.7, THRESHOLDS)).toBe('high');
    expect(bandFromScore(0.95, THRESHOLDS)).toBe('high');
    expect(bandFromScore(0.4, THRESHOLDS)).toBe('moderate');
    expect(bandFromScore(0.69, THRESHOLDS)).toBe('moderate');
    expect(bandFromScore(0.0, THRESHOLDS)).toBe('low');
    expect(bandFromScore(0.39, THRESHOLDS)).toBe('low');
  });

  it('honours custom thresholds', () => {
    const thresholds = { highScoreThreshold: 0.9, moderateScoreThreshold: 0.6 };
    expect(bandFromScore(0.7, thresholds)).toBe('moderate');
    expect(bandFromScore(0.5, thresholds)).toBe('low');
    expect(bandFromScore(0.9, thresholds)).toBe('high');
  });
});

describe('applyDisplayBand', () => {
  it('returns null when nothing can establish a band', () => {
    expect(
      applyDisplayBand({
        storedBand: null,
        score: null,
        triggeredRuleCount: null,
        thresholds: THRESHOLDS,
      }),
    ).toBeNull();
  });

  it('keeps a stored band as a floor and never lowers it', () => {
    expect(
      applyDisplayBand({
        storedBand: 'high',
        score: 0.1,
        triggeredRuleCount: 0,
        thresholds: THRESHOLDS,
      }),
    ).toBe('high');
    expect(
      applyDisplayBand({
        storedBand: 'moderate',
        score: 0.1,
        triggeredRuleCount: 0,
        thresholds: THRESHOLDS,
      }),
    ).toBe('moderate');
  });

  it('raises a lower stored band from the score thresholds', () => {
    expect(
      applyDisplayBand({
        storedBand: 'low',
        score: 0.75,
        triggeredRuleCount: 0,
        thresholds: THRESHOLDS,
      }),
    ).toBe('high');
    expect(
      applyDisplayBand({
        storedBand: 'low',
        score: 0.5,
        triggeredRuleCount: 0,
        thresholds: THRESHOLDS,
      }),
    ).toBe('moderate');
  });

  it('escalates to high when the triggered rule count reaches the threshold', () => {
    expect(
      applyDisplayBand({
        storedBand: 'low',
        score: 0.1,
        triggeredRuleCount: 4,
        thresholds: THRESHOLDS,
      }),
    ).toBe('high');
    expect(
      applyDisplayBand({
        storedBand: 'low',
        score: 0.1,
        triggeredRuleCount: 3,
        thresholds: THRESHOLDS,
      }),
    ).toBe('low');
  });

  it('ignores rule escalation when the rule threshold is disabled', () => {
    expect(
      applyDisplayBand({
        storedBand: 'low',
        score: 0.1,
        triggeredRuleCount: 6,
        thresholds: { ...THRESHOLDS, ruleCountThreshold: 0 },
      }),
    ).toBe('low');
  });

  it('returns the maximum of stored, score and rule bands', () => {
    expect(
      applyDisplayBand({
        storedBand: 'moderate',
        score: 0.45,
        triggeredRuleCount: 4,
        thresholds: THRESHOLDS,
      }),
    ).toBe('high');
  });
});
