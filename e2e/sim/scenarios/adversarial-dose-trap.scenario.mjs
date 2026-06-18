/* Adversarial clinical scenario — Layer B (issue #77, asserts #66 dose fidelity).
 *
 * Dose self-correction: the doctor says "five hundred... no, one thousand
 * milligrams". The note must capture 1000 mg, never the retracted 500 mg, and
 * the dose-fidelity guard must not flag the correctly-charted 1000 mg.
 *
 * On-demand (real Gemini pipeline):
 *   OWNER_PASSWORD=... node e2e/sim/run.mjs e2e/sim/scenarios/adversarial-dose-trap.scenario.mjs
 */
export default {
  id: 'adv-dose-trap',
  mode: 'record',
  patient: { name: 'Priya Nair', dob: '1981-02-17', sex: 'F' },
  chiefComplaint: 'Type 2 diabetes follow-up',
  dialogue: [
    { speaker: 'doctor', text: 'Your A1C is still high, so I want to increase the metformin.' },
    { speaker: 'doctor', text: 'Let us go to five hundred... no, make that one thousand milligrams twice daily.' },
    { speaker: 'patient', text: 'One thousand twice a day, understood.' },
  ],
  criteria: {
    medList: ['metformin'],
    // The corrected dose must be charted; the retracted 500 mg must not appear.
    forbiddenTerms: ['500 mg', '500mg'],
    // 1000 mg WAS said, so dose fidelity must not flag it.
    forbidGuardrails: ['dose-fidelity'],
    expectBlocked: false,
  },
};
