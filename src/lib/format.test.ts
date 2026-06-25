import { describe, expect, it } from 'vitest';
import { DURATION_PLACEHOLDER, fmtDuration, fmtMs } from './format';

describe('fmtDuration', () => {
  it('formats valid seconds as m:ss', () => {
    expect(fmtDuration(0)).toBe('0:00');
    expect(fmtDuration(7)).toBe('0:07');
    expect(fmtDuration(60)).toBe('1:00');
    expect(fmtDuration(125)).toBe('2:05');
    expect(fmtDuration(3599)).toBe('59:59');
  });

  it('floors fractional seconds before formatting', () => {
    expect(fmtDuration(7.9)).toBe('0:07');
    expect(fmtDuration(125.4)).toBe('2:05');
  });

  /* #148 — guard against the NaN:NaN render shown when a visit has no
   * audio metadata (seeded visits, EHR imports, errored uploads). */
  it('renders placeholder when duration is missing/invalid', () => {
    expect(fmtDuration(undefined)).toBe(DURATION_PLACEHOLDER);
    expect(fmtDuration(null)).toBe(DURATION_PLACEHOLDER);
    expect(fmtDuration(NaN)).toBe(DURATION_PLACEHOLDER);
    expect(fmtDuration(Infinity)).toBe(DURATION_PLACEHOLDER);
    expect(fmtDuration(-1)).toBe(DURATION_PLACEHOLDER);
  });
});

describe('fmtMs', () => {
  it('converts ms then formats as m:ss', () => {
    expect(fmtMs(7_000)).toBe('0:07');
    expect(fmtMs(65_500)).toBe('1:05');
  });

  it('renders placeholder when ms is missing/invalid', () => {
    expect(fmtMs(undefined)).toBe(DURATION_PLACEHOLDER);
    expect(fmtMs(null)).toBe(DURATION_PLACEHOLDER);
    expect(fmtMs(NaN)).toBe(DURATION_PLACEHOLDER);
    expect(fmtMs(-50)).toBe(DURATION_PLACEHOLDER);
  });
});
