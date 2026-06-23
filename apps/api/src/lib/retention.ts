/* Audio retention bound — single source of truth (#150).
 *
 * The maximum audio retention we can offer is dictated by the GCS bucket
 * lifecycle, which today is set to 30 days in
 * deploy/scripts/04b-gcs-bucket.sh ("audio bucket + 30-day lifecycle").
 *
 * If the UI dropdown or the API zod cap drift above this, the consent
 * template will quote a longer retention than GCS actually honors — the
 * patient is told "audio retained for 90 days" but the bucket deletes
 * the file at 30. The consent becomes a lie, which is a HIPAA-shaped
 * problem (gotcha #7 — "the number read to the patient at consent is
 * the same number enforced by the storage lifecycle").
 *
 * Treat this number as the contract between three places:
 *   1. This constant (server-side zod, tenant route)
 *   2. deploy/scripts/04b-gcs-bucket.sh lifecycle rule (storage)
 *   3. The Settings UI options list (src/v2/proto/workspace-b.js)
 *
 * Bumping it requires bumping all three together AND re-running
 * 04b-gcs-bucket.sh against prod, in that order.
 *
 * The DB CHECK in migration 010 allows up to 365 — that's intentional
 * headroom for the day when bucket lifecycle goes per-tenant. Until
 * then, the runtime contract (this constant) is what governs.
 */
export const AUDIO_RETENTION_BUCKET_CAP_DAYS = 30;

/* Whether a candidate value is acceptable today. */
export function isValidAudioRetention(days: number): boolean {
  return Number.isInteger(days) && days >= 1 && days <= AUDIO_RETENTION_BUCKET_CAP_DAYS;
}
