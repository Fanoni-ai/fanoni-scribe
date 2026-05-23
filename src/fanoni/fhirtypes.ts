/* @fanoni/fhirtypes shim — barrel re-export.
 *
 * Re-exports the @medplum/fhirtypes R4 model. Stub now, real export in PR 2.
 * We declare the few types we use in PR 1 mock pages so they typecheck cleanly.
 */

export type ResourceType =
  | 'Patient'
  | 'Encounter'
  | 'Composition'
  | 'DocumentReference'
  | 'Binary'
  | 'Observation'
  | 'Condition'
  | 'AllergyIntolerance'
  | 'MedicationStatement'
  | 'Provenance'
  | 'AuditEvent';

export interface Reference<T extends ResourceType = ResourceType> {
  reference: `${T}/${string}`;
  display?: string;
}

export interface Patient {
  resourceType: 'Patient';
  id: string;
  name: { given: string[]; family: string }[];
  birthDate?: string;
  gender?: 'male' | 'female' | 'other' | 'unknown';
}

export interface Encounter {
  resourceType: 'Encounter';
  id: string;
  status: 'planned' | 'in-progress' | 'finished' | 'cancelled';
  subject: Reference<'Patient'>;
  period?: { start?: string; end?: string };
}

export interface Composition {
  resourceType: 'Composition';
  id: string;
  status: 'preliminary' | 'final' | 'amended' | 'entered-in-error';
  subject: Reference<'Patient'>;
  encounter: Reference<'Encounter'>;
  date: string;
  attester?: { mode: 'personal' | 'professional'; party: Reference }[];
}
