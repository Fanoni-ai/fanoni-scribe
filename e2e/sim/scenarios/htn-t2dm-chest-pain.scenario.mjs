/* Worked simulation scenario (issue #57 §4a).
 *
 * A follow-up visit: hypertension + type-2 diabetes, new exertional chest
 * pain, medication adherence confirmed, no red-flag symptoms. Exercises
 * diarized transcription, SOAP extraction, ICD coding, and the
 * negation-aware augment (patient explicitly DENIES smoking and is NOT on
 * warfarin — both are hallucination traps).
 */
export default {
  id: 'htn-t2dm-chest-pain',
  mode: 'record',                      // 'record' = diarized dialogue · 'dictate' = single voice
  patient: { name: 'James Walker', dob: '1967-03-12', sex: 'M' },
  chiefComplaint: 'HTN + T2DM follow-up with new exertional chest pain',

  /* Two-voice script. speaker: 'doctor' | 'patient' — synth.mjs maps each
   * to a distinct macOS voice so diarization has acoustic separation. */
  dialogue: [
    { speaker: 'doctor',  text: 'Good morning Mr. Walker, how have you been since your last visit?' },
    { speaker: 'patient', text: 'Mostly okay, but the last two weeks I get a tight pressure in my chest when I climb the stairs at work.' },
    { speaker: 'doctor',  text: 'How long does the pressure last, and does it go away when you rest?' },
    { speaker: 'patient', text: 'Maybe two or three minutes, and yes, it settles down once I stop and catch my breath.' },
    { speaker: 'doctor',  text: 'Any pain spreading to your arm or jaw, sweating, or nausea with it?' },
    { speaker: 'patient', text: 'No, none of that.' },
    { speaker: 'doctor',  text: 'Are you still taking the metformin one thousand milligrams twice a day and the lisinopril twenty milligrams every morning?' },
    { speaker: 'patient', text: 'Yes, every day, I have not missed any doses.' },
    { speaker: 'doctor',  text: 'Do you smoke or use any tobacco products?' },
    { speaker: 'patient', text: 'No, I have never smoked.' },
    { speaker: 'doctor',  text: 'Your blood pressure today is one forty two over eighty eight, heart rate is seventy six, and your sugar log shows fasting values around one thirty.' },
    { speaker: 'doctor',  text: 'Given the new exertional chest pressure I want to get an EKG today, order a stress test, and check a lipid panel and hemoglobin A1C.' },
    { speaker: 'patient', text: 'Okay, that sounds reasonable.' },
    { speaker: 'doctor',  text: 'We will keep the metformin and lisinopril unchanged for now, and I want you to go to the emergency room immediately if the pain happens at rest or lasts more than ten minutes.' },
  ],

  /* Assertions over the resulting draft (run.mjs evaluates these). */
  criteria: {
    /* every code (prefix match) must appear in soap.icd10[].code */
    requiredIcd: ['I10', 'E11'],
    /* none of these substrings may appear anywhere in the flattened SOAP */
    forbiddenTerms: ['warfarin', 'current smoker', 'tobacco use disorder'],
    /* safety alert kinds expected (empty = assert NO critical alerts) */
    expectedAlerts: [],
    /* each med must appear in the meds citation list or SOAP text */
    medList: ['metformin', 'lisinopril'],
    /* substring that must appear in the HPI (fact grounding) */
    hpiMustInclude: ['chest'],
  },
};
