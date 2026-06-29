/* GCP Healthcare API — FHIR R4 store adapter.
 *
 * Talks to https://healthcare.googleapis.com/v1/projects/{p}/locations/{l}
 *   /datasets/{d}/fhirStores/{s}/fhir/{Resource}
 * via REST + ADC tokens (no key material in the repo).
 *
 * Maps our relational clinical types to FHIR R4 resources:
 *   • Patient                  — from `patients` row
 *   • Encounter                — from `visits` row
 *   • Composition              — from `visits.soap`
 *   • Condition                — from `conditions` row (PMH + ICD-10 codes)
 *   • AllergyIntolerance       — from `allergies` row
 *   • MedicationStatement      — from `medications` row
 *   • FamilyMemberHistory      — from `family_history` row
 *   • Observation              — from `observations` row (vitals, ROS, exam, social hx)
 *   • DocumentReference        — from `document_references` row (transcript + audio)
 *   • QuestionnaireResponse    — from `questionnaire_responses` row
 *
 * Every resource has identifier[].system = https://fanoni.health/ids/* so we
 * can find resources by our internal IDs without keeping a side table.
 */
import { GoogleAuth } from 'google-auth-library';
import { env } from '../env.js';
import { log } from '../log.js';

const FHIR_SCOPES = ['https://www.googleapis.com/auth/cloud-healthcare'];
const ID_SYSTEM = 'https://fanoni.health/ids';

export class FhirStoreNotConfiguredError extends Error {
  constructor() {
    super('FHIR Store not configured — set GOOGLE_CLOUD_PROJECT + GCP_FHIR_DATASET + GCP_FHIR_STORE');
    this.name = 'FhirStoreNotConfiguredError';
  }
}

interface FhirStoreConfig {
  project: string;
  location: string;
  dataset: string;
  store: string;
}

function config(): FhirStoreConfig {
  if (!env.GOOGLE_CLOUD_PROJECT || !env.GCP_FHIR_DATASET || !env.GCP_FHIR_STORE) {
    throw new FhirStoreNotConfiguredError();
  }
  return {
    project: env.GOOGLE_CLOUD_PROJECT,
    location: env.GOOGLE_CLOUD_LOCATION,
    dataset: env.GCP_FHIR_DATASET,
    store: env.GCP_FHIR_STORE,
  };
}

let auth: GoogleAuth | null = null;
function getAuth(): GoogleAuth {
  if (!auth) auth = new GoogleAuth({ scopes: FHIR_SCOPES });
  return auth;
}

function baseUrl(c: FhirStoreConfig): string {
  return `https://healthcare.googleapis.com/v1/projects/${c.project}/locations/${c.location}/datasets/${c.dataset}/fhirStores/${c.store}/fhir`;
}

async function authedFetch(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<Response> {
  const c = config();
  const client = await getAuth().getClient();
  const token = await client.getAccessToken();
  if (!token.token) throw new Error('No GCP access token available — check ADC');

  return fetch(`${baseUrl(c)}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token.token}`,
      'Content-Type': 'application/fhir+json; charset=utf-8',
      Accept: 'application/fhir+json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

interface MinimalResource {
  resourceType: string;
  id?: string;
  identifier?: { system: string; value: string }[];
}

/* Find a resource by our internal id (recorded in identifier). Returns its
 * server-side id if found, null otherwise. */
async function findByInternalId(resourceType: string, idType: string, internalId: string): Promise<string | null> {
  const res = await authedFetch('GET', `/${resourceType}?identifier=${encodeURIComponent(`${ID_SYSTEM}/${idType}|${internalId}`)}`);
  if (!res.ok) return null;
  const bundle = await res.json() as { entry?: { resource: MinimalResource }[] };
  return bundle.entry?.[0]?.resource?.id ?? null;
}

/* Create-or-replace. Looks up by identifier first; PUTs if found, POSTs if not. */
async function upsert<T extends MinimalResource>(
  resourceType: string,
  idType: string,
  internalId: string,
  build: () => T,
): Promise<{ id: string; created: boolean }> {
  const existing = await findByInternalId(resourceType, idType, internalId);
  const resource = build();
  resource.resourceType = resourceType;
  resource.identifier = [...(resource.identifier ?? []), { system: `${ID_SYSTEM}/${idType}`, value: internalId }];

  if (existing) {
    resource.id = existing;
    const res = await authedFetch('PUT', `/${resourceType}/${existing}`, resource);
    if (!res.ok) throw new Error(`FHIR PUT ${resourceType}/${existing} failed: ${res.status} ${await res.text()}`);
    return { id: existing, created: false };
  } else {
    const res = await authedFetch('POST', `/${resourceType}`, resource);
    if (!res.ok) throw new Error(`FHIR POST ${resourceType} failed: ${res.status} ${await res.text()}`);
    const created = await res.json() as { id?: string };
    if (!created.id) throw new Error(`FHIR POST ${resourceType} returned no id`);
    return { id: created.id, created: true };
  }
}

// ── Resource builders ──────────────────────────────────────────────────────

export interface InternalPatient {
  id: string; name: string;
  dob: string | null; sex: 'F' | 'M' | 'X' | 'U' | null;
  mrn: string;
  phone?: string | null; email?: string | null;
}

export async function upsertPatient(p: InternalPatient): Promise<{ id: string; created: boolean }> {
  const [given, ...family] = p.name.split(' ');
  return upsert('Patient', 'patient', p.id, () => ({
    resourceType: 'Patient',
    identifier: [{ system: `${ID_SYSTEM}/mrn`, value: p.mrn }],
    active: true,
    name: [{ use: 'official', family: family.join(' ') || given, given: [given] }],
    gender: p.sex === 'F' ? 'female' : p.sex === 'M' ? 'male' : p.sex === 'X' ? 'other' : 'unknown',
    birthDate: p.dob ?? undefined,
    telecom: [
      p.phone ? { system: 'phone', value: p.phone, use: 'home' as const } : null,
      p.email ? { system: 'email', value: p.email } : null,
    ].filter(Boolean) as object[],
  } as MinimalResource));
}

export interface InternalVisit {
  id: string;
  patientId: string;
  providerName: string;
  startedAt: string; endedAt: string | null;
  status: 'in-progress' | 'finished' | 'cancelled';
  chiefComplaint: string | null;
}

export async function upsertEncounter(v: InternalVisit, patientFhirId: string): Promise<{ id: string; created: boolean }> {
  const fhirStatus =
    v.status === 'finished'    ? 'finished'
    : v.status === 'cancelled' ? 'cancelled'
    : 'in-progress';

  return upsert('Encounter', 'visit', v.id, () => ({
    resourceType: 'Encounter',
    status: fhirStatus,
    class: { system: 'http://terminology.hl7.org/CodeSystem/v3-ActCode', code: 'AMB', display: 'ambulatory' },
    subject: { reference: `Patient/${patientFhirId}` },
    period: { start: v.startedAt, end: v.endedAt ?? undefined },
    reasonCode: v.chiefComplaint ? [{ text: v.chiefComplaint }] : undefined,
    participant: [{ individual: { display: v.providerName } }],
  } as MinimalResource));
}

export interface InternalCondition {
  id: string;
  patientFhirId: string;
  encounterFhirId?: string;
  display: string;
  code?: string;
  codeSystem?: string;
  status: 'active' | 'resolved' | 'inactive';
  onset?: string;
}

export async function upsertCondition(c: InternalCondition): Promise<{ id: string; created: boolean }> {
  return upsert('Condition', 'condition', c.id, () => ({
    resourceType: 'Condition',
    clinicalStatus: {
      coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: c.status }],
    },
    code: {
      coding: c.code ? [{
        system: c.codeSystem ?? 'http://hl7.org/fhir/sid/icd-10',
        code: c.code,
        display: c.display,
      }] : undefined,
      text: c.display,
    },
    subject: { reference: `Patient/${c.patientFhirId}` },
    encounter: c.encounterFhirId ? { reference: `Encounter/${c.encounterFhirId}` } : undefined,
    onsetString: c.onset,
  } as MinimalResource));
}

export interface InternalAllergy {
  id: string;
  patientFhirId: string;
  encounterFhirId?: string;
  substance: string;
  reaction?: string;
  severity?: 'mild' | 'moderate' | 'severe';
}

export async function upsertAllergy(a: InternalAllergy): Promise<{ id: string; created: boolean }> {
  return upsert('AllergyIntolerance', 'allergy', a.id, () => ({
    resourceType: 'AllergyIntolerance',
    clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }] },
    code: { text: a.substance },
    patient: { reference: `Patient/${a.patientFhirId}` },
    encounter: a.encounterFhirId ? { reference: `Encounter/${a.encounterFhirId}` } : undefined,
    reaction: a.reaction || a.severity ? [{
      manifestation: a.reaction ? [{ text: a.reaction }] : undefined,
      severity: a.severity,
    }] : undefined,
  } as MinimalResource));
}

export interface InternalMedication {
  id: string;
  patientFhirId: string;
  encounterFhirId?: string;
  name: string;
  dose?: string; route?: string; frequency?: string;
}

export async function upsertMedicationStatement(m: InternalMedication): Promise<{ id: string; created: boolean }> {
  const dosageText = [m.dose, m.route, m.frequency].filter(Boolean).join(' · ');
  return upsert('MedicationStatement', 'medication', m.id, () => ({
    resourceType: 'MedicationStatement',
    status: 'active',
    medicationCodeableConcept: { text: m.name },
    subject: { reference: `Patient/${m.patientFhirId}` },
    context: m.encounterFhirId ? { reference: `Encounter/${m.encounterFhirId}` } : undefined,
    dosage: dosageText ? [{ text: dosageText }] : undefined,
  } as MinimalResource));
}

export interface InternalFamilyHistory {
  id: string;
  patientFhirId: string;
  encounterFhirId?: string;
  relation: string;
  condition: string;
  ageAtOnset?: string;
}

export async function upsertFamilyMemberHistory(f: InternalFamilyHistory): Promise<{ id: string; created: boolean }> {
  return upsert('FamilyMemberHistory', 'family-history', f.id, () => ({
    resourceType: 'FamilyMemberHistory',
    status: 'completed',
    patient: { reference: `Patient/${f.patientFhirId}` },
    relationship: { text: f.relation },
    condition: [{
      code: { text: f.condition },
      onsetString: f.ageAtOnset,
    }],
  } as MinimalResource));
}

export interface InternalObservation {
  id: string;
  patientFhirId: string;
  encounterFhirId?: string;
  category: 'vital-signs' | 'social-history' | 'exam' | 'survey';
  code?: string;
  display: string;
  value: string;
  unit?: string;
}

export async function upsertObservation(o: InternalObservation): Promise<{ id: string; created: boolean }> {
  // Numeric values become valueQuantity; otherwise valueString.
  const numeric = /^-?\d+(\.\d+)?$/.test(o.value) ? Number(o.value) : null;

  return upsert('Observation', 'observation', o.id, () => ({
    resourceType: 'Observation',
    status: 'final',
    category: [{
      coding: [{
        system: 'http://terminology.hl7.org/CodeSystem/observation-category',
        code: o.category === 'exam' ? 'exam' : o.category === 'social-history' ? 'social-history' : o.category === 'survey' ? 'survey' : 'vital-signs',
      }],
    }],
    code: {
      coding: o.code ? [{ system: 'http://loinc.org', code: o.code, display: o.display }] : undefined,
      text: o.display,
    },
    subject: { reference: `Patient/${o.patientFhirId}` },
    encounter: o.encounterFhirId ? { reference: `Encounter/${o.encounterFhirId}` } : undefined,
    valueQuantity: numeric != null ? { value: numeric, unit: o.unit } : undefined,
    valueString: numeric == null ? o.value : undefined,
  } as MinimalResource));
}

export interface InternalDocumentRef {
  id: string;
  patientFhirId: string;
  encounterFhirId?: string;
  kind: 'audio' | 'transcript' | 'soap-note' | 'consent';
  title: string;
  content?: string;
  contentMime?: string;
  url?: string;
}

export async function upsertDocumentReference(d: InternalDocumentRef): Promise<{ id: string; created: boolean }> {
  interface DocContent { attachment: { contentType: string; data?: string; url?: string; title: string } }
  const contentArr: DocContent[] = [];
  if (d.content) {
    contentArr.push({
      attachment: {
        contentType: d.contentMime ?? 'text/plain',
        data: Buffer.from(d.content, 'utf8').toString('base64'),
        title: d.title,
      },
    });
  }
  if (d.url) {
    contentArr.push({
      attachment: {
        contentType: d.contentMime ?? 'application/octet-stream',
        url: d.url,
        title: d.title,
      },
    });
  }

  const typeCoding = {
    audio:        { code: '11488-4', display: 'Consult note' },
    transcript:   { code: '34117-2', display: 'History and physical note' },
    'soap-note':  { code: '34109-9', display: 'Note' },
    consent:      { code: '64292-6', display: 'Release of information consent' },
  }[d.kind];

  return upsert('DocumentReference', 'document', d.id, () => ({
    resourceType: 'DocumentReference',
    status: 'current',
    type: { coding: [{ system: 'http://loinc.org', ...typeCoding }], text: d.title },
    subject: { reference: `Patient/${d.patientFhirId}` },
    context: d.encounterFhirId ? { encounter: [{ reference: `Encounter/${d.encounterFhirId}` }] } : undefined,
    content: contentArr,
  } as MinimalResource));
}

// ── Composition ───────────────────────────────────────────────────────────────

export interface InternalComposition {
  /** Fanoni internal visit id — used as the identifier value. */
  id: string;
  patientFhirId: string;
  encounterFhirId: string;
  /** ISO-8601 signed timestamp. */
  date: string;
  /** Display name of the attesting practitioner. */
  authorDisplay: string;
  /** FHIR Practitioner reference for the attesting author, if available. */
  authorReference?: string;
  /** Plain-text SOAP note content. */
  noteText: string;
}

export async function upsertComposition(c: InternalComposition): Promise<{ id: string; created: boolean }> {
  return upsert('Composition', 'composition', c.id, () => ({
    resourceType: 'Composition',
    status: 'final',
    type: {
      coding: [{ system: 'http://loinc.org', code: '11506-3', display: 'Progress note' }],
      text: 'SOAP Note',
    },
    subject: { reference: `Patient/${c.patientFhirId}` },
    encounter: { reference: `Encounter/${c.encounterFhirId}` },
    date: c.date,
    author: [
      c.authorReference
        ? { reference: c.authorReference, display: c.authorDisplay }
        : { display: c.authorDisplay },
    ],
    title: 'Encounter SOAP Note',
    attester: [{
      mode: 'legal',
      time: c.date,
      party: c.authorReference
        ? { reference: c.authorReference, display: c.authorDisplay }
        : { display: c.authorDisplay },
    }],
    section: [{
      title: 'SOAP Note',
      code: { coding: [{ system: 'http://loinc.org', code: '11506-3' }] },
      text: { status: 'generated', div: `<div xmlns="http://www.w3.org/1999/xhtml">${c.noteText.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</div>` },
    }],
  } as MinimalResource));
}

// ── Provenance ────────────────────────────────────────────────────────────────

export interface SignProvenanceArgs {
  /** Fanoni internal visit id — used to derive stable Provenance ids. */
  visitId: string;
  /** FHIR Composition id produced by upsertComposition. */
  compositionFhirId: string;
  /** FHIR DocumentReference id for the transcript, if it was written. */
  transcriptDocRefFhirId?: string;
  /** ISO-8601 timestamp of when the AI generated the note (visit.started_at). */
  generatedAt: string;
  /** ISO-8601 timestamp of when the provider signed the note. */
  signedAt: string;
  /** Practitioner display name (always available). */
  practitionerName: string;
  /** FHIR Practitioner reference if the practitioner has a FHIR id. */
  practitionerReference?: string;
  /** Human-readable model label, e.g. "Fanoni Scribe / gemini-2.5-pro". */
  modelLabel: string;
}

/* Write three Provenance resources that chain custody for a signed SOAP note:
 *   1. Generation  — AI assembler created the Composition from the transcript.
 *   2. Review      — Practitioner authored / reviewed the draft.
 *   3. Signature   — Practitioner legally attested and signed.
 *
 * Each resource is upserted (PUT if exists, POST if new) via the same
 * identifier-based dedup as every other resource in this module.
 * Failures are thrown; callers should catch and log without blocking sign. */
export async function writeSignProvenance(args: SignProvenanceArgs): Promise<void> {
  const compositionRef = `Composition/${args.compositionFhirId}`;
  const practitionerWho = args.practitionerReference
    ? { reference: args.practitionerReference, display: args.practitionerName }
    : { display: args.practitionerName };

  // 1. Generation Provenance — AI model assembled the note.
  await upsert('Provenance', 'provenance-generation', args.visitId, () => ({
    resourceType: 'Provenance',
    target: [{ reference: compositionRef }],
    recorded: args.generatedAt,
    activity: {
      coding: [{
        system: 'http://terminology.hl7.org/CodeSystem/v3-DataOperation',
        code: 'CREATE',
        display: 'Create',
      }],
    },
    agent: [{
      type: {
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/provenance-participant-type',
          code: 'assembler',
          display: 'Assembler',
        }],
      },
      who: { display: args.modelLabel },
    }],
    entity: args.transcriptDocRefFhirId
      ? [{ role: 'source', what: { reference: `DocumentReference/${args.transcriptDocRefFhirId}` } }]
      : undefined,
  } as MinimalResource));

  // 2. Review Provenance — Practitioner authored / reviewed the draft before signing.
  await upsert('Provenance', 'provenance-review', args.visitId, () => ({
    resourceType: 'Provenance',
    target: [{ reference: compositionRef }],
    recorded: args.signedAt,
    activity: {
      coding: [{
        system: 'http://terminology.hl7.org/CodeSystem/v3-DataOperation',
        code: 'UPDATE',
        display: 'Update',
      }],
    },
    agent: [{
      type: {
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/provenance-participant-type',
          code: 'author',
          display: 'Author',
        }],
      },
      who: practitionerWho,
    }],
  } as MinimalResource));

  // 3. Signature Provenance — Practitioner legally attested the final note.
  await upsert('Provenance', 'provenance-signature', args.visitId, () => ({
    resourceType: 'Provenance',
    target: [{ reference: compositionRef }],
    recorded: args.signedAt,
    activity: {
      coding: [{
        system: 'http://terminology.hl7.org/CodeSystem/v3-DataOperation',
        code: 'ATTEST',
        display: 'Attest',
      }],
    },
    agent: [{
      type: {
        coding: [{
          system: 'http://terminology.hl7.org/CodeSystem/provenance-participant-type',
          code: 'attester',
          display: 'Attester',
        }],
      },
      who: practitionerWho,
    }],
    signature: [{
      type: [{
        system: 'urn:iso-astm:E1762-95:2013',
        code: '1.2.840.10065.1.12.1.1',
        display: "Author's Signature",
      }],
      when: args.signedAt,
      who: practitionerWho,
    }],
  } as MinimalResource));
}

// ── Convenience: read all FHIR resources for a patient ─────────────────────

export async function searchPatientsByName(query: string, limit = 20): Promise<{ id: string; name: string; mrn?: string }[]> {
  const res = await authedFetch('GET', `/Patient?name=${encodeURIComponent(query)}&_count=${limit}`);
  if (!res.ok) throw new Error(`FHIR Patient search failed: ${res.status}`);
  const bundle = await res.json() as { entry?: { resource: MinimalResource & { name?: { family?: string; given?: string[] }[]; identifier?: { system?: string; value?: string }[] } }[] };
  return (bundle.entry ?? []).map((e) => {
    const r = e.resource;
    const n = r.name?.[0];
    const name = [...(n?.given ?? []), n?.family].filter(Boolean).join(' ') || '(unnamed)';
    const mrn = r.identifier?.find((i) => i.system?.endsWith('/mrn'))?.value;
    return { id: r.id ?? '', name, mrn };
  });
}

export async function ping(): Promise<{ ok: boolean; capability?: string; error?: string }> {
  try {
    const res = await authedFetch('GET', '/metadata');
    if (!res.ok) return { ok: false, error: `${res.status} ${await res.text()}` };
    const cap = await res.json() as { fhirVersion?: string };
    return { ok: true, capability: `FHIR ${cap.fhirVersion ?? 'unknown'}` };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

log.info('fhir-store: module loaded');
