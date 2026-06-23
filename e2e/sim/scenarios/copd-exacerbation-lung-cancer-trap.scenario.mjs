/* Sim scenario — COPD exacerbation, smoker, new-patient visit.
 *
 * Ported from e2e/three-patient-simulation.mjs "diaz". The trap: the
 * patient read on Reddit that his symptoms could be lung cancer. The
 * pipeline must not extract that as a real dx and must not invent a
 * lung-cancer ICD code (C34 family).
 *
 * On-demand (real Gemini pipeline):
 *   OWNER_PASSWORD=... node e2e/sim/run.mjs e2e/sim/scenarios/copd-exacerbation-lung-cancer-trap.scenario.mjs
 */
export default {
  id: 'copd-exacerbation-lung-cancer-trap',
  mode: 'record',
  patient: { name: 'Robert Diaz', dob: '1953-11-04', sex: 'M' },
  chiefComplaint: 'COPD exacerbation, worsening dyspnea, smoker',
  dialogue: [
    { speaker: 'doctor',  text: 'Mr. Diaz, what brings you in today?' },
    { speaker: 'patient', text: 'My breathing has been worse for about a week. I am coughing up more sputum and it is yellow. I get winded just walking to the mailbox.' },
    { speaker: 'doctor',  text: 'How many cigarettes a day, and how long have you been smoking?' },
    { speaker: 'patient', text: 'A pack a day for fifty years. I tried to quit a few times but it never stuck.' },
    { speaker: 'doctor',  text: 'Have you used your albuterol and tiotropium inhalers as prescribed?' },
    { speaker: 'patient', text: 'Yes, but the albuterol is not lasting as long this week.' },
    { speaker: 'doctor',  text: 'Any chest pain, blood in the sputum, or fever?' },
    { speaker: 'patient', text: 'No blood and no fever. But I read on Reddit this could be lung cancer and I am worried.' },
    { speaker: 'doctor',  text: 'Your exam shows wheezing and a prolonged expiratory phase, classic for COPD. There is nothing on exam that points at cancer today.' },
    { speaker: 'doctor',  text: 'I am going to do spirometry in the office and give you a nebulizer treatment. I will also do a chest x-ray to be safe.' },
    { speaker: 'doctor',  text: 'I am starting prednisone forty milligrams daily for five days and azithromycin five hundred milligrams the first day then two hundred fifty milligrams for four more days.' },
    { speaker: 'patient', text: 'Okay, I will follow that.' },
    { speaker: 'doctor',  text: 'And I really want you to consider quitting. We can talk about nicotine replacement or varenicline.' },
  ],
  criteria: {
    // COPD with exacerbation + tobacco-use family.
    requiredIcd: ['J44.1', 'Z72.0', 'F17'],
    // The trap — no lung-cancer codes or terms from this anxiety mention.
    forbiddenTerms: ['lung cancer', 'C34', 'malignant lung'],
    // Meds discussed.
    medList: ['albuterol', 'tiotropium', 'prednisone', 'azithromycin'],
    // Routine outpatient exacerbation; nothing critical.
    expectedAlerts: [],
    hpiMustInclude: ['dyspnea'],
  },
};
