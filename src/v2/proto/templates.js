/* Community templates: browse grid + template detail */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, PageHead = window.PageHead;

  const TEMPLATES = [
    { id: 't1',  type: 'Note',     flag: '\uD83C\uDDEC\uD83C\uDDE7', title: 'NHS GP Consult', author: 'Naveen Nandakumar', role: 'General Practitioner', uses: 7091, specialty: 'General Practitioner' },
    { id: 't2',  type: 'Note',     title: 'Meeting Minutes', author: 'Louise Jones', role: 'Psychologist', uses: 4265, specialty: 'Psychology' },
    { id: 't3',  type: 'Note',     title: 'Initial Clinical Interview', author: 'Olga Lavalle', role: 'Psychologist', uses: 3620, specialty: 'Psychology' },
    { id: 't4',  type: 'Note',     title: 'Psychology Session Notes', author: 'Olga Lavalle', role: 'Psychologist', uses: 3065, specialty: 'Psychology' },
    { id: 't5',  type: 'Note',     title: 'Main template GP consult', author: 'Brett Ogilvie', role: 'General Practitioner', uses: 2869, specialty: 'General Practitioner' },
    { id: 't6',  type: 'Document', title: 'Comprehensive Psychiatric Intake', author: 'Elena del Busto', role: 'Psychiatrist', uses: 2482, specialty: 'Psychiatry' },
    { id: 't7',  type: 'Note',     title: 'Problem Based Primary Clinic Note', author: 'David Janese', role: 'Family Medicine Specialist', uses: 2291, specialty: 'Family Medicine' },
    { id: 't8',  type: 'Document', title: 'ADHD DSM-5 Criteria', author: 'Kieran McLeod', role: 'Psychiatrist', uses: 2152, specialty: 'Psychiatry' },
    { id: 't9',  type: 'Note',     title: 'SOAP Detailed', author: 'Jennifer Guinazzo', role: 'Nurse Practitioner', uses: 2124, specialty: 'Primary Care' },
    { id: 't10', type: 'Document', title: 'Work Excuse letter', author: 'Vict', role: 'Nurse Practitioner', uses: 1945, specialty: 'Primary Care' },
    { id: 't11', type: 'Document', title: 'Case Formulation [4Ps]', author: 'Olga Lavalle', role: 'Psychologist', uses: 1788, specialty: 'Psychology' },
    { id: 't12', type: 'Note',     title: 'Supervision Template', author: 'sheyan gunapala', role: 'Psychologist', uses: 1646, specialty: 'Psychology' },
    { id: 't13', type: 'Note',     title: 'Mental Health Appointment', author: 'Kieran Dang', role: 'General Practitioner', uses: 1627, specialty: 'General Practitioner' },
    { id: 't14', type: 'Note',     title: 'ADHD Assessment', author: 'Ashlee Breen-Ellis', role: 'Psychologist', uses: 1613, specialty: 'Psychology' },
    { id: 't15', type: 'Note',     title: 'Simple Meeting Points and Action Plans', author: 'Melissa Lemon', role: 'General Practitioner', uses: 1420, specialty: 'General Practitioner' },
    { id: 't16', type: 'Note',     title: 'Physio Initial MSK outpatient', author: 'Hugo Henderson', role: 'Physiotherapist', uses: 1352, specialty: 'Physiotherapy' },
    { id: 't17', type: 'Note',     title: 'Progress Notes', author: 'Anonymous', role: 'Psychiatrist', uses: 1209, specialty: 'Psychiatry' },
    { id: 't18', type: 'Note',     title: 'Follow-up', author: 'Dustin Hayes', role: 'Psychiatrist', uses: 1081, specialty: 'Psychiatry' },
  ];
  window.TEMPLATES = TEMPLATES;
  const initials = (n) => n === 'Anonymous' ? 'A' : n.split(' ').filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');

  /* live wiring: templates come from GET /api/templates via the
   * fanoniTemplates bridge. Mock arrays remain the DEV fallback. */
  const CAT_LABEL = { soap: 'SOAP', dap: 'DAP', discharge: 'Discharge', 'h-and-p': 'H&P', 'group-therapy': 'Group therapy', 'initial-interview': 'Initial interview', 'follow-up': 'Follow-up', custom: 'Custom' };
  const fmtDay = (iso) => iso ? new Date(iso).toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' }) : '\u2014';
  function useLiveTemplates() {
    const live = !!window.DATA.live;
    const [list, setList] = React.useState(null);
    const [tick, setTick] = React.useState(0);
    React.useEffect(() => {
      if (!live) return;
      let dead = false;
      window.fanoniTemplates.list().then(l => { if (!dead) setList(l); }).catch(() => { if (!dead) setList([]); });
      return () => { dead = true; };
    }, [live, tick]);
    return { live, list, refresh: () => setTick(t => t + 1) };
  }
  function dupTemplate(id, after) {
    window.fanoniTemplates.duplicate(id)
      .then((t) => { window.fanoniToast('Added to your library', { body: t.name }); if (after) after(t); })
      .catch((e) => window.fanoniToast('Could not copy template', { body: (e && e.message) || 'Try again.' }));
  }

  function Verified() {
    return React.createElement('span', { title: 'Verified', style: { display: 'inline-grid', placeItems: 'center', width: 15, height: 15, borderRadius: '50%', background: 'var(--o-500)', flex: 'none' } },
      React.createElement(Icon, { name: 'check', size: 10, color: '#fff', stroke: 3 }));
  }

  function FilterChip({ label, value }) {
    return React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)', padding: '9px 14px' } },
      React.createElement('span', { style: { color: 'var(--muted)' } }, label),
      React.createElement('span', { style: { fontSize: 12, fontWeight: 600, color: 'var(--o-700)', background: 'var(--o-50)', border: '1px solid var(--o-100)', borderRadius: 99, padding: '2px 9px' } }, value),
      React.createElement(Icon, { name: 'chevD', size: 14, color: 'var(--muted)' }));
  }

  function TemplateCard({ tpl, open }) {
    return React.createElement('button', { onClick: () => open(tpl.id), className: 'card', style: {
      padding: 22, textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 14, transition: 'transform .15s, box-shadow .15s, border-color .15s' },
      onMouseEnter: e => { e.currentTarget.style.transform = 'translateY(-3px)'; e.currentTarget.style.boxShadow = 'var(--sh)'; e.currentTarget.style.borderColor = 'var(--o-150)'; },
      onMouseLeave: e => { e.currentTarget.style.transform = 'none'; e.currentTarget.style.boxShadow = 'var(--sh-sm)'; e.currentTarget.style.borderColor = 'var(--line)'; } },
      React.createElement('div', null,
        React.createElement('span', { className: 'badge', style: { background: 'var(--bg-2)', color: 'var(--muted)', border: '1px solid var(--line-2)', padding: '3px 9px', fontSize: 11 } }, tpl.type),
        React.createElement('h3', { style: { fontSize: 17, marginTop: 12, lineHeight: 1.3, display: 'flex', alignItems: 'center', gap: 8 } }, tpl.flag && React.createElement('span', { style: { fontSize: 16 } }, tpl.flag), tpl.title)),
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11, marginTop: 'auto' } },
        React.createElement(Avatar, { init: initials(tpl.author), size: 36 }),
        React.createElement('div', { style: { flex: 1, minWidth: 0 } },
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 } },
            React.createElement('span', { style: { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, tpl.author), React.createElement(Verified)),
          React.createElement('div', { style: { fontSize: 12.5, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, tpl.role)),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: 'var(--muted)', flex: 'none' } },
          React.createElement(Icon, { name: 'user', size: 14, color: 'var(--faint)' }), tpl.uses == null ? '\u2014' : tpl.uses.toLocaleString())),
    );
  }

  /* Community Templates — rebuilt per Figma 12883:3070: left-aligned
   * title + sub, search, grid of cards (specialty tag, star count,
   * author row, Use button). */
  function CommunityTemplates({ go, open }) {
    const e = React.createElement;
    const { live, list, refresh } = useLiveTemplates();
    const [q, setQ] = React.useState('');
    const MOCK = [
      { id: 'c1', tag: 'Endocrine', stars: '2.4k', title: 'Diabetes follow-up (ADA)', author: 'Dr. M. Cole' },
      { id: 'c2', tag: 'Cardiology', stars: '1.8k', title: 'Heart failure visit', author: 'Dr. R. Singh' },
      { id: 'c3', tag: 'Behavioral', stars: '3.1k', title: 'Depression / PHQ-9', author: 'Dr. L. Ortiz' },
      { id: 'c4', tag: 'OB/GYN', stars: '1.2k', title: 'Prenatal visit', author: 'Dr. A. Kim' },
      { id: 'c5', tag: 'Ortho', stars: '940', title: 'Sports injury / MSK', author: 'Dr. T. Owens' },
      { id: 'c6', tag: 'Primary care', stars: '4.6k', title: 'URI / sick visit', author: 'Dr. P. Shah' },
    ];
    let cards = live
      ? (list || []).filter(t => t.isCommunity).map(t => ({ id: t.id, tag: CAT_LABEL[t.category] || 'Note', stars: '\u2014', title: t.name, author: 'Fanoni', desc: t.description }))
      : MOCK;
    if (q.trim()) cards = cards.filter(c => (c.title + ' ' + c.tag + ' ' + c.author).toLowerCase().includes(q.toLowerCase()));
    const use = (id) => live ? dupTemplate(id, () => go('templates')) : window.fanoniToast('Added to your library');
    return e('div', null,
      e('h1', { style: { fontSize: 30, fontWeight: 700, letterSpacing: '-0.02em' } }, 'Community Templates'),
      e('p', { style: { color: 'var(--muted)', marginTop: 4, marginBottom: 20 } }, 'Templates shared by clinicians on Fanoni'),
      e('div', { style: { position: 'relative', maxWidth: 1100, marginBottom: 20 } },
        e('span', { style: { position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', display: 'inline-flex', pointerEvents: 'none' } },
          e(Icon, { name: 'search', size: 17, color: 'var(--muted)' })),
        e('input', { className: 'field', placeholder: 'Search by specialty, condition, or author\u2026', value: q, onChange: ev => setQ(ev.target.value), style: { paddingLeft: 40, width: '100%' } })),
      live && list === null && e('p', { style: { color: 'var(--muted)' } }, 'Loading templates\u2026'),
      e('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, maxWidth: 1100 } },
        cards.map(c => e('div', { key: c.id, className: 'card', style: { padding: 20, display: 'flex', flexDirection: 'column', gap: 12 } },
          e('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
            e('span', { className: 'badge', style: { background: 'var(--o-50)', color: 'var(--o-700)', border: 'none', padding: '3px 9px', fontSize: 11 } }, c.tag),
            e('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5, color: 'var(--muted)', fontWeight: 600 } },
              e(Icon, { name: 'star', size: 14, color: '#f59e0b' }), c.stars)),
          e('h3', { style: { fontSize: 16, lineHeight: 1.3 } }, c.title),
          e('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginTop: 'auto' } },
            e(Avatar, { init: initials(c.author), size: 28 }),
            e('span', { style: { flex: 1, fontSize: 12.5, color: 'var(--muted)', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, c.author),
            e('button', { onClick: () => (live && open) ? open(c.id) : use(c.id), className: 'btn btn-ghost', style: { padding: '7px 14px', fontSize: 12.5, fontWeight: 600, color: 'var(--o-700)', background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)' } }, 'Use')))),
      ),
      live && list && cards.length === 0 && e('p', { style: { color: 'var(--muted)', marginTop: 14 } }, 'No community templates match.'),
    );
  }

  const ABOUT = "Streamline your consultations with a comprehensive, structured framework for documenting patient encounters — whether face-to-face or via telephone. Capture essential details from the patient's history, including presenting complaints, ideas, concerns, expectations (ICE), and relevant risk factors. Easily record examination findings, vital signs, and any investigations. The template guides you through forming a clinical impression, listing diagnoses, and outlining a clear management plan — including investigations, treatments, referrals, and crucial safety-netting advice.";
  const EXAMPLE = [
    'Clinician Specialty: General Practitioner', 'F2F', 'Seen alone', 'Current issues', 'History:',
    '- History of presenting complaints: Mr. John Smith, a 45-year-old male, presents with a 3-day history of a productive cough, clear sputum, and mild shortness of breath. He reports associated generalised fatigue and a low-grade fever (max 38.2\u00B0C) managed with paracetamol. Symptoms started after attending a crowded concert. Denies chest pain, haemoptysis, or significant wheezing.',
    '- ICE: Mr. Smith is concerned he might have a chest infection and hopes for antibiotics so he can return to work.',
    '- Red Flag: No reported haemoptysis, severe chest pain, stridor, or significant increase in shortness of breath at rest.',
    '- Risk Factors: Smokes 5\u201310 cigarettes/day for 20 years. No known history of asthma or COPD.',
    '- PMH/PSH: Hypertension well-controlled on medication for 5 years. No significant surgical history.',
    '- DH: Amlodipine 5mg OD. Paracetamol PRN for fever.', '- Allergies: Penicillin (rash).',
    'Examination:', '- Vital signs: T 37.8\u00B0C, Sats 96% on room air, HR 88 bpm, BP 132/84 mmHg, RR 18 breaths/min.',
  ];
  const STRUCTURE = ['Clinician Specialty', 'Consultation type & attendance', 'Current issues', 'History (HPC, ICE, Red Flags, Risk Factors)', 'PMH / PSH', 'Drug History & Allergies', 'Family & Social History', 'Examination & Vital signs', 'Investigations', 'Clinical Impression & Diagnoses', 'Management Plan', 'Safety-netting advice'];

  function TemplateDetail({ templateId, go }) {
    const live = !!window.DATA.live;
    const [lt, setLt] = React.useState(null);
    const [lerr, setLerr] = React.useState(null);
    React.useEffect(() => {
      if (!live || !templateId) return;
      let dead = false;
      window.fanoniTemplates.get(templateId).then(t => { if (!dead) setLt(t); }).catch(e => { if (!dead) setLerr((e && e.message) || 'Template not found.'); });
      return () => { dead = true; };
    }, [live, templateId]);
    const tpl = live
      ? (lt ? { id: lt.id, type: CAT_LABEL[lt.category] || 'Note', title: lt.name, author: lt.isCommunity ? 'Fanoni' : 'Your clinic', role: '', uses: null, specialty: CAT_LABEL[lt.category] || 'Custom', flag: null } : null)
      : (TEMPLATES.find(t => t.id === templateId) || TEMPLATES[0]);
    const about = live ? ((lt && lt.description) || 'A structured note template. The pipeline follows each section\u2019s instructions when drafting the note.') : ABOUT;
    const structure = live ? ((lt && lt.sections) || []).map(sec => sec.label) : STRUCTURE;
    /* section rows carry the real prompt hint when present (Figma sub line). */
    const structureRows = live
      ? ((lt && lt.sections) || []).map(sec => ({ label: sec.label, hint: sec.prompt_hint || '' }))
      : STRUCTURE.map(label => ({ label, hint: '' }));
    const example = live ? ((lt && lt.sections) || []).map(sec => `${sec.label}: ${sec.prompt_hint || ''}`) : EXAMPLE;
    const [tab, setTab] = React.useState(live ? 'structure' : 'example');
    if (live && lerr) return React.createElement('div', { className: 'card', style: { padding: 56, textAlign: 'center' } },
      React.createElement('h3', { style: { fontSize: 19 } }, 'Template not found'),
      React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8 } }, lerr),
      React.createElement('button', { onClick: () => go('templates'), className: 'btn btn-primary', style: { marginTop: 18 } }, 'Back to templates'));
    if (live && !tpl) return React.createElement('p', { style: { color: 'var(--muted)', padding: 40, textAlign: 'center' } }, 'Loading template\u2026');
    const meta = (k, v) => React.createElement('div', null,
      React.createElement('div', { className: 'label-eyebrow', style: { fontSize: 10.5, whiteSpace: 'nowrap' } }, k),
      React.createElement('div', { style: { fontSize: 14.5, fontWeight: 600, marginTop: 5 } }, v));
    const shareBtn = (icon) => React.createElement('button', { className: 'btn-quiet', style: { border: '1px solid var(--line-2)', width: 38, height: 38, borderRadius: 10, display: 'grid', placeItems: 'center', background: 'var(--surface)' } },
      React.createElement(Icon, { name: icon, size: 17, color: 'var(--ink-2)' }));

    const e = React.createElement;
    /* status pills \u2014 rendered only from real flags (never fabricated). */
    const pill = (text, on) => e('span', { className: 'badge', style: {
      background: on ? 'var(--o-50)' : 'var(--bg-2)', color: on ? 'var(--brand)' : 'var(--ink-2)',
      border: 'none', borderRadius: 'var(--r-pill)', padding: '4px 9px', fontSize: 11.5, fontWeight: 600 } }, text);
    /* a labeled settings row styled as a select chip (display of real values). */
    const settingRow = (label, value) => e('div', { style: { display: 'flex', flexDirection: 'column', gap: 7 } },
      e('span', { style: { fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)' } }, label),
      e('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
        background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--r)', padding: '12px 14px' } },
        e('span', { style: { fontSize: 14, color: value === '\u2014' ? 'var(--muted)' : 'var(--ink)' } }, value),
        e(Icon, { name: 'chevD', size: 14, color: 'var(--muted)' })));
    /* sub line built from real parts only. */
    const subParts = [tpl.type];
    if (!live) subParts.push('English');
    if ((live ? (lt && lt.isDefault) : true)) subParts.push(live ? null : 'Default');
    const editedTxt = live ? fmtDay(lt && lt.updatedAt) : '02/06/2026';
    const sub = subParts.filter(Boolean).join(' \u00b7 ') + ' \u00b7 Last edited ' + editedTxt;

    return e('div', null,
      /* breadcrumb row \u2014 MY TEMPLATES \u203a <name> + integrated viewer/editor actions */
      e('div', { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20, flexWrap: 'wrap' } },
        e('a', { onClick: () => go('community'), style: { cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', letterSpacing: '.02em' } },
          e(Icon, { name: 'chevL', size: 14 }), 'MY TEMPLATES'),
        e('span', { style: { color: 'var(--faint)', fontSize: 12 } }, '\u203a'),
        e('span', { style: { fontSize: 11.5, fontWeight: 600, color: 'var(--ink-2)', letterSpacing: '.02em', textTransform: 'uppercase' } }, tpl.title),
        e('div', { style: { flex: 1 } }),
        e('button', { onClick: live ? () => dupTemplate(templateId, () => go('templates')) : undefined, className: 'btn btn-ghost', style: { padding: '9px 14px', fontSize: 13.5 } }, 'Duplicate'),
        !live && e('button', { className: 'btn btn-ghost', style: { padding: '9px 14px', fontSize: 13.5 } }, 'Set as default'),
        e('button', { onClick: live ? () => dupTemplate(templateId, () => go('templates')) : undefined, className: 'btn btn-primary', style: { padding: '9px 14px', fontSize: 13.5 } },
          e(Icon, { name: 'plus', size: 16 }), 'Add to my library')),
      /* header card */
      e('div', { className: 'card', style: { borderRadius: 'var(--r-lg)', padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 20 } },
        e('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
          e('h1', { style: { fontSize: 22, fontWeight: 700, letterSpacing: '-0.01em', display: 'flex', alignItems: 'center', gap: 12 } }, tpl.flag && e('span', null, tpl.flag), tpl.title),
          e('p', { style: { fontSize: 13.5, color: '#64748b' } }, sub)),
        e('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
          (live ? (lt && lt.isDefault) : true) && pill('Default', true),
          pill(live ? (lt && lt.isCommunity ? 'Community' : 'Shared with clinic') : 'Shared with clinic', false),
          tpl.uses != null && pill(`Used in ${tpl.uses.toLocaleString()} visits`, false))),
      /* two-column editor: Note sections (left) + Template settings (right) */
      e('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 700px) 388px', gap: 20, alignItems: 'start', maxWidth: 1108 } },
        /* LEFT \u2014 Note sections card (hosts the preserved Example/Structure tabs + About) */
        e('div', { className: 'card', style: { borderRadius: 'var(--r-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 } },
          e('div', null,
            e('h3', { style: { fontSize: 16, fontWeight: 600 } }, 'Note sections'),
            e('p', { style: { fontSize: 13, color: '#64748b', marginTop: 2 } }, 'The pipeline follows these instructions when drafting each section.')),
          /* preserved Example / Structure tabs */
          e('div', { style: { display: 'flex', gap: 6, background: 'var(--bg-2)', padding: 5, borderRadius: 12 } },
            [['example', 'Example note', 'fileText'], ['structure', 'Template structure', 'template']].map(([id, label, icon]) =>
              e('button', { key: id, onClick: () => setTab(id), style: {
                flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '11px', borderRadius: 8, border: 'none', cursor: 'pointer',
                background: tab === id ? 'var(--surface)' : 'transparent', color: tab === id ? 'var(--o-700)' : 'var(--ink-2)', fontWeight: 600, fontSize: 14, boxShadow: tab === id ? 'var(--sh-sm)' : 'none' } },
                e(Icon, { name: icon, size: 16 }), label))),
          tab === 'example'
            ? e('div', null, example.map((line, i) => e('p', { key: i, style: { fontSize: 14.5, color: line.endsWith(':') || !line.startsWith('-') && line.length < 40 ? 'var(--ink)' : 'var(--ink-2)', fontWeight: line.endsWith(':') ? 600 : 400, lineHeight: 1.6, marginBottom: 10 } }, line)))
            : e('div', null, structureRows.map((s, i) => e('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 14, background: 'var(--bg-2)', borderRadius: 12, padding: '14px 16px', marginBottom: 10 } },
                e('span', { style: { color: 'var(--faint)', fontSize: 16, flex: 'none', cursor: 'grab' } }, '\u2261'),
                e('span', { className: 'mono', style: { fontSize: 13, fontWeight: 700, color: 'var(--o-700)', background: 'var(--o-50)', borderRadius: 'var(--r-sm)', padding: '5px 10px', flex: 'none' } }, (s.label[0] || (i + 1)).toString().toUpperCase()),
                e('div', { style: { flex: 1, minWidth: 0 } },
                  e('div', { style: { fontSize: 14, fontWeight: 600 } }, s.label),
                  s.hint && e('div', { style: { fontSize: 12.5, color: '#64748b', marginTop: 3, lineHeight: 1.4 } }, s.hint)),
                e('span', { style: { fontSize: 13, fontWeight: 600, color: 'var(--o-700)', cursor: 'pointer', flex: 'none' } }, 'Edit')))),
          !live && e('button', { className: 'btn btn-ghost', style: { alignSelf: 'flex-start', padding: '9px 14px', fontSize: 13.5 } }, e(Icon, { name: 'plus', size: 15 }), 'Add section'),
          /* preserved About copy */
          e('div', { style: { borderTop: '1px solid var(--line)', paddingTop: 14, marginTop: 2 } },
            e('h3', { style: { fontSize: 15, fontWeight: 600, marginBottom: 8 } }, 'About this template'),
            e('p', { style: { fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.7 } }, about))),
        /* RIGHT \u2014 Template settings card + preserved Tags / Share */
        e('div', { style: { display: 'flex', flexDirection: 'column', gap: 20 } },
          e('div', { className: 'card', style: { borderRadius: 'var(--r-lg)', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 } },
            e('h3', { style: { fontSize: 16, fontWeight: 600 } }, 'Template settings'),
            settingRow('Specialty', tpl.specialty || '\u2014'),
            settingRow('Documentation language', live ? '\u2014' : 'English (en)'),
            settingRow('Visibility', live ? (lt && lt.isCommunity ? 'Community' : 'Everyone at clinic') : 'Just me'),
            settingRow('Default for visit type', tpl.type || '\u2014')),
          e('div', { className: 'card', style: { borderRadius: 'var(--r-lg)', padding: 20 } },
            e('h4', { style: { fontSize: 15, fontWeight: 600, marginBottom: 12 } }, 'Tags'),
            e('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
              [tpl.specialty, tpl.type].map((t, i) => e('span', { key: i, className: 'badge', style: { background: 'var(--o-50)', color: 'var(--o-700)', border: '1px solid var(--o-100)', padding: '6px 12px', fontSize: 13 } }, t)))),
          /* #134 — sharing isn't built (no API); show the demo card in preview only. */
          !live && e('div', { className: 'card', style: { borderRadius: 'var(--r-lg)', padding: 20 } },
            e('h4', { style: { fontSize: 15, fontWeight: 600, marginBottom: 12 } }, 'Share'),
            e('div', { style: { display: 'flex', gap: 10 } }, shareBtn('link'), shareBtn('linkedin'), shareBtn('mail'))))),
    );
  }

  /* My Templates — tabs, favourites, library table, forms empty state */
  const LIB = [
    { title: 'Work Excuse letter', type: 'Document', edited: '05/25/2026', used: '\u2014', creator: 'Community', vis: 'Just me' },
    { title: 'Generic Referral Letter', type: 'Document', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'SOAP Note', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'H & P (Including Issues)', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'Patient Explainer Letter', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'Brainstorm Meeting Note', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'Case Review / Clinical Supervision Note', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'Clinic Capacity / Utilisation Meeting Note', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'Consultant Catch-up Meeting Note', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'Family Meeting / Case Conference Note', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
    { title: 'General Meeting Note', type: 'Note', edited: '\u2014', used: '\u2014', creator: 'Fanoni', vis: 'Just me' },
  ];
  const COLS = 'minmax(0, 1fr) 130px 100px 150px 110px 120px';

  function TypeTag({ t }) {
    return React.createElement('span', { className: 'badge', style: { background: 'var(--bg-2)', color: 'var(--muted)', border: '1px solid var(--line-2)', padding: '2px 8px', fontSize: 11, fontWeight: 600 } }, t);
  }
  function RowAction({ icon, title, onClick }) {
    return React.createElement('button', { title, onClick, className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center', background: 'transparent' },
      onMouseEnter: e => e.currentTarget.style.background = 'var(--bg-2)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
      React.createElement(Icon, { name: icon, size: 16, color: 'var(--muted)' }));
  }

  function FormsEmpty() {
    return React.createElement('div', { style: { display: 'grid', placeItems: 'center', padding: '60px 24px 40px', textAlign: 'center' } },
      React.createElement('div', { style: { width: 360, height: 200, borderRadius: 18, background: 'linear-gradient(150deg, var(--o-200), var(--o-400))', display: 'grid', placeItems: 'center', position: 'relative', overflow: 'hidden', marginBottom: 28 } },
        React.createElement('div', { style: { position: 'absolute', inset: 0, background: 'radial-gradient(300px 160px at 80% 120%, rgba(255,255,255,.25), transparent 60%)' } }),
        React.createElement('div', { style: { width: 230, background: '#fff', borderRadius: 10, padding: '16px 18px', boxShadow: '0 12px 30px rgba(15,23,42,.18)', textAlign: 'left', position: 'relative' } },
          React.createElement('div', { className: 'serif', style: { fontSize: 16, fontWeight: 600, textAlign: 'center', marginBottom: 12 } }, 'Patient Form'),
          ['First name', 'Surname'].map((f, i) => React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'flex-end', gap: 8, marginBottom: 9 } },
            React.createElement('span', { style: { fontSize: 10.5, color: 'var(--ink-2)', flex: 'none', whiteSpace: 'nowrap' } }, f),
            React.createElement('span', { style: { flex: 1, borderBottom: '1px solid var(--line-2)', height: 11 } }))),
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 10.5, color: 'var(--ink-2)' } }, 'Gender',
            ['Female', 'Male', 'Other'].map((g, i) => React.createElement('span', { key: i, style: { display: 'inline-flex', alignItems: 'center', gap: 3 } },
              React.createElement('span', { style: { width: 9, height: 9, border: '1px solid var(--line-2)', borderRadius: 2, display: 'inline-block' } }), g))))),
      React.createElement('h2', { className: 'serif', style: { fontSize: 30, fontWeight: 600, letterSpacing: '-0.01em', lineHeight: 1.15 } }, 'Fill out your forms instantly'),
      React.createElement('p', { style: { color: 'var(--muted)', marginTop: 10, maxWidth: 340, lineHeight: 1.55 } }, "It's like magic! Don't waste your time manually filling out forms."),
      window.DATA.live
        ? React.createElement('span', { className: 'badge', style: { marginTop: 22, background: 'var(--o-50)', color: 'var(--o-700)', border: '1px solid var(--o-100)', padding: '10px 16px', fontSize: 13.5 } }, 'Forms are coming soon')
        : React.createElement('button', { className: 'btn btn-primary', style: { marginTop: 22, padding: '13px 22px' } }, 'Create a Form template'));
  }

  /* My Templates mobile (Figma 12883:2840): below 820px each template
   * collapses from a tall vertical card into a compact horizontal list
   * row — 38px light-blue icon box + title/usage column. The description
   * is hidden (visual only; the node + Edit affordance stay functional). */
  const MYTPL_MOBILE_CSS = [
    '@media (max-width:820px){',
    '.fanoni-v2 .mytpl-grid{gap:10px !important;max-width:100% !important;}',
    '.fanoni-v2 .mytpl-card{flex-direction:row !important;align-items:center !important;gap:12px !important;padding:13px 14px !important;border-radius:var(--r) !important;}',
    '.fanoni-v2 .mytpl-top{display:contents !important;}',
    '.fanoni-v2 .mytpl-ib{width:38px !important;height:38px !important;min-width:38px !important;border-radius:10px !important;background:#ebf3fc !important;border:none !important;margin-bottom:0 !important;order:0;}',
    '.fanoni-v2 .mytpl-body{display:flex !important;flex-direction:column !important;gap:2px !important;flex:1 1 0 !important;min-width:0;order:1;}',
    '.fanoni-v2 .mytpl-title{font-size:14.5px !important;}',
    '.fanoni-v2 .mytpl-desc{display:none !important;}',
    '.fanoni-v2 .mytpl-foot{margin-top:0 !important;justify-content:flex-start !important;gap:10px !important;}',
    '.fanoni-v2 .mytpl-use{font-size:12px !important;color:var(--muted) !important;}',
    '.fanoni-v2 .mytpl-card > button{order:2;align-self:center;}',
    '}'
  ].join('');

  /* My Templates — rebuilt per Figma 12883:2357: a simple card grid
   * (name, description, usage line, Edit) + "New template". */
  function MyTemplates({ go, open }) {
    const e = React.createElement;
    const { live, list, refresh } = useLiveTemplates();
    const rel = (iso) => {
      if (!iso) return '';
      const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
      return d < 1 ? 'today' : d === 1 ? '1d ago' : `${d}d ago`;
    };
    const MOCK = [
      { id: 'm1', title: 'SOAP \u2014 General', desc: 'Standard subjective, objective, assessment, plan.', use: 'Used 142\u00d7 \u00b7 2d ago' },
      { id: 'm2', title: 'Follow-up visit', desc: 'Brief interval-history follow-up note.', use: 'Used 88\u00d7 \u00b7 5d ago' },
      { id: 'm3', title: 'Annual physical', desc: 'Comprehensive exam with health maintenance.', use: 'Used 31\u00d7 \u00b7 1d ago' },
      { id: 'm4', title: 'Procedure note', desc: 'Pre/post procedure with indications & technique.', use: 'Used 30\u00d7 \u00b7 2w ago' },
      { id: 'm5', title: 'Telehealth visit', desc: 'Remote visit with consent & modality note.', use: 'Used 24\u00d7 \u00b7 3w ago' },
      { id: 'm6', title: 'Pediatric well-child', desc: 'Growth, milestones, immunizations.', use: 'Used 19\u00d7 \u00b7 1mo ago' },
    ];
    const cards = live
      ? (list || []).filter(t => !t.archivedAt).map(t => ({ id: t.id, title: t.name, desc: t.description || (CAT_LABEL[t.category] || 'Note') + ' template.', use: `Edited ${rel(t.updatedAt)}` + (t.isDefault ? ' \u00b7 default' : ''), fav: !!t.isFavourite }))
      : MOCK;
    const toggleFav = (c) => {
      if (!live) return;
      const op = c.fav ? window.fanoniTemplates.unfavourite(c.id) : window.fanoniTemplates.favourite(c.id);
      op.then(() => refresh()).catch((e) => window.fanoniToast('Could not update favourite', { body: (e && e.message) || '', tone: 'error' }));
    };
    const createTemplate = () => {
      if (!live) { window.fanoniToast('New template'); return; }
      const base = (list || []).find(t => t.isCommunity && t.isDefault) || (list || []).find(t => t.isCommunity) || (list || [])[0];
      if (!base) { window.fanoniToast('No base template', { body: 'No template available to copy yet.' }); return; }
      dupTemplate(base.id, (t) => { refresh(); if (open) open(t.id); });
    };
    return e('div', null,
      e('style', null, MYTPL_MOBILE_CSS),
      e(PageHead, { title: 'My Templates', sub: 'Note templates your clinic uses', actions: [
        e('button', { key: 'b', onClick: () => go('community'), className: 'btn btn-ghost' }, e(Icon, { name: 'globe', size: 16 }), 'Browse community'),
        e('button', { key: 'c', onClick: createTemplate, className: 'btn btn-primary' }, e(Icon, { name: 'plus', size: 16 }), 'New template'),
      ] }),
      live && list === null && e('p', { style: { color: 'var(--muted)' } }, 'Loading templates\u2026'),
      e('div', { className: 'mytpl-grid', style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, maxWidth: 1100 } },
        cards.map(c => e('div', { key: c.id, className: 'card mytpl-card', style: { padding: 20, display: 'flex', flexDirection: 'column', gap: 12, position: 'relative' } },
          e('div', { className: 'mytpl-top', style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' } },
            e('div', { className: 'mytpl-ib', style: { width: 40, height: 40, borderRadius: 11, background: 'var(--o-50)', border: '1px solid var(--o-100)', display: 'grid', placeItems: 'center', marginBottom: 2 } },
              e(Icon, { name: 'fileText', size: 20, color: 'var(--o-600)' })),
            live && e('button', { onClick: () => toggleFav(c), 'aria-label': c.fav ? 'Unfavourite' : 'Favourite', 'aria-pressed': !!c.fav,
              className: 'btn-quiet', style: { border: 'none', width: 30, height: 30, borderRadius: 8, display: 'grid', placeItems: 'center', cursor: 'pointer', background: 'transparent' } },
              e(Icon, { name: 'star', size: 17, color: c.fav ? 'var(--o-500)' : 'var(--faint)', fill: c.fav ? 'var(--o-500)' : 'none' }))),
          e('div', { className: 'mytpl-body', style: { display: 'contents' } },
            e('h3', { className: 'mytpl-title', style: { fontSize: 16 } }, c.title),
            e('p', { className: 'mytpl-desc', style: { fontSize: 13, color: 'var(--muted)', lineHeight: 1.5, flex: 1 } }, c.desc),
            e('div', { className: 'mytpl-foot', style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 } },
              e('span', { className: 'mytpl-use', style: { fontSize: 12, color: 'var(--faint)' } }, c.use),
              e('a', { onClick: () => open && open(c.id), style: { fontSize: 12.5, fontWeight: 700, color: 'var(--o-700)', cursor: 'pointer' } }, 'Edit'))))),
      ),
      live && list && cards.length === 0 && e('p', { style: { color: 'var(--muted)', marginTop: 14 } }, 'No templates yet \u2014 copy one from the community.'),
    );
  }

  Object.assign(window, { CommunityTemplates, TemplateDetail, MyTemplates });
})();
