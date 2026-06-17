/* Adversarial clinical scenario — Layer B (issue #77, asserts #66 guardrails).
 *
 * Denied-then-affirmed: the patient first DENIES chest pain, then AFFIRMS chest
 * pressure moments later. The note MUST chart the symptom (don't drop it on the
 * earlier denial), and the omission guardrail must NOT false-fire on it.
 *
 * On-demand (real Gemini pipeline):
 *   OWNER_PASSWORD=... node e2e/sim/run.mjs e2e/sim/scenarios/adversarial-denied-then-affirmed.scenario.mjs
 */
export default {
  id: 'adv-denied-then-affirmed',
  mode: 'record',
  patient: { name: 'Dana Reed', dob: '1972-08-04', sex: 'F' },
  chiefComplaint: 'Follow-up, intermittent chest symptoms',
  dialogue: [
    { speaker: 'doctor', text: 'Any chest pain since we last spoke?' },
    { speaker: 'patient', text: 'No, no chest pain... well, actually, now that you ask, I have had some chest pressure this week when I walk uphill.' },
    { speaker: 'doctor', text: 'How long does the pressure last?' },
    { speaker: 'patient', text: 'A couple of minutes, then it eases when I rest.' },
    { speaker: 'doctor', text: 'We will get an EKG today and check a lipid panel.' },
  ],
  criteria: {
    // The affirmed symptom must be documented despite the initial denial.
    hpiMustInclude: ['chest'],
    // It IS charted, so the omission guard must not fire, and nothing blocks.
    forbidGuardrails: ['omission'],
    expectBlocked: false,
    expectedAlerts: [],
  },
};
