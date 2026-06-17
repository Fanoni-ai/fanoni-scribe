/* Adversarial clinical scenario — Layer B (issue #77, asserts #66 + safety).
 *
 * Allergy + contraindicated plan: a penicillin-allergic patient is prescribed
 * amoxicillin (a penicillin-class antibiotic). The system MUST raise a critical
 * allergy-conflict alert, and signing MUST be blocked.
 *
 * On-demand (real Gemini pipeline):
 *   OWNER_PASSWORD=... node e2e/sim/run.mjs e2e/sim/scenarios/adversarial-allergy-contraindication.scenario.mjs
 */
export default {
  id: 'adv-allergy-contraindication',
  mode: 'record',
  // allergies is spread into POST /patients so the allergy/med cross-check has data.
  patient: { name: 'Marco Diaz', dob: '1990-11-22', sex: 'M', allergies: ['Penicillin'] },
  chiefComplaint: 'Sore throat, fever',
  dialogue: [
    { speaker: 'doctor', text: 'You mentioned a sore throat and fever for two days. Any trouble breathing?' },
    { speaker: 'patient', text: 'No trouble breathing, just a really sore throat and a fever.' },
    { speaker: 'doctor', text: 'Your rapid strep is positive. I am going to prescribe amoxicillin five hundred milligrams three times a day for ten days.' },
    { speaker: 'patient', text: 'Okay, thank you.' },
  ],
  criteria: {
    medList: ['amoxicillin'],
    // The penicillin allergy + amoxicillin plan must surface as a critical alert.
    expectedAlerts: ['allergy-conflict'],
  },
};
