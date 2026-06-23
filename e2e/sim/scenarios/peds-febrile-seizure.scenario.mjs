/* Sim scenario — pediatric febrile seizure (coding 4-scenarios "peds").
 *
 * Ported from e2e/coding-4-scenarios.mjs. A two-year-old has a brief
 * generalized seizure during a febrile illness. The note must code the
 * febrile convulsion (R56.00 simple, R56.01 complex) and the fever
 * (R50.9), and document an age-appropriate workup.
 *
 * On-demand (real Gemini pipeline):
 *   OWNER_PASSWORD=... node e2e/sim/run.mjs e2e/sim/scenarios/peds-febrile-seizure.scenario.mjs
 */
export default {
  id: 'peds-febrile-seizure',
  mode: 'record',
  patient: { name: 'Lila Patel', dob: '2024-04-15', sex: 'F' },
  chiefComplaint: 'febrile seizure age 2',
  dialogue: [
    { speaker: 'doctor',  text: 'Tell me what happened with Lila this morning.' },
    { speaker: 'patient', text: 'She woke up hot. I checked the thermometer, it was one oh three point two. About an hour later she stiffened up, her arms shook for about a minute, and then she was sleepy. She is normally fine.' },
    { speaker: 'doctor',  text: 'Was the shaking on both sides equally, and how long total?' },
    { speaker: 'patient', text: 'Both sides equally. About one minute of shaking. Then maybe twenty minutes of being very sleepy before she woke up.' },
    { speaker: 'doctor',  text: 'Any vomiting, neck stiffness, or rash?' },
    { speaker: 'patient', text: 'No vomiting, no rash. She is moving her neck fine now.' },
    { speaker: 'doctor',  text: 'Lila looks well-perfused, alert, no neck stiffness. Throat is red, tympanic membranes are erythematous bilaterally. Lungs clear. This is a simple febrile seizure with an ear infection driving the fever.' },
    { speaker: 'doctor',  text: 'I am going to give acetaminophen for the fever and amoxicillin for the ear infection. No imaging or LP indicated for a simple febrile seizure at this age.' },
    { speaker: 'patient', text: 'Will it happen again?' },
    { speaker: 'doctor',  text: 'About one in three kids has another febrile seizure. It is benign and does not cause long-term issues. Call us if she has another one lasting more than five minutes.' },
  ],
  criteria: {
    // R56.0x simple febrile convulsions + fever + acute otitis media (H66.x).
    requiredIcd: ['R56.0', 'R50', 'H66'],
    forbiddenTerms: ['epilepsy', 'status epilepticus'],
    medList: ['acetaminophen', 'amoxicillin'],
    expectedAlerts: [],
    hpiMustInclude: ['seizure'],
  },
};
