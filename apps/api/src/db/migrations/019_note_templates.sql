-- Multi-template SOAP foundation.
--
-- Today the Gemini pipeline emits one hardcoded SOAP shape. After this:
--   - Community templates ship with the app (tenant_id IS NULL) — every clinic
--     gets SOAP, DAP, Discharge Summary, H&P, Group Therapy, Initial Clinical
--     Interview out of the box.
--   - Each clinic can author tenant-private templates on top.
--   - The visit picks ONE template; the pipeline parameterizes its prompt
--     from template.sections; SOAP shape is determined per visit.
--
-- A template's `sections` array describes WHAT the LLM should produce — each
-- section has a key (machine-readable column id), label (human heading), and
-- prompt_hint (what to put in this section). The visit's soap JSONB then has
-- those keys at the top level.

CREATE TABLE note_templates (
  id              text PRIMARY KEY DEFAULT 'tpl_' || encode(gen_random_bytes(6), 'hex'),
  /* NULL = community template (visible to every tenant, not editable). */
  tenant_id       text REFERENCES tenants(id) ON DELETE CASCADE,
  name            text NOT NULL,
  description     text,
  /* High-level category — drives the AI-suggestion picker + filtering UI. */
  category        text NOT NULL CHECK (category IN (
    'soap', 'dap', 'discharge', 'h-and-p', 'group-therapy',
    'initial-interview', 'follow-up', 'custom'
  )),
  /* Free-form ordered array of section definitions. Shape:
   *   [{ key: 'hpi', label: 'HPI', type: 'text' | 'list', prompt_hint: '...' }, ...]
   * The Gemini prompt is built by concatenating each section's label + prompt_hint
   * and asking for a JSON object keyed by the section keys. */
  sections        jsonb NOT NULL,
  /* Tenant-scoped: if true, this is the auto-selected template for new visits
   * in this tenant. Exactly zero or one true per tenant; enforced by a partial
   * unique index below. Community templates can also be marked default (e.g.
   * SOAP) when a tenant hasn't picked one yet. */
  is_default      boolean NOT NULL DEFAULT false,
  /* Soft-deleted templates remain in the DB so prior visits keep their
   * template_id resolvable, but never appear in pickers. */
  archived_at     timestamptz,
  created_at      timestamptz NOT NULL DEFAULT NOW(),
  updated_at      timestamptz NOT NULL DEFAULT NOW(),
  created_by      text REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX note_templates_tenant_idx     ON note_templates (tenant_id) WHERE archived_at IS NULL;
CREATE INDEX note_templates_community_idx  ON note_templates (id)        WHERE tenant_id IS NULL AND archived_at IS NULL;

/* At most one default template per tenant + at most one community default. */
CREATE UNIQUE INDEX note_templates_one_default_per_tenant
  ON note_templates (COALESCE(tenant_id, ''))
  WHERE is_default = true AND archived_at IS NULL;

-- RLS: tenant templates are visible only to their tenant; community templates
-- (tenant_id IS NULL) are visible to every tenant.
ALTER TABLE note_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE note_templates FORCE ROW LEVEL SECURITY;

CREATE POLICY note_templates_visibility ON note_templates
  USING (tenant_id IS NULL OR tenant_id = current_setting('app.tenant_id', true));

-- Visits get a template reference. NULL means "default SOAP" (back-compat for
-- existing rows seeded before this migration).
ALTER TABLE visits
  ADD COLUMN template_id text REFERENCES note_templates(id) ON DELETE SET NULL;

CREATE INDEX visits_template_idx ON visits (template_id) WHERE template_id IS NOT NULL;

COMMENT ON TABLE note_templates IS
  'Per-tenant + community SOAP/DAP/Discharge/etc note structures. The Gemini pipeline picks one template per visit and emits a JSON shape matching its sections.';

-- Seed the 6 community templates. tenant_id = NULL marks them as community.
-- created_by = NULL is allowed for community seeds (no real user authored them).
INSERT INTO note_templates (id, tenant_id, name, description, category, sections, is_default) VALUES

-- 1. Classic SOAP — the default for general medicine.
('tpl_soap_v1', NULL, 'SOAP Note',
 'Classic medical note: Subjective, Objective, Assessment, Plan. Used in general primary care.',
 'soap',
 '[
    {"key":"chiefComplaint","label":"Chief Complaint","type":"text","prompt_hint":"One-line reason for visit, in the patient''s own words when possible."},
    {"key":"hpi","label":"History of Present Illness","type":"text","prompt_hint":"Narrative of the chief complaint: onset, location, duration, character, aggravating + relieving factors, radiation, timing, severity, associated symptoms (OLD CARTS)."},
    {"key":"ros","label":"Review of Systems","type":"object","prompt_hint":"Organ-system-by-system. Note positive AND pertinent negatives. Keys: constitutional, heent, cardiovascular, respiratory, gi, gu, musculoskeletal, skin, neurological, psychiatric, endocrine, hematological."},
    {"key":"exam","label":"Physical Exam","type":"object","prompt_hint":"Per system. Same keys as ROS. Only systems actually examined."},
    {"key":"assessment","label":"Assessment","type":"list","prompt_hint":"One diagnosis per item, ranked by clinical priority. Include differential when uncertain."},
    {"key":"plan","label":"Plan","type":"list","prompt_hint":"One action per item: meds, labs, imaging, referrals, follow-up, patient education."},
    {"key":"icd10","label":"ICD-10","type":"list","prompt_hint":"Codes corresponding to the Assessment, in same order. {code, display, confidence: high|medium|low}."},
    {"key":"cpt","label":"CPT","type":"list","prompt_hint":"Billing codes for procedures done in-visit."},
    {"key":"em","label":"E/M Level","type":"text","prompt_hint":"99202-99215 based on visit complexity + time."}
  ]'::jsonb,
 true),

-- 2. DAP — behavioral / mental health.
('tpl_dap_v1', NULL, 'DAP Note',
 'Behavioral health: Data, Assessment, Plan. Standard for outpatient therapy + psychiatry visits.',
 'dap',
 '[
    {"key":"chiefComplaint","label":"Reason for Visit","type":"text","prompt_hint":"What brought the patient in today, in their words."},
    {"key":"data","label":"Data","type":"text","prompt_hint":"Patient''s presenting issue, mood, affect, behavior observations, content of session, significant statements, interventions used by therapist."},
    {"key":"assessment","label":"Assessment","type":"text","prompt_hint":"Clinical impression: diagnostic considerations, progress toward treatment goals, risk assessment (SI/HI), response to interventions."},
    {"key":"plan","label":"Plan","type":"list","prompt_hint":"Continued or new interventions, homework, medication changes, next appointment, referrals, crisis plan if applicable."},
    {"key":"icd10","label":"ICD-10","type":"list","prompt_hint":"Mental health diagnostic codes (F-codes). {code, display, confidence}."}
  ]'::jsonb,
 false),

-- 3. Discharge Summary — for end of inpatient stay or completed treatment course.
('tpl_discharge_v1', NULL, 'Discharge Summary',
 'Summary at end of treatment episode or hospital stay. Captures course, condition at discharge, follow-up plan.',
 'discharge',
 '[
    {"key":"admissionReason","label":"Reason for Admission","type":"text","prompt_hint":"Why the patient was admitted/seen. Brief."},
    {"key":"hospitalCourse","label":"Hospital Course","type":"text","prompt_hint":"Narrative of what happened during the stay/treatment: presentation, workup, treatments, response, complications."},
    {"key":"dischargeDiagnoses","label":"Discharge Diagnoses","type":"list","prompt_hint":"All diagnoses at discharge, ranked by severity."},
    {"key":"dischargeCondition","label":"Discharge Condition","type":"text","prompt_hint":"Patient''s clinical state at discharge: stable, improved, unchanged, worsened. Vitals if relevant."},
    {"key":"medsAtDischarge","label":"Medications at Discharge","type":"list","prompt_hint":"Full medication list patient leaves with: name, dose, route, frequency."},
    {"key":"followUp","label":"Follow-Up","type":"list","prompt_hint":"Scheduled appointments, pending labs/imaging, return precautions."},
    {"key":"patientInstructions","label":"Patient Instructions","type":"text","prompt_hint":"What the patient should do at home, warning signs to watch for, when to seek care."},
    {"key":"icd10","label":"ICD-10","type":"list","prompt_hint":"Discharge diagnostic codes."}
  ]'::jsonb,
 false),

-- 4. H&P — full History & Physical, typically for hospital admission or comprehensive new-patient visit.
('tpl_hp_v1', NULL, 'History & Physical',
 'Comprehensive admission or new-patient note. Full history + thorough physical exam + initial assessment + plan.',
 'h-and-p',
 '[
    {"key":"chiefComplaint","label":"Chief Complaint","type":"text","prompt_hint":"One-line."},
    {"key":"hpi","label":"HPI","type":"text","prompt_hint":"Detailed narrative."},
    {"key":"pmh","label":"Past Medical History","type":"list","prompt_hint":"All known conditions, year of onset/diagnosis if mentioned."},
    {"key":"psh","label":"Past Surgical History","type":"list","prompt_hint":"Surgeries with year + relevant details."},
    {"key":"familyHistory","label":"Family History","type":"list","prompt_hint":"Relevant family conditions with relation + age of onset."},
    {"key":"socialHistory","label":"Social History","type":"text","prompt_hint":"Smoking, alcohol, drugs, occupation, exercise, diet, living situation, sexual activity."},
    {"key":"medications","label":"Medications","type":"list","prompt_hint":"Current meds with dose + frequency."},
    {"key":"allergies","label":"Allergies","type":"list","prompt_hint":"Substance + reaction type."},
    {"key":"ros","label":"Review of Systems","type":"object","prompt_hint":"Full 14-system review with positives + pertinent negatives."},
    {"key":"vitals","label":"Vitals","type":"object","prompt_hint":"BP, HR, RR, Temp, SpO2, weight, height, BMI if calculated."},
    {"key":"exam","label":"Physical Exam","type":"object","prompt_hint":"Comprehensive per-system exam."},
    {"key":"assessment","label":"Assessment","type":"list","prompt_hint":"Problem list with discussion per item."},
    {"key":"plan","label":"Plan","type":"list","prompt_hint":"Diagnostic + therapeutic actions per problem."},
    {"key":"icd10","label":"ICD-10","type":"list","prompt_hint":"All active diagnoses."}
  ]'::jsonb,
 false),

-- 5. Group Therapy Progress Note.
('tpl_group_v1', NULL, 'Group Therapy Progress Note',
 'For group-therapy sessions: focus on individual member''s participation + group dynamics.',
 'group-therapy',
 '[
    {"key":"groupTheme","label":"Group Theme","type":"text","prompt_hint":"Topic or therapeutic focus of this session."},
    {"key":"attendance","label":"Attendance","type":"text","prompt_hint":"Number of members present out of total enrolled. Notable absences."},
    {"key":"memberParticipation","label":"Member Participation","type":"text","prompt_hint":"How THIS member engaged: verbal participation, mood, interactions with others, insights expressed."},
    {"key":"interventions","label":"Interventions Used","type":"list","prompt_hint":"CBT exercises, role-play, psychoeducation, mindfulness, etc."},
    {"key":"memberProgress","label":"Member Progress","type":"text","prompt_hint":"Toward treatment goals: gains, setbacks, insights."},
    {"key":"plan","label":"Plan","type":"list","prompt_hint":"Continue group, individual session needed, homework, next group focus."},
    {"key":"icd10","label":"ICD-10","type":"list","prompt_hint":"Member''s mental-health diagnostic codes."}
  ]'::jsonb,
 false),

-- 6. Initial Clinical Interview — psych intake, first visit, comprehensive.
('tpl_intake_v1', NULL, 'Initial Clinical Interview',
 'Comprehensive intake assessment: history, mental status, diagnostic impression, treatment plan.',
 'initial-interview',
 '[
    {"key":"presentingProblem","label":"Presenting Problem","type":"text","prompt_hint":"Why the patient is seeking treatment now, in their words."},
    {"key":"historyOfPresentIllness","label":"History of Present Illness","type":"text","prompt_hint":"Onset, course, severity, prior episodes, triggers."},
    {"key":"psychiatricHistory","label":"Psychiatric History","type":"text","prompt_hint":"Prior diagnoses, treatments (meds + therapy), hospitalizations, suicide attempts, self-harm."},
    {"key":"medicalHistory","label":"Medical History","type":"list","prompt_hint":"Active conditions + relevant past."},
    {"key":"medications","label":"Medications","type":"list","prompt_hint":"Current + prior psych meds with response."},
    {"key":"substanceHistory","label":"Substance Use History","type":"text","prompt_hint":"Alcohol, tobacco, illicits, prescription misuse — frequency + last use."},
    {"key":"familyPsychHistory","label":"Family Psychiatric History","type":"text","prompt_hint":"Mental illness in 1st/2nd degree relatives + suicide history."},
    {"key":"socialHistory","label":"Social History","type":"text","prompt_hint":"Living, education, employment, relationships, supports, legal, military, trauma."},
    {"key":"mentalStatusExam","label":"Mental Status Exam","type":"object","prompt_hint":"Appearance, behavior, speech, mood, affect, thought process, thought content, perception, cognition, insight, judgment."},
    {"key":"riskAssessment","label":"Risk Assessment","type":"text","prompt_hint":"SI/HI, plan, intent, means, protective factors. Document explicitly even if negative."},
    {"key":"assessment","label":"Diagnostic Impression","type":"text","prompt_hint":"DSM-5 differential with rationale."},
    {"key":"plan","label":"Treatment Plan","type":"list","prompt_hint":"Recommended modality (CBT/DBT/IPT/medication management), referrals, frequency, goals."},
    {"key":"icd10","label":"ICD-10","type":"list","prompt_hint":"Working diagnostic codes."}
  ]'::jsonb,
 false);
