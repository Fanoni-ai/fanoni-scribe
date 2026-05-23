import { describe, expect, it } from 'vitest';
import { fmtDuration, fmtMs } from './format';

describe('fmtDuration', () => {
  it('formats seconds as m:ss', () => {
    expect(fmtDuration(0)).toBe('0:00');
    expect(fmtDuration(7)).toBe('0:07');
    expect(fmtDuration(60)).toBe('1:00');
    expect(fmtDuration(125)).toBe('2:05');
    expect(fmtDuration(3599)).toBe('59:59');
  });
});

describe('fmtMs', () => {
  it('converts ms then formats as m:ss', () => {
    expect(fmtMs(7_000)).toBe('0:07');
    expect(fmtMs(65_500)).toBe('1:05');
  });
});
