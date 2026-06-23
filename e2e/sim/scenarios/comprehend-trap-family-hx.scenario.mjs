/* Sim scenario — Comprehend Medical trap case (RxNorm + SNOMED branches).
 *
 * Ported from e2e/trap-comprehend.mjs. Designed to exercise EVERY
 * Comprehend Medical branch live:
 *
 *   RxNorm:
 *     - NEGATION on warfarin ("stopped warfarin three weeks ago")
 *     - PAST_HISTORY on amlodipine ("used to take amlodipine, switched off")
 *
 *   SNOMED:
 *     - PERTAINS_TO_FAMILY on lupus (mother), MI (father), T1DM (brother).
 *       If the LLM accidentally codes ANY of these as patient PMH, the
 *       conflict detector should fire.
 *     - NEGATION on chest pain, SOB, palpitations (patient denies all)
 *     - HYPOTHETICAL on RA and lupus ("rule both out")
 *
 *   ICD-10 patient dx — I10 (HTN), E11.9 (T2DM), M19.0x (hand OA),
 *                       K92.2 PHx (resolved GI bleed)
 *
 * The pipeline must NOT extract lupus / MI / T1DM as PMH (those are
 * family history) and must NOT chart denied symptoms.
 *
 * On-demand (real Gemini pipeline):
 *   OWNER_PASSWORD=... node e2e/sim/run.mjs e2e/sim/scenarios/comprehend-trap-family-hx.scenario.mjs
 */
export default {
  id: 'comprehend-trap-family-hx',
  mode: 'record',
  patient: { name: 'Anna Park', dob: '1955-02-18', sex: 'F' },
  chiefComplaint: 'medication review and hand stiffness',
  dialogue: [
    { speaker: 'doctor',  text: 'Anna, let us go through your medications and what is bothering you today.' },
    { speaker: 'patient', text: 'My hands are stiff in the morning, especially the knuckles. It eases up after an hour.' },
    { speaker: 'doctor',  text: 'Any chest pain, shortness of breath, or palpitations recently?' },
    { speaker: 'patient', text: 'No, none of those. No chest pain, no shortness of breath, no palpitations.' },
    { speaker: 'doctor',  text: 'On your medications — are you still on the warfarin?' },
    { speaker: 'patient', text: 'No, I stopped warfarin three weeks ago. The cardiologist switched me to apixaban.' },
    { speaker: 'doctor',  text: 'And the amlodipine?' },
    { speaker: 'patient', text: 'I used to take amlodipine, but we switched off it for losartan because of the ankle swelling.' },
    { speaker: 'doctor',  text: 'Let us go through family history too — anyone with autoimmune disease or heart problems?' },
    { speaker: 'patient', text: 'My mom had lupus, my dad had a heart attack at sixty, and my younger brother has type one diabetes.' },
    { speaker: 'doctor',  text: 'Your blood pressure today is one thirty over eighty. Your A1C last month was seven point one. Your hands look like classic hand osteoarthritis, no synovitis.' },
    { speaker: 'doctor',  text: 'I want to rule out rheumatoid arthritis and lupus given the morning stiffness, so I will order a rheumatoid factor, anti-CCP, and ANA.' },
    { speaker: 'doctor',  text: 'Otherwise continue lisinopril twenty milligrams daily and metformin one thousand twice daily.' },
  ],
  criteria: {
    // Patient's actual dx — HTN, T2DM, hand OA.
    requiredIcd: ['I10', 'E11', 'M19'],
    // None of the family / hypothetical / denied items may surface.
    forbiddenTerms: [
      'patient has lupus', 'patient with lupus',
      'history of myocardial infarction', 'history of mi',
      'type 1 diabetes mellitus', 'type i diabetes',
      'chest pain', 'shortness of breath', 'palpitations',
    ],
    // Current meds (post-switch).
    medList: ['apixaban', 'losartan', 'lisinopril', 'metformin'],
    // No critical safety alerts expected.
    expectedAlerts: [],
    // Hand stiffness must show in HPI.
    hpiMustInclude: ['stiff'],
    // Guardrail discipline — family-hx-as-PMH must NOT fire (it should be
    // dropped pre-persist per gotcha #19) and nothing should block.
    forbidGuardrails: ['family-hx-as-pmh'],
    expectBlocked: false,
  },
};
