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

  function CommunityTemplates({ go, open }) {
    const [page, setPage] = React.useState(1);
    const { live, list } = useLiveTemplates();
    const cards = live
      ? (list || []).filter(t => t.isCommunity).map(t => ({ id: t.id, type: CAT_LABEL[t.category] || 'Note', title: t.name, author: 'Fanoni', role: (t.description || 'Community template'), uses: null }))
      : TEMPLATES;
    const pageBtn = (n) => React.createElement('button', { key: n, onClick: () => setPage(n), style: {
      minWidth: 38, height: 38, borderRadius: 10, border: `1px solid ${page === n ? 'var(--o-200)' : 'transparent'}`, cursor: 'pointer',
      background: page === n ? 'var(--o-50)' : 'transparent', color: page === n ? 'var(--o-700)' : 'var(--ink-2)', fontWeight: 600, fontSize: 14 } }, n);
    return React.createElement('div', null,
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 18 } },
        React.createElement('a', { onClick: () => go('templates'), style: { cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 } }, React.createElement(Icon, { name: 'chevL', size: 15 }), 'My templates')),
      React.createElement('h1', { className: 'serif', style: { fontSize: 46, fontWeight: 600, textAlign: 'center', letterSpacing: '-0.02em', marginBottom: 26 } }, 'Template Community'),
      React.createElement('div', { style: { display: 'flex', justifyContent: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 32 } },
        React.createElement(FilterChip, { label: 'Sort', value: 'Most Popular' }),
        React.createElement(FilterChip, { label: 'Location', value: 'All' }),
        React.createElement(FilterChip, { label: 'Specialty', value: 'All' }),
        React.createElement(FilterChip, { label: 'Category', value: 'All' })),
      live && list === null && React.createElement('p', { style: { textAlign: 'center', color: 'var(--muted)' } }, 'Loading templates\u2026'),
      live && list && cards.length === 0 && React.createElement('p', { style: { textAlign: 'center', color: 'var(--muted)' } }, 'No community templates published yet.'),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 18 } },
        cards.map(t => React.createElement(TemplateCard, { key: t.id, tpl: t, open }))),
      !live && React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 36 } },
        React.createElement('button', { className: 'btn btn-quiet', disabled: page === 1, style: { opacity: page === 1 ? .4 : 1 } }, React.createElement(Icon, { name: 'chevL', size: 15 }), 'Previous'),
        [1, 2, 3, 4, 5].map(pageBtn),
        React.createElement('span', { style: { color: 'var(--faint)', padding: '0 4px' } }, '\u2026'),
        pageBtn(124),
        React.createElement('button', { className: 'btn btn-quiet', onClick: () => setPage(p => Math.min(124, p + 1)) }, 'Next', React.createElement(Icon, { name: 'chevR', size: 15 }))),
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

    return React.createElement('div', null,
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 22 } },
        React.createElement('a', { onClick: () => go('community'), style: { cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 } }, React.createElement(Icon, { name: 'chevL', size: 15 }), 'Template Community')),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 260px', gap: 36, alignItems: 'start' } },
        React.createElement('div', null,
          React.createElement('h1', { className: 'serif', style: { fontSize: 42, fontWeight: 600, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: 14 } }, tpl.flag && React.createElement('span', null, tpl.flag), tpl.title),
          React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '18px 44px', marginTop: 24, paddingBottom: 28, borderBottom: '1px solid var(--line)' } },
            meta('Created by', tpl.author), meta('Specialty', tpl.specialty), meta('Last edited', live ? fmtDay(lt && lt.updatedAt) : '02/06/2026'), meta('Uses', tpl.uses == null ? '\u2014' : `${tpl.uses.toLocaleString()} times`)),
          React.createElement('h3', { style: { fontSize: 19, margin: '28px 0 12px' } }, 'About this template'),
          React.createElement('p', { style: { fontSize: 15, color: 'var(--ink-2)', lineHeight: 1.7 } }, about),
          React.createElement('h3', { style: { fontSize: 19, margin: '32px 0 14px' } }, 'Preview template'),
          React.createElement('div', { className: 'card', style: { padding: 8 } },
            React.createElement('div', { style: { display: 'flex', gap: 6, background: 'var(--bg-2)', padding: 5, borderRadius: 12, marginBottom: 4 } },
              [['example', 'Example note', 'fileText'], ['structure', 'Template structure', 'template']].map(([id, label, icon]) =>
                React.createElement('button', { key: id, onClick: () => setTab(id), style: {
                  flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '11px', borderRadius: 8, border: 'none', cursor: 'pointer',
                  background: tab === id ? 'var(--surface)' : 'transparent', color: tab === id ? 'var(--o-700)' : 'var(--ink-2)', fontWeight: 600, fontSize: 14, boxShadow: tab === id ? 'var(--sh-sm)' : 'none' } },
                  React.createElement(Icon, { name: icon, size: 16 }), label))),
            React.createElement('div', { style: { padding: '22px 24px' } },
              tab === 'example'
                ? example.map((line, i) => React.createElement('p', { key: i, style: { fontSize: 14.5, color: line.endsWith(':') || !line.startsWith('-') && line.length < 40 ? 'var(--ink)' : 'var(--ink-2)', fontWeight: line.endsWith(':') ? 600 : 400, lineHeight: 1.6, marginBottom: 10 } }, line))
                : structure.map((s, i) => React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderTop: i ? '1px solid var(--line)' : 'none' } },
                    React.createElement('span', { className: 'mono', style: { fontSize: 12, fontWeight: 700, color: 'var(--o-700)', background: 'var(--o-50)', border: '1px solid var(--o-100)', borderRadius: 7, width: 26, height: 26, display: 'grid', placeItems: 'center' } }, i + 1),
                    React.createElement('span', { style: { fontSize: 15, fontWeight: 500 } }, s))),
            )),
        ),
        React.createElement('div', { style: { position: 'sticky', top: 24, display: 'flex', flexDirection: 'column', gap: 26 } },
          React.createElement('button', { onClick: live ? () => dupTemplate(templateId, () => go('templates')) : undefined, className: 'btn btn-primary', style: { justifyContent: 'center', padding: '14px', fontSize: 15 } }, React.createElement(Icon, { name: 'plus', size: 17 }), 'Add to my library'),
          React.createElement('div', null,
            React.createElement('h4', { style: { fontSize: 16, marginBottom: 12 } }, 'Tags'),
            React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8 } },
              [tpl.specialty, tpl.type].map((t, i) => React.createElement('span', { key: i, className: 'badge', style: { background: 'var(--o-50)', color: 'var(--o-700)', border: '1px solid var(--o-100)', padding: '6px 12px', fontSize: 13 } }, t)))),
          React.createElement('div', null,
            React.createElement('h4', { style: { fontSize: 16, marginBottom: 12 } }, 'Share'),
            React.createElement('div', { style: { display: 'flex', gap: 10 } }, shareBtn('link'), shareBtn('linkedin'), shareBtn('mail'))),
        ),
      ),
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
        React.createElement('div', { style: { width: 230, background: '#fff', borderRadius: 10, padding: '16px 18px', boxShadow: '0 12px 30px rgba(74,37,17,.22)', textAlign: 'left', position: 'relative' } },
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

  function MyTemplates({ go, open }) {
    const [tab, setTab] = React.useState('all');
    const [q, setQ] = React.useState('');
    const { live, list, refresh } = useLiveTemplates();
    const tabs = [{ id: 'all', label: 'All' }, { id: 'notes', label: 'Notes', icon: 'pencil' }, { id: 'docs', label: 'Docs', icon: 'file' }, { id: 'forms', label: 'Forms', icon: 'form' }];
    const typeFor = { notes: 'Note', docs: 'Document' };
    let rows = live
      ? (list || []).filter(t => !t.archivedAt).map(t => ({
          id: t.id, title: t.name, type: CAT_LABEL[t.category] || 'Note',
          edited: fmtDay(t.updatedAt), used: '\u2014',
          creator: t.isCommunity ? 'Fanoni' : 'Your clinic',
          vis: t.isCommunity ? 'Everyone' : 'Clinic', isCommunity: t.isCommunity,
        }))
      : LIB.filter(r => tab === 'all' ? true : r.type === typeFor[tab]);
    if (q.trim()) rows = rows.filter(r => r.title.toLowerCase().includes(q.toLowerCase()));
    const createTemplate = () => {
      if (!live) return;
      const base = (list || []).find(t => t.isCommunity && t.isDefault) || (list || []).find(t => t.isCommunity) || (list || [])[0];
      if (!base) { window.fanoniToast('No base template', { body: 'No template available to copy yet.' }); return; }
      dupTemplate(base.id, (t) => { refresh(); if (open) open(t.id); });
    };

    return React.createElement('div', null,
      React.createElement(PageHead, { title: 'My Templates',
        actions: [
          React.createElement('button', { key: 'b', onClick: () => go('community'), className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'globe', size: 16 }), 'Browse community'),
          React.createElement('button', { key: 'c', onClick: createTemplate, className: 'btn btn-primary' }, React.createElement(Icon, { name: 'plus', size: 17 }), 'Create template'),
        ] }),

      // tabs
      React.createElement('div', { style: { display: 'flex', gap: 6, borderBottom: '1px solid var(--line)', marginBottom: 28 } },
        tabs.map(t => React.createElement('button', { key: t.id, onClick: () => setTab(t.id), style: {
          display: 'flex', alignItems: 'center', gap: 7, padding: '10px 14px', border: 'none', background: 'transparent', cursor: 'pointer',
          fontSize: 14.5, fontWeight: 600, color: tab === t.id ? 'var(--ink)' : 'var(--muted)',
          borderBottom: `2px solid ${tab === t.id ? 'var(--brand)' : 'transparent'}`, marginBottom: -1 } },
          t.icon && React.createElement(Icon, { name: t.icon, size: 16 }), t.label)),
      ),

      tab === 'forms'
        ? React.createElement(FormsEmpty)
        : React.createElement(React.Fragment, null,
            // favourites
            React.createElement('h3', { style: { fontSize: 17, marginBottom: 14 } }, 'Favourites'),
            React.createElement('button', { style: { width: 200, height: 124, borderRadius: 'var(--r-lg)', border: '1.5px dashed var(--line-2)', background: 'var(--surface)', display: 'grid', placeItems: 'center', cursor: 'pointer', marginBottom: 32, transition: 'border-color .15s, background .15s' },
              onMouseEnter: e => { e.currentTarget.style.borderColor = 'var(--o-300)'; e.currentTarget.style.background = 'var(--o-50)'; },
              onMouseLeave: e => { e.currentTarget.style.borderColor = 'var(--line-2)'; e.currentTarget.style.background = 'var(--surface)'; } },
              React.createElement(Icon, { name: 'plus', size: 26, color: 'var(--faint)' })),

            // library
            React.createElement('h3', { style: { fontSize: 17, marginBottom: 14 } }, 'Library'),
            React.createElement('div', { style: { display: 'flex', gap: 12, marginBottom: 16, alignItems: 'center' } },
              React.createElement('div', { style: { flex: 1, maxWidth: 380, position: 'relative' } },
                React.createElement(Icon, { name: 'search', size: 16, color: 'var(--faint)', style: { position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)' } }),
                React.createElement('input', { className: 'field', placeholder: 'Search for a template', value: q, onChange: e => setQ(e.target.value), style: { paddingLeft: 40 } })),
              React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, React.createElement(Icon, { name: 'calendar', size: 16, color: 'var(--muted)' }), 'Date', React.createElement(Icon, { name: 'chevD', size: 14, color: 'var(--muted)' })),
              React.createElement('button', { className: 'btn btn-ghost', style: { fontWeight: 500, color: 'var(--ink-2)' } }, React.createElement(Icon, { name: 'user', size: 16, color: 'var(--muted)' }), 'Created by'),
              q.trim() && React.createElement('button', { onClick: () => setQ(''), className: 'btn btn-quiet' }, React.createElement(Icon, { name: 'x', size: 15 }), 'Reset')),

            React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
              React.createElement('div', { style: { display: 'grid', gridTemplateColumns: COLS, gap: 16, padding: '13px 22px', borderBottom: '1px solid var(--line)' } },
                [['Template name'], ['Last edited', 'chevD'], ['Last used'], ['Creator'], ['Visibility'], ['']].map((h, i) =>
                  React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--ink-2)' } }, h[0], h[1] && React.createElement(Icon, { name: h[1], size: 13, color: 'var(--muted)' })))),
              live && list === null
                ? React.createElement('div', { style: { padding: '40px', textAlign: 'center', color: 'var(--muted)' } }, 'Loading templates\u2026')
                : rows.length === 0
                ? React.createElement('div', { style: { padding: '40px', textAlign: 'center', color: 'var(--muted)' } }, 'No templates match your search.')
                : rows.map((m, i) => React.createElement('div', { key: m.id || i, style: { display: 'grid', gridTemplateColumns: COLS, gap: 16, alignItems: 'center', padding: '14px 22px', borderTop: i ? '1px solid var(--line)' : 'none', transition: 'background .12s', cursor: m.id ? 'pointer' : 'default' },
                    onClick: m.id && open ? () => open(m.id) : undefined,
                    onMouseEnter: e => e.currentTarget.style.background = 'var(--surface-2)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
                    React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 } },
                      React.createElement('span', { style: { fontWeight: 600, fontSize: 14.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, m.title),
                      React.createElement(TypeTag, { t: m.type })),
                    React.createElement('div', { className: 'mono', style: { fontSize: 13, color: m.edited === '\u2014' ? 'var(--faint)' : 'var(--ink-2)' } }, m.edited),
                    React.createElement('div', { className: 'mono', style: { fontSize: 13, color: 'var(--faint)' } }, m.used),
                    React.createElement('div', { style: { fontSize: 13.5, color: 'var(--ink-2)' } }, m.creator),
                    React.createElement('div', { style: { fontSize: 13.5, color: 'var(--ink-2)' } }, m.vis),
                    React.createElement('div', { style: { display: 'flex', gap: 2, justifySelf: 'end' }, onClick: e => e.stopPropagation() },
                      React.createElement(RowAction, { icon: 'file', title: 'Duplicate', onClick: m.id ? () => dupTemplate(m.id, refresh) : undefined })))),
            ),
            // pagination
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 24 } },
              React.createElement('button', { className: 'btn btn-quiet', disabled: true, style: { opacity: .4 } }, React.createElement(Icon, { name: 'chevL', size: 15 }), 'Previous'),
              React.createElement('button', { style: { minWidth: 38, height: 38, borderRadius: 10, border: '1px solid var(--o-200)', background: 'var(--o-50)', color: 'var(--o-700)', fontWeight: 600, cursor: 'pointer' } }, '1'),
              React.createElement('button', { className: 'btn btn-quiet' }, 'Next', React.createElement(Icon, { name: 'chevR', size: 15 }))),
          ),
    );
  }

  Object.assign(window, { CommunityTemplates, TemplateDetail, MyTemplates });
})();
