/* Mock clinic data for Fanoni */
(function () {
  const patients = [
    { id: 'sofia',  name: 'Sofia Ramirez',  init: 'SR', sex: 'F', age: 37, dob: 'Mar 14, 1989', mrn: '0234',
      conditions: ['Asthma', 'Seasonal allergic rhinitis', 'GERD'], allergies: ['Penicillin', 'Sulfa drugs'], lastVisit: 'May 30, 2026' },
    { id: 'david',  name: 'David Chen',     init: 'DC', sex: 'M', age: 53, dob: 'Jan 2, 1973', mrn: '0235',
      conditions: ['Type 2 diabetes', 'Hypertension', 'Hyperlipidemia'], allergies: [], lastVisit: 'May 28, 2026' },
    { id: 'grace',  name: 'Grace Okafor',   init: 'GO', sex: 'F', age: 30, dob: 'Jul 21, 1995', mrn: '0236',
      conditions: ['Migraine'], allergies: [], lastVisit: 'May 21, 2026' },
    { id: 'henry',  name: 'Henry Novak',    init: 'HN', sex: 'M', age: 68, dob: 'Feb 9, 1957', mrn: '0237',
      conditions: ['Atrial fibrillation', 'CKD stage 3', 'Hypertension'], allergies: ['Codeine'], lastVisit: 'May 30, 2026' },
    { id: 'mariana',name: 'Mariana Silva',  init: 'MS', sex: 'F', age: 11, dob: 'Oct 3, 2014', mrn: '0238',
      conditions: ['Eczema'], allergies: ['Peanuts'], lastVisit: 'Apr 30, 2026' },
    { id: 'marcus', name: 'Marcus Johnson', init: 'MJ', sex: 'M', age: 42, dob: 'Nov 18, 1983', mrn: '0239',
      conditions: [], allergies: [], lastVisit: 'Never' },
  ];

  const visits = [
    { id: 'v1', patient: 'grace',   date: 'May 30, 2026', time: '11:26 AM', reason: 'Follow-up on migraine prophylaxis', provider: 'Dr. Amelia Reyes', duration: '—',     status: 'recording'  },
    { id: 'v2', patient: 'mariana', date: 'May 30, 2026', time: '11:22 AM', reason: 'Itchy rash flare on arms',          provider: 'Dr. Amelia Reyes', duration: '6:00',  status: 'processing' },
    { id: 'v3', patient: 'grace',   date: 'May 30, 2026', time: '10:40 AM', reason: 'Recurrent headaches, 3x this month',provider: 'Dr. Amelia Reyes', duration: '8:22',  status: 'draft'      },
    { id: 'v4', patient: 'sofia',   date: 'May 30, 2026', time: '9:55 AM',  reason: 'Worsening cough and shortness of breath for 5 days', provider: 'Dr. Amelia Reyes', duration: '13:08', status: 'signed' },
    { id: 'v5', patient: 'henry',   date: 'May 30, 2026', time: '9:55 AM',  reason: 'Knee pain and swelling',           provider: 'Dr. Amelia Reyes', duration: '6:50',  status: 'draft'      },
    { id: 'v6', patient: 'david',   date: 'May 29, 2026', time: '11:30 AM', reason: 'Medication refill check-in',       provider: 'Dr. Amelia Reyes', duration: '—',     status: 'error'      },
    { id: 'v7', patient: 'david',   date: 'May 28, 2026', time: '11:30 AM', reason: 'Routine diabetes follow-up',       provider: 'Dr. Amelia Reyes', duration: '10:45', status: 'signed'     },
    { id: 'v8', patient: 'sofia',   date: 'May 25, 2026', time: '11:30 AM', reason: 'Annual physical',                  provider: 'Dr. Amelia Reyes', duration: '8:40',  status: 'signed'     },
    { id: 'v9', patient: 'henry',   date: 'May 22, 2026', time: '2:15 PM',  reason: 'Anticoagulation review',          provider: 'Dr. Jordan Pike', duration: '7:12',  status: 'signed'     },
    { id: 'v10',patient: 'grace',   date: 'May 21, 2026', time: '3:40 PM',  reason: 'New patient consultation',        provider: 'Dr. Amelia Reyes', duration: '12:30', status: 'signed'     },
  ];

  const team = [
    { init: 'DR', name: 'Dr. Amelia Reyes', email: 'a.reyes@brightpathclinic.com', role: 'Owner',    roleTone: 'brand',   active: '4h ago',  joined: 'Apr 5, 2025' },
    { init: 'DP', name: 'Dr. Jordan Pike',  email: 'j.pike@brightpathclinic.com',  role: 'Provider', roleTone: 'neutral', active: '12h ago', joined: 'Aug 3, 2025' },
    { init: 'PN', name: 'Priya Nair',       email: 'p.nair@brightpathclinic.com',  role: 'Admin',    roleTone: 'blue',    active: '1d ago',  joined: 'Sep 22, 2025' },
    { init: 'TB', name: 'Tom Barnes',       email: 't.barnes@brightpathclinic.com',role: 'Provider', roleTone: 'neutral', active: '3d ago',  joined: 'Dec 1, 2025' },
    { init: 'LF', name: 'Lena Fox',         email: 'l.fox@brightpathclinic.com',   role: 'Reviewer', roleTone: 'warn',    active: 'Never',   joined: 'Mar 1, 2026' },
  ];

  const schedule = [
    { time: '9:55 AM',  patient: 'sofia',   reason: 'Worsening cough and shortness of breath for 5 days', dur: '13:08', status: 'signed' },
    { time: '11:30 AM', patient: 'david',   reason: 'Routine diabetes follow-up',                         dur: '10:45', status: 'signed' },
    { time: '10:40 AM', patient: 'grace',   reason: 'Recurrent headaches, 3x this month',                 dur: '8:22',  status: 'draft' },
    { time: '9:55 AM',  patient: 'henry',   reason: 'Knee pain and swelling',                             dur: '6:50',  status: 'draft' },
    { time: '11:22 AM', patient: 'mariana', reason: 'Itchy rash flare on arms',                           dur: '6:00',  status: 'processing' },
  ];

  const activity = [
    { icon: 'mic',   patient: 'grace',   text: 'Recording in progress', time: '1h ago' },
    { icon: 'clock', patient: 'mariana', text: 'Generating note\u2026',  time: '1h ago' },
    { icon: 'check', patient: 'sofia',   text: 'Note signed',           time: '2h ago' },
    { icon: 'fileText', patient: 'david',text: 'Draft created',         time: '5h ago' },
  ];

  const icdCodes = [
    { code: 'J45.41', n: 7, label: 'Moderate persistent asthma with (acute) exacerbation' },
    { code: 'J30.2',  n: 7, label: 'Other seasonal allergic rhinitis' },
    { code: 'R05.9',  n: 7, label: 'Cough, unspecified' },
  ];

  /* Visit transcript (shared sample) */
  const transcript = [
    { who: 'doctor',  t: '0:00', text: 'Good morning Sofia, what brings you in today?' },
    { who: 'patient', t: '0:04', text: "I've had this cough for about five days and I'm getting really winded going up the stairs." },
    { who: 'doctor',  t: '0:11', text: 'I see asthma in your history. Have you been using your rescue inhaler?' },
    { who: 'patient', t: '0:16', text: 'Yeah, maybe four times a day now. It used to be once or twice.' },
    { who: 'doctor',  t: '0:22', text: 'Any fever or chest pain?' },
    { who: 'patient', t: '0:25', text: 'No fever. No chest pain really, just tightness when I cough.' },
    { who: 'doctor',  t: '0:32', text: 'Let me listen to your lungs. Take a few deep breaths for me.' },
    { who: 'doctor',  t: '0:41', text: "I'm hearing some wheezing on both sides. We'll treat this as an asthma flare." },
  ];

  const soap = {
    chiefSofia: 'Worsening cough and shortness of breath for 5 days',
    chiefGrace: 'Recurrent headaches, 3x this month',
    hpi: 'Ms. Ramirez is a 37-year-old woman with a history of asthma presenting with five days of progressive dry cough, wheeze, and exertional dyspnea. Symptoms began after a recent upper respiratory infection. She reports using her albuterol rescue inhaler up to four times daily with partial relief. Denies fever, chest pain, or hemoptysis. No recent travel or sick contacts beyond household.',
    ros: [
      { sys: 'Respiratory',    txt: 'Positive for cough, wheeze, and dyspnea on exertion. Denies hemoptysis.', flag: false },
      { sys: 'Cardiovascular', txt: 'Denies chest pain or palpitations.', flag: false },
      { sys: 'Constitutional', txt: 'Denies fever, chills, or weight loss.', flag: false },
    ],
    exam: [
      { sys: 'General', txt: 'Alert, in no acute distress, speaking in full sentences.' },
      { sys: 'Lungs',   txt: 'Diffuse expiratory wheeze bilaterally, no crackles. Good air movement.' },
      { sys: 'Heart',   txt: 'Regular rate and rhythm, no murmurs.' },
    ],
  };

  const structured = {
    icd: [
      { code: 'J45.41', label: 'Moderate persistent asthma with (acute) exacerbation', note: 'Documented wheeze, dyspnea, and rescue inhaler overuse on an asthma background.' },
      { code: 'J30.2',  label: 'Other seasonal allergic rhinitis', note: 'History of seasonal allergic rhinitis noted as contributing factor.' },
      { code: 'R05.9',  label: 'Cough, unspecified', note: 'Symptom code; superseded by primary asthma diagnosis.' },
    ],
    vitals: { bp: '126/80', hr: '80', temp: '97.8', spo2: '95', wt: '166', bmi: '27.6' },
    meds: { name: 'Sumatriptan', detail: '50 mg \u00b7 PO \u00b7 PRN onset' },
    pmh: { name: 'Migraine', code: 'SNOMED 37796009' },
    allergies: [],
    family: [
      { rel: 'Mother', cond: 'Type 2 diabetes', age: '52' },
      { rel: 'Father', cond: 'Coronary artery disease', age: '61' },
      { rel: 'Sister', cond: 'Asthma', age: '' },
    ],
    social: [
      { k: 'Tobacco use', v: 'Never smoker' },
      { k: 'Alcohol', v: 'Social, 2\u20133/week' },
      { k: 'Occupation', v: 'Teacher' },
    ],
  };

  const byId = (id) => patients.find(p => p.id === id);

  window.DATA = { patients, visits, team, schedule, activity, icdCodes, transcript, soap, structured, byId };
})();
