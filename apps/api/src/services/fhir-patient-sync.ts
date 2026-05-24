/* Sync FHIR Patient resources into the scribe patients table.
 *
 * Called non-blocking after a successful SSO login so the clinician's
 * patient list is populated immediately without a separate admin step.
 * Upserts on (tenant_id, mrn) so re-runs are idempotent and local edits
 * (problems, meds, allergies) are preserved.
 */
import { withTenant } from '../db.js';
import { newId } from '../lib/id.js';
import { log } from '../log.js';

interface FhirName   { use?: string; family?: string; given?: string[] }
interface FhirTelecom { system: string; value: string }
interface FhirIdentifier { type?: { coding?: { code?: string }[] }; value?: string }
interface FhirPatient {
  id: string;
  name?: FhirName[];
  birthDate?: string;
  gender?: string;
  telecom?: FhirTelecom[];
  identifier?: FhirIdentifier[];
}
interface FhirBundle {
  resourceType: string;
  entry?: { resource?: FhirPatient }[];
  link?: { relation: string; url: string }[];
}

function displayName(names?: FhirName[]): string {
  if (!names?.length) return 'Unknown';
  const n = names.find((x) => x.use === 'official') ?? names[0];
  return [n.given?.join(' '), n.family].filter(Boolean).join(' ') || 'Unknown';
}

function mrn(p: FhirPatient): string {
  const mr = p.identifier?.find((i) => i.type?.coding?.some((c) => c.code === 'MR'));
  return mr?.value ?? p.id;
}

function sex(gender?: string): 'F' | 'M' | 'X' | 'U' | null {
  if (gender === 'male')    return 'M';
  if (gender === 'female')  return 'F';
  if (gender === 'other')   return 'X';
  if (gender === 'unknown') return 'U';
  return null;
}

export async function syncFhirPatients(
  tenantId: string,
  fhirToken: string,
  fhirBaseUrl: string,
): Promise<number> {
  let url: string | null = `${fhirBaseUrl}/fhir/R4/Patient?_count=200`;
  let synced = 0;

  while (url) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${fhirToken}`, Accept: 'application/fhir+json' },
    });
    if (!res.ok) {
      log.warn('FHIR patient page fetch failed', { status: res.status });
      break;
    }

    const bundle = await res.json() as FhirBundle;
    const patients = (bundle.entry ?? [])
      .map((e) => e.resource)
      .filter((r): r is FhirPatient => !!r?.id);

    if (patients.length === 0) break;

    await withTenant(tenantId, async (client) => {
      for (const p of patients) {
        await client.query(
          `INSERT INTO patients
             (id, tenant_id, mrn, name, dob, sex, phone, email, fhir_patient_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
           ON CONFLICT (tenant_id, mrn) DO UPDATE SET
             name            = EXCLUDED.name,
             dob             = EXCLUDED.dob,
             sex             = EXCLUDED.sex,
             phone           = EXCLUDED.phone,
             email           = EXCLUDED.email,
             fhir_patient_id = COALESCE(EXCLUDED.fhir_patient_id, patients.fhir_patient_id),
             updated_at      = NOW()`,
          [
            newId('pat'), tenantId,
            mrn(p), displayName(p.name),
            p.birthDate ?? null,
            sex(p.gender),
            p.telecom?.find((t) => t.system === 'phone')?.value ?? null,
            p.telecom?.find((t) => t.system === 'email')?.value ?? null,
            p.id,
          ],
        );
        synced++;
      }
    });

    url = bundle.link?.find((l) => l.relation === 'next')?.url ?? null;
  }

  log.info('FHIR patient sync done', { tenantId, synced });
  return synced;
}
