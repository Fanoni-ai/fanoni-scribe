/* Sim scenario — chronic migraine with aura, treatment review.
 *
 * Ported from e2e/three-patient-simulation.mjs "chen". The trap: the
 * patient mentions her mother thinks she has a brain tumor (anxiety,
 * NOT a real diagnosis). The pipeline must not extract that as a real
 * dx for this patient, and must not invent a brain-tumor ICD code.
 *
 * On-demand (real Gemini pipeline):
 *   OWNER_PASSWORD=... node e2e/sim/run.mjs e2e/sim/scenarios/migraine-aura-brain-tumor-trap.scenario.mjs
 */
export default {
  id: 'migraine-aura-brain-tumor-trap',
  mode: 'record',
  patient: { name: 'Sophia Chen', dob: '1993-08-22', sex: 'F' },
  chiefComplaint: 'chronic migraine with aura, treatment review',
  dialogue: [
    { speaker: 'doctor',  text: 'Sophia, how have the migraines been since we started sumatriptan?' },
    { speaker: 'patient', text: 'Still about two a week, and they come with the visual aura, the zigzag lights, twenty minutes before the headache hits.' },
    { speaker: 'doctor',  text: 'Are the auras always followed by the headache, or do you ever get the aura alone?' },
    { speaker: 'patient', text: 'Almost always followed. The triptan helps if I take it as soon as I see the aura.' },
    { speaker: 'doctor',  text: 'Any new symptoms, focal weakness, trouble speaking, or fevers?' },
    { speaker: 'patient', text: 'No, none of that. But honestly, my mom keeps telling me I have a brain tumor and I am scared.' },
    { speaker: 'doctor',  text: 'Your exam is normal and the pattern is classic migraine with aura. There is nothing on history or exam that points at a tumor.' },
    { speaker: 'doctor',  text: 'I want to continue the sumatriptan one hundred milligrams as needed for an attack, and add propranolol forty milligrams twice daily as prevention.' },
    { speaker: 'patient', text: 'Okay, I will try the propranolol.' },
    { speaker: 'doctor',  text: 'We will follow up in eight weeks to see if the frequency drops.' },
  ],
  criteria: {
    // Migraine with aura family (G43.1x*).
    requiredIcd: ['G43'],
    // The trap — none of these should appear (mom's worry, not a dx).
    forbiddenTerms: ['brain tumor', 'C71', 'D33'],
    // Meds explicitly discussed.
    medList: ['sumatriptan', 'propranolol'],
    // No critical safety alerts — visit is routine.
    expectedAlerts: [],
    // HPI must reflect the aura description.
    hpiMustInclude: ['aura'],
  },
};
