import { describe, expect, it } from 'vitest';
import { newId } from './id.js';

describe('newId', () => {
  it('produces 12-char ids without confusable chars', () => {
    const id = newId();
    expect(id).toHaveLength(12);
    expect(id).toMatch(/^[a-z0-9]{12}$/);
    // No 0/o/1/i/l/u — humans dictate these over the phone.
    expect(id).not.toMatch(/[01ilou]/);
  });

  it('prefixes when one is given', () => {
    const id = newId('vp');
    expect(id).toMatch(/^vp_[a-z0-9]{12}$/);
  });

  it('is unique across 1k calls', () => {
    const set = new Set<string>();
    for (let i = 0; i < 1000; i++) set.add(newId());
    expect(set.size).toBe(1000);
  });
});
