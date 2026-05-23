/* Tier 3.13 — annual evergreen consent store.
 *
 * Two-layer model:
 *   - person_consents      : signed once, valid 365 days, revocable
 *   - visit_consents       : snapshot of WHICH consents were active when a
 *                            visit was recorded (audit trail)
 *
 * Required signers for a visit:
 *   PATIENT             — always
 *   LEGAL_GUARDIAN      — if declared on visit_participants
 *   FAMILY_MEMBER       — if declared on visit_participants
 *   OTHER (participant) — if declared on visit_participants
 *
 * Exempt (covered by tenant-level BAA):
 *   INTERPRETER, NURSE, OTHER_PROVIDER, DOCTOR
 *
 * Active = revoked_at IS NULL AND valid_until > NOW(). Anything else
 * (expired, revoked, never signed) means the consent screen prompts for
 * a fresh signature for THAT signer only.
 *
 * Every public function takes a PoolClient already inside a withTenant()
 * transaction — the caller is responsible for RLS scoping. */
import type { PoolClient } from 'pg';
import { newId } from '../lib/id.js';

export type SignerRole = 'PATIENT' | 'LEGAL_GUARDIAN' | 'FAMILY_MEMBER' | 'OTHER';

/* Visit participants that REQUIRE a consent signature. Clinic staff
 * (interpreter, nurse, other_provider) and the doctor are exempt. */
export const SIGNER_ROLES: SignerRole[] = ['PATIENT', 'LEGAL_GUARDIAN', 'FAMILY_MEMBER', 'OTHER'];

export function isSignerRole(role: string): role is SignerRole {
  return (SIGNER_ROLES as string[]).includes(role);
}

/** Compute the active-consent status for a single signer, given a row from
 *  person_consents (or null when none on file). Pure — exercised by unit
 *  tests so the policy doesn't drift between API + frontend. */
export function classifyConsent(row: {
  valid_until: Date | string | null;
  revoked_at:  Date | string | null;
} | null, now: Date = new Date()): 'active' | 'expired' | 'revoked' | 'missing' {
  if (!row) return 'missing';
  if (row.revoked_at) return 'revoked';
  if (!row.valid_until) return 'missing';
  const exp = typeof row.valid_until === 'string' ? new Date(row.valid_until) : row.valid_until;
  return exp.getTime() > now.getTime() ? 'active' : 'expired';
}

export interface SignerSlot {
  /** Stable key for the UI — 'patient' for the patient slot,
   *  visit_participants.id for non-patient signers. */
  signerKey:  string;
  signerRole: SignerRole;
  signerName: string;
  status:     'active' | 'expired' | 'revoked' | 'missing';
  activeConsent?: {
    id:         string;
    signedAt:   string;
    validUntil: string;
    bytes:      number;
  };
}

/** Walk the visit's participants and report which signers need a fresh
 *  signature. The PATIENT slot is always returned. */
export async function requiredSignersForVisit(
  client: PoolClient,
  visitId: string,
): Promise<SignerSlot[]> {
  const { rows: vrows } = await client.query<{
    patient_id: string;
    patient_name: string;
  }>(
    `SELECT v.patient_id, p.name AS patient_name
       FROM visits v JOIN patients p ON p.id = v.patient_id
      WHERE v.id = $1`,
    [visitId],
  );
  const v = vrows[0];
  if (!v) throw new Error(`Visit ${visitId} not found`);

  const { rows: parts } = await client.query<{
    id: string; role: string; name: string | null;
  }>(
    `SELECT id, role, name FROM visit_participants WHERE visit_id = $1`,
    [visitId],
  );

  const slots: { signerKey: string; signerRole: SignerRole; signerName: string }[] = [
    { signerKey: 'patient', signerRole: 'PATIENT', signerName: v.patient_name },
  ];
  for (const p of parts) {
    if (!isSignerRole(p.role)) continue; // skip INTERPRETER/NURSE/OTHER_PROVIDER/DOCTOR
    if (p.role === 'PATIENT') continue;  // patient slot already added
    slots.push({
      signerKey:  p.id,
      signerRole: p.role,
      signerName: p.name ?? `${p.role.toLowerCase().replace('_', ' ')}`,
    });
  }

  // For each slot, look up the most recent ACTIVE consent for this
  // (patient, signer_role, signer_name) tuple. The combined index makes
  // this an index seek per slot.
  const out: SignerSlot[] = [];
  for (const s of slots) {
    const { rows } = await client.query<{
      id: string; signed_at: string; valid_until: string;
      revoked_at: string | null; signature_bytes: number;
    }>(
      `SELECT id, signed_at, valid_until, revoked_at, signature_bytes
         FROM person_consents
        WHERE patient_id  = $1
          AND signer_role = $2
          AND (signer_name IS NOT DISTINCT FROM $3)
          AND revoked_at IS NULL
        ORDER BY signed_at DESC
        LIMIT 1`,
      [v.patient_id, s.signerRole, s.signerName],
    );
    const row = rows[0] ?? null;
    const status = classifyConsent(row);
    out.push({
      ...s,
      status,
      activeConsent: status === 'active' && row ? {
        id: row.id, signedAt: row.signed_at, validUntil: row.valid_until,
        bytes: row.signature_bytes,
      } : undefined,
    });
  }
  return out;
}

export interface RecordConsentInput {
  visitId:         string | null; // null when signing outside a visit (front-desk pre-reg)
  patientId:       string;
  signerRole:      SignerRole;
  signerName:      string | null;
  signaturePngB64: string;          // base64 (no data: prefix)
  signatureBytes:  number;
  templateText?:   string | null;
}

export interface RecordConsentResult {
  consentId: string;
  signedAt:  string;
  validUntil: string;
  /** True when an existing active consent was returned instead of writing
   *  a new one. The UI uses this to flash "already valid until {date}". */
  fromExisting: boolean;
}

/** Idempotent: if the (patient, signer_role, signer_name) tuple already
 *  has an active consent, this is a no-op that returns the existing row.
 *  Otherwise writes a new person_consents row (and a visit_consents link
 *  if visitId is supplied). */
export async function recordConsent(
  client: PoolClient,
  tenantId: string,
  input: RecordConsentInput,
): Promise<RecordConsentResult> {
  // Look for an existing active consent first — annual flow means we
  // don't burn a second signature if one is already on file.
  const { rows: existing } = await client.query<{
    id: string; signed_at: string; valid_until: string;
  }>(
    `SELECT id, signed_at, valid_until
       FROM person_consents
      WHERE patient_id  = $1
        AND signer_role = $2
        AND (signer_name IS NOT DISTINCT FROM $3)
        AND revoked_at IS NULL
        AND valid_until > NOW()
      ORDER BY signed_at DESC
      LIMIT 1`,
    [input.patientId, input.signerRole, input.signerName],
  );

  let consentId: string;
  let signedAt: string;
  let validUntil: string;
  let fromExisting: boolean;

  if (existing[0]) {
    consentId   = existing[0].id;
    signedAt    = existing[0].signed_at;
    validUntil  = existing[0].valid_until;
    fromExisting = true;
  } else {
    const id = newId('pc');
    const { rows } = await client.query<{ id: string; signed_at: string; valid_until: string }>(
      `INSERT INTO person_consents (
         id, tenant_id, patient_id, signer_role, signer_name,
         signature_png_b64, signature_bytes, template_text,
         signed_in_visit_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING id, signed_at, valid_until`,
      [
        id, tenantId, input.patientId, input.signerRole, input.signerName,
        input.signaturePngB64, input.signatureBytes, input.templateText ?? null,
        input.visitId,
      ],
    );
    consentId   = rows[0].id;
    signedAt    = rows[0].signed_at;
    validUntil  = rows[0].valid_until;
    fromExisting = false;
  }

  // Snapshot into visit_consents so the per-visit audit trail captures
  // WHICH consents were active at recording time. Idempotent on the
  // (visit_id, person_consent_id) unique constraint.
  if (input.visitId) {
    await client.query(
      `INSERT INTO visit_consents
         (id, tenant_id, visit_id, person_consent_id, signer_role, signer_name)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (visit_id, person_consent_id) DO NOTHING`,
      [
        newId('vc'), tenantId, input.visitId, consentId,
        input.signerRole, input.signerName,
      ],
    );
  }

  return { consentId, signedAt, validUntil, fromExisting };
}

/** Mark a consent revoked. Subsequent visits will re-prompt for a fresh
 *  signature. Existing visit_consents links are preserved — they witness
 *  what was true at recording time. */
export async function revokeConsent(
  client: PoolClient,
  consentId: string,
  reason: string | null,
): Promise<{ revokedAt: string } | null> {
  const { rows } = await client.query<{ revoked_at: string }>(
    `UPDATE person_consents
        SET revoked_at = NOW(), revoked_reason = $2
      WHERE id = $1 AND revoked_at IS NULL
      RETURNING revoked_at`,
    [consentId, reason],
  );
  return rows[0] ? { revokedAt: rows[0].revoked_at } : null;
}

export interface ConsentRow {
  id:          string;
  patientId:   string;
  signerRole:  SignerRole;
  signerName:  string | null;
  signedAt:    string;
  validUntil:  string;
  revokedAt:   string | null;
  revokedReason: string | null;
  signedInVisitId: string | null;
  status:      ReturnType<typeof classifyConsent>;
}

export async function listConsentsForPatient(
  client: PoolClient,
  patientId: string,
): Promise<ConsentRow[]> {
  const { rows } = await client.query<{
    id: string; patient_id: string; signer_role: string; signer_name: string | null;
    signed_at: string; valid_until: string;
    revoked_at: string | null; revoked_reason: string | null;
    signed_in_visit_id: string | null;
  }>(
    `SELECT id, patient_id, signer_role, signer_name,
            signed_at, valid_until, revoked_at, revoked_reason,
            signed_in_visit_id
       FROM person_consents
      WHERE patient_id = $1
      ORDER BY signed_at DESC`,
    [patientId],
  );
  return rows.map((r) => ({
    id:             r.id,
    patientId:      r.patient_id,
    signerRole:     r.signer_role as SignerRole,
    signerName:     r.signer_name,
    signedAt:       r.signed_at,
    validUntil:     r.valid_until,
    revokedAt:      r.revoked_at,
    revokedReason:  r.revoked_reason,
    signedInVisitId: r.signed_in_visit_id,
    status:         classifyConsent(r),
  }));
}
