-- Link a Scribe patient to its EHR FHIR Patient resource.
-- Populated when a visit is started from the EHR encounter chart.
-- NULL for patients created directly in Scribe (no EHR link).
ALTER TABLE patients
  ADD COLUMN IF NOT EXISTS fhir_patient_id TEXT;

CREATE INDEX IF NOT EXISTS idx_patients_fhir
  ON patients(tenant_id, fhir_patient_id)
  WHERE fhir_patient_id IS NOT NULL;
