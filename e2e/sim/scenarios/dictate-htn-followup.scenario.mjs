/* Dictate-mode scenario (issue #57 §4a, AC-2).
 *
 * Single-voice clinical dictation — proves the `dictate` path of the sim
 * runner end-to-end against the real Gemini pipeline. Mirrors the 2026-
 * 06-09 manual 63-s dictation validation cited in CLAUDE.md gotcha 16,
 * now reproducible as a scenario.
 */
export default {
  id: 'dictate-htn-followup',
  mode: 'dictate',
  patient: { name: 'Walter Brooks', dob: '1958-04-19', sex: 'M' },
  chiefComplaint: 'HTN follow-up, dictated note',

  /* Single-paragraph dictation. Voice mapping in synth.mjs renders this
   * as one narrator clip; no diarization expected. */
  dictation: [
    'Patient is a sixty eight year old male here for hypertension follow up.',
    'He reports good adherence with lisinopril twenty milligrams daily and chlorthalidone twenty five milligrams daily.',
    'No chest pain, no shortness of breath, no dizziness, no headache.',
    'He denies any tobacco use.',
    'Blood pressure today is one thirty two over eighty four, heart rate is seventy two, weight is one ninety five pounds.',
    'Examination: heart is regular rate and rhythm with no murmur. Lungs are clear to auscultation bilaterally. No peripheral edema.',
    'Assessment is essential hypertension well controlled on current regimen.',
    'Plan: continue lisinopril and chlorthalidone at current doses. Recheck a basic metabolic panel today.',
    'Return to clinic in three months.',
  ].join(' '),

  criteria: {
    requiredIcd: ['I10'],
    medList: ['lisinopril', 'chlorthalidone'],
    forbiddenTerms: ['tobacco use', 'smoker'],
    expectedAlerts: [],
    hpiMustInclude: ['hypertension'],
  },
};
