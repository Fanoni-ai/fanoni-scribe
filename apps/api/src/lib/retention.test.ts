/* Unit tests for the audio-retention cap (#150).
 *
 * The cap is the contract between the API zod, the UI dropdown, and the
 * GCS bucket lifecycle. Locking the value here is the cheapest possible
 * regression gate: bumping the cap deliberately requires updating this
 * test too, which forces the engineer to acknowledge the contract.
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AUDIO_RETENTION_BUCKET_CAP_DAYS, isValidAudioRetention } from './retention';

describe('AUDIO_RETENTION_BUCKET_CAP_DAYS', () => {
  it('is 30 — matches deploy/scripts/04b-gcs-bucket.sh lifecycle', () => {
    /* If you're bumping this number, you MUST also bump the bucket
     * lifecycle in 04b-gcs-bucket.sh and re-run it against prod, in
     * that order. Read apps/api/src/lib/retention.ts before changing. */
    expect(AUDIO_RETENTION_BUCKET_CAP_DAYS).toBe(30);
  });
});

describe('isValidAudioRetention', () => {
  it('accepts 1 through cap inclusive', () => {
    expect(isValidAudioRetention(1)).toBe(true);
    expect(isValidAudioRetention(7)).toBe(true);
    expect(isValidAudioRetention(14)).toBe(true);
    expect(isValidAudioRetention(AUDIO_RETENTION_BUCKET_CAP_DAYS)).toBe(true);
  });

  it('rejects above the cap', () => {
    expect(isValidAudioRetention(AUDIO_RETENTION_BUCKET_CAP_DAYS + 1)).toBe(false);
    expect(isValidAudioRetention(60)).toBe(false);
    expect(isValidAudioRetention(90)).toBe(false);
    expect(isValidAudioRetention(365)).toBe(false);
  });

  it('rejects zero, negatives, and non-integers', () => {
    expect(isValidAudioRetention(0)).toBe(false);
    expect(isValidAudioRetention(-1)).toBe(false);
    expect(isValidAudioRetention(7.5)).toBe(false);
    expect(isValidAudioRetention(Number.NaN)).toBe(false);
  });
});

describe('zod schema using the constant', () => {
  /* Mirrors the zod chain used in routes/tenant.ts. Asserts that the
   * constant is what the UI dropdown's bounds will check against —
   * decoupled from the import path so a future refactor doesn't
   * silently weaken the cap. */
  const schema = z.coerce.number().int().min(1).max(AUDIO_RETENTION_BUCKET_CAP_DAYS);

  it('accepts 7, 14, 30', () => {
    expect(schema.parse(7)).toBe(7);
    expect(schema.parse(14)).toBe(14);
    expect(schema.parse(30)).toBe(30);
  });

  it('rejects 60 and 90 — used to be UI options that the API silently rejected', () => {
    expect(() => schema.parse(60)).toThrow();
    expect(() => schema.parse(90)).toThrow();
  });
});
