export interface Persona {
  id: string;
  name: string;
  initials: string;
  sex: string;
  age: number;
  dob: string;
  mrn: string;
  allergies: string[];
  meds: string[];
  conditions: string[];
  lastVisit: string;
  todayReason: string;
  apptTime: string;
  status: string;
}

export const PERSONAS: Persona[] = [
  {
    id: 'maria',
    name: 'Maria Reyes',
    initials: 'MR',
    sex: 'F', age: 45, dob: '03/14/1981', mrn: '8842-117',
    allergies: ['Penicillin'],
    meds: ['Lisinopril 10 mg daily', 'Atorvastatin 20 mg nightly'],
    conditions: ['Hypertension', 'Hyperlipidemia'],
    lastVisit: 'Sep 12, 2025 — annual physical',
    todayReason: 'Productive cough x 3 days, low-grade fever',
    apptTime: '10:30 AM',
    status: 'scheduled',
  },
  {
    id: 'james',
    name: 'James Okafor',
    initials: 'JO',
    sex: 'M', age: 62, dob: '11/02/1963', mrn: '7110-882',
    allergies: ['None known'],
    meds: ['Metformin 1000 mg BID', 'Empagliflozin 10 mg daily'],
    conditions: ['Type 2 diabetes', 'Mild CKD stage 2'],
    lastVisit: 'Mar 04, 2026 — diabetes follow-up',
    todayReason: 'Three-month diabetes follow-up, A1c review',
    apptTime: '11:15 AM',
    status: 'scheduled',
  },
  {
    id: 'priya',
    name: 'Priya Subramanian',
    initials: 'PS',
    sex: 'F', age: 31, dob: '07/22/1994', mrn: '9421-308',
    allergies: ['Sulfa drugs'],
    meds: ['Oral contraceptive', 'Sertraline 50 mg daily'],
    conditions: ['Generalized anxiety'],
    lastVisit: 'Jan 18, 2026 — medication check-in',
    todayReason: 'Right knee pain after weekend hike',
    apptTime: '1:45 PM',
    status: 'scheduled',
  },
  {
    id: 'walkin',
    name: 'Daniel Park',
    initials: 'DP',
    sex: 'M', age: 28, dob: '05/30/1997', mrn: '— walk-in',
    allergies: ['—'],
    meds: ['—'],
    conditions: [],
    lastVisit: '—',
    todayReason: 'Sore throat, 2 days',
    apptTime: 'Walk-in',
    status: 'walkin',
  },
];

export const SOAP_MARIA = {
  patient: PERSONAS[0],
  duration: '14:32',
  recordedAt: 'Today · 10:42 AM',
  sections: [
    {
      key: 'cc', title: 'Chief Complaint',
      body: 'Productive cough x 3 days with low-grade fever.',
    },
    {
      key: 'hpi', title: 'History of Present Illness',
      body: '45-year-old female with history of hypertension and hyperlipidemia presents with a three-day history of productive cough. Cough began as dry, now productive with yellow-green sputum. Reports subjective fever (max 100.8°F at home) and mild fatigue. Denies dyspnea, chest pain, hemoptysis, or recent travel. Two sick contacts at workplace last week.',
    },
    {
      key: 'ros', title: 'Review of Systems',
      body: 'Constitutional: + low-grade fever, + fatigue. HEENT: + post-nasal drip, denies sore throat. Respiratory: + productive cough, denies shortness of breath. Cardiovascular: denies chest pain or palpitations. All other systems reviewed and negative.',
    },
    {
      key: 'exam', title: 'Physical Examination',
      body: 'Vitals: T 99.4°F, BP 128/82, HR 84, RR 16, SpO2 98% RA. General: well-appearing, no acute distress. HEENT: oropharynx clear, no erythema. Neck: supple, no lymphadenopathy. Lungs: scattered rhonchi bilaterally, no wheezing or crackles. CV: regular rate and rhythm.',
    },
    {
      key: 'ap', title: 'Assessment & Plan',
      body: 'Acute bronchitis, likely viral. Symptoms consistent with viral lower-respiratory illness; no signs of pneumonia on exam. Recommend supportive care: rest, hydration, guaifenesin as needed for cough. Return precautions reviewed — patient to follow up if fever >101.5°F persists beyond 48h or if dyspnea develops. Continue home medications.',
      codes: [
        { code: 'J20.9', label: 'Acute bronchitis, unspecified', confidence: 'high' },
        { code: 'R05.9', label: 'Cough, unspecified', confidence: 'med' },
      ],
    },
  ],
};

export const TRANSCRIPT_MARIA = [
  { t: '00:00:08', who: 'doctor',  text: "Hi Maria, good to see you. What's been going on?" },
  { t: '00:00:14', who: 'patient', text: "Hi Dr. Hassan. So I've had this cough for about three days now. Started Tuesday." },
  { t: '00:00:23', who: 'doctor',  text: "And is it a dry cough, or are you bringing anything up?" },
  { t: '00:00:28', who: 'patient', text: "It was dry at first but now it's pretty productive. Kind of yellowy-green. And I've had a low fever — 100.8 was the highest I saw at home." },
  { t: '00:00:42', who: 'doctor',  text: "Any shortness of breath? Chest pain? Coughing up any blood?" },
  { t: '00:00:48', who: 'patient', text: "No, none of that. Just tired. And my coworker had something similar last week." },
  { t: '00:00:58', who: 'doctor',  text: "Okay. Let me listen to you breathe — deep breath in for me." },
];

export const VISITS_RECENT = [
  { id: 'v-301', patient: 'Maria Reyes',         when: 'Today · 10:30 AM',    status: 'recording', duration: null },
  { id: 'v-300', patient: 'Walk-in · D. Park',   when: 'Today · 09:15 AM',    status: 'draft',     duration: '08:22' },
  { id: 'v-299', patient: 'L. Tanaka',           when: 'Today · 08:45 AM',    status: 'signed',    duration: '12:04' },
  { id: 'v-298', patient: 'C. Bauer',            when: 'Yesterday · 4:20 PM', status: 'signed',    duration: '15:48' },
  { id: 'v-297', patient: 'A. Schroeder',        when: 'Yesterday · 3:00 PM', status: 'signed',    duration: '09:36' },
  { id: 'v-296', patient: 'M. Aleyamma',         when: 'Yesterday · 11:10 AM',status: 'signed',    duration: '18:12' },
];
