/* Visit detail — signed (full transcript+SOAP) & draft (structured data) */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, StatusBadge = window.StatusBadge, Pill = window.Pill, Waveform = window.Waveform;
  const D = window.DATA;

  function Transcript({ lines, highlight = [] }) {
    const fx = window.useFx();
    return React.createElement('div', { className: 'card', style: { overflow: 'hidden', alignSelf: 'start' } },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 22px', borderBottom: '1px solid var(--line)' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 16 } },
          React.createElement('h3', { style: { fontSize: 18 } }, 'Transcript'),
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--muted)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--o-600)' } }), 'Doctor'),
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--muted)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--o-300)' } }), 'Patient'),
        ),
        React.createElement('button', { onClick: () => fx.toast('Transcript copied', { tone: 'info' }), className: 'btn btn-quiet', style: { fontSize: 13.5, padding: '7px 12px' } }, React.createElement(Icon, { name: 'copy', size: 15 }), 'Copy'),
      ),
      React.createElement('div', { style: { maxHeight: 560, overflowY: 'auto' } },
        lines.map((l, i) => {
          const doc = l.who === 'doctor';
          const on = highlight.includes(i);
          return React.createElement('div', { key: i, 'data-line': i, style: { display: 'flex', gap: 16, padding: '16px 22px', borderTop: i ? '1px solid var(--line)' : 'none', background: on ? 'var(--o-100)' : (doc ? 'transparent' : 'var(--surface-2)'), boxShadow: on ? 'inset 3px 0 0 var(--brand)' : 'none', transition: 'background .2s' } },
            React.createElement('div', { style: { width: 76, flex: 'none' } },
              React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700, letterSpacing: '.06em', color: doc ? 'var(--o-700)' : 'var(--o-400)' } },
                React.createElement('span', { className: 'dot', style: { background: doc ? 'var(--o-600)' : 'var(--o-300)' } }), doc ? 'DOCTOR' : 'PATIENT'),
              React.createElement('div', { className: 'mono', style: { fontSize: 11.5, color: 'var(--faint)', marginTop: 4 } }, `[${i}] \u00b7 ${l.t}`)),
            React.createElement('p', { style: { fontSize: 15, color: 'var(--ink)', lineHeight: 1.55 } }, l.text),
          );
        }),
      ),
    );
  }

  function CiteChip({ refs, onClick }) {
    return React.createElement('button', { onClick, title: 'Show source lines', style: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 600, color: 'var(--o-700)', background: 'var(--o-50)', border: '1px solid var(--o-100)', borderRadius: 7, padding: '2px 7px', verticalAlign: 'middle', marginLeft: 8, cursor: onClick ? 'pointer' : 'default' },
      onMouseEnter: e => { if (onClick) e.currentTarget.style.background = 'var(--o-100)'; },
      onMouseLeave: e => { if (onClick) e.currentTarget.style.background = 'var(--o-50)'; } },
      React.createElement(Icon, { name: 'fileText', size: 12 }), refs);
  }

  function SoapNote({ chief, onCite }) {
    const s = D.soap;
    const Section = ({ title, cite, children }) => React.createElement('div', { style: { marginBottom: 22 } },
      React.createElement('div', { className: 'label-eyebrow', style: { color: 'var(--o-700)', marginBottom: 8 } }, title, cite && React.createElement(CiteChip, { refs: cite, onClick: onCite ? () => onCite(cite.split(',').map(x => parseInt(x.trim(), 10))) : null })),
      children);
    const Row = ({ k, v, flag }) => React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '128px 1fr', gap: 14, padding: '7px 0' } },
      React.createElement('div', { style: { fontWeight: 600, fontSize: 14, color: 'var(--ink-2)', display: 'flex', alignItems: 'center', gap: 6 } },
        React.createElement('span', { className: 'dot', style: { background: flag ? '#c98a1e' : 'var(--o-600)' } }), k),
      React.createElement('div', { style: { fontSize: 14.5, color: 'var(--ink)', lineHeight: 1.5 } }, v));

    return React.createElement('div', { className: 'card', style: { overflow: 'hidden', alignSelf: 'start' } },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 24px', borderBottom: '1px solid var(--line)' } },
        React.createElement('h3', { style: { fontSize: 18 } }, 'SOAP note'),
        React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, 'Standard SOAP')),
      React.createElement('div', { style: { padding: 24, maxHeight: 560, overflowY: 'auto' } },
        React.createElement(Section, { title: 'CHIEF COMPLAINT' }, React.createElement('p', { style: { fontSize: 15.5, color: 'var(--ink)' } }, chief)),
        React.createElement(Section, { title: 'HISTORY OF PRESENT ILLNESS', cite: '2, 4, 6' }, React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.65 } }, s.hpi)),
        React.createElement(Section, { title: 'REVIEW OF SYSTEMS' }, s.ros.map((r, i) => React.createElement(Row, { key: i, k: r.sys, v: r.txt, flag: r.flag }))),
        React.createElement(Section, { title: 'PHYSICAL EXAMINATION' }, s.exam.map((r, i) => React.createElement(Row, { key: i, k: r.sys, v: r.txt }))),
        React.createElement('div', { style: { display: 'flex', gap: 10, padding: '16px', borderRadius: 12, background: 'var(--o-50)', border: '1px solid var(--o-100)' } },
          React.createElement(Icon, { name: 'check', size: 17, color: 'var(--o-600)', style: { marginTop: 1, flex: 'none' } }),
          React.createElement('p', { style: { fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5 } },
            React.createElement('b', { style: { color: 'var(--o-700)' } }, 'Confidence indicators'), ' — orange dots are high confidence; amber means review before signing.')),
      ),
    );
  }

  function Accordion({ icon, title, meta, right, children }) {
    const [open, setOpen] = React.useState(false);
    return React.createElement('div', { className: 'card', style: { overflow: 'hidden', alignSelf: 'start' } },
      React.createElement('button', { onClick: () => setOpen(o => !o), style: { display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', padding: '18px 22px', border: 'none', background: 'transparent', cursor: 'pointer' } },
        React.createElement(Icon, { name: 'chevR', size: 17, color: 'var(--muted)', style: { transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .18s' } }),
        React.createElement('h3', { style: { fontSize: 18 } }, title),
        meta && React.createElement('span', { style: { fontSize: 13.5, color: 'var(--muted)' } }, meta),
        React.createElement('span', { style: { flex: 1 } }),
        right,
      ),
      open && children,
    );
  }

  function DataCard({ title, children }) {
    return React.createElement('div', { className: 'card', style: { padding: 22 } },
      React.createElement('div', { className: 'label-eyebrow', style: { marginBottom: 14 } }, title),
      children);
  }

  function StructuredData() {
    const st = D.structured;
    const fx = window.useFx();
    const [icd, setIcd] = React.useState({});
    const decide = (i, code, status) => { setIcd(s => ({ ...s, [i]: status })); fx.toast(status === 'accepted' ? 'Code accepted' : 'Code dismissed', { body: `${code} ${status === 'accepted' ? 'added to the encounter' : 'removed from suggestions'}.`, tone: status === 'accepted' ? 'success' : 'warn' }); };
    const VRow = ({ k, v, u }) => React.createElement('div', null,
      React.createElement('div', { className: 'label-eyebrow', style: { fontSize: 10.5 } }, k),
      React.createElement('div', { style: { fontWeight: 700, fontSize: 19, marginTop: 3 } }, v, u && React.createElement('span', { style: { fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginLeft: 3 } }, u)));
    return React.createElement('div', null,
      React.createElement('h2', { style: { fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', margin: '28px 0 18px' } }, 'Structured data'),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.6fr 1fr', gap: 18 } },
        React.createElement('div', { className: 'card', style: { padding: 24 } },
          React.createElement('div', { className: 'label-eyebrow', style: { marginBottom: 16 } }, 'ICD-10 SUGGESTIONS'),
          st.icd.map((c, i) => {
            const status = icd[i];
            return React.createElement('div', { key: i, style: { marginBottom: i === st.icd.length - 1 ? 0 : 16, paddingBottom: i === st.icd.length - 1 ? 0 : 16, borderBottom: i === st.icd.length - 1 ? 'none' : '1px solid var(--line)', opacity: status === 'rejected' ? 0.5 : 1 } },
              React.createElement('div', { style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 } },
                React.createElement('div', { style: { flex: 1 } },
                  React.createElement('div', { style: { fontSize: 15 } }, React.createElement('span', { className: 'mono', style: { fontWeight: 700, color: 'var(--o-700)', textDecoration: status === 'rejected' ? 'line-through' : 'none' } }, c.code), '  ', React.createElement('span', { style: { fontWeight: 600 } }, c.label)),
                  React.createElement('p', { style: { fontSize: 13.5, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 } }, c.note)),
                status
                  ? React.createElement('span', { className: 'badge', style: { flex: 'none', color: status === 'accepted' ? 'var(--o-700)' : 'var(--muted)', background: status === 'accepted' ? 'var(--o-50)' : 'var(--bg-2)', border: `1px solid ${status === 'accepted' ? 'var(--o-150)' : 'var(--line-2)'}` } }, React.createElement(Icon, { name: status === 'accepted' ? 'check' : 'x', size: 12 }), status === 'accepted' ? 'Accepted' : 'Dismissed')
                  : React.createElement('div', { style: { display: 'flex', gap: 6, flex: 'none' } },
                      React.createElement('button', { onClick: () => decide(i, c.code, 'accepted'), className: 'btn btn-primary', style: { padding: '7px 12px', fontSize: 13 } }, React.createElement(Icon, { name: 'check', size: 14 }), 'Accept'),
                      React.createElement('button', { onClick: () => decide(i, c.code, 'rejected'), className: 'btn btn-ghost', style: { padding: '7px 12px', fontSize: 13 } }, 'Dismiss'))));
          }),
        ),
        React.createElement(DataCard, { title: 'VITALS' },
          React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '18px 16px' } },
            React.createElement(VRow, { k: 'BP', v: st.vitals.bp, u: 'mmHg' }), React.createElement(VRow, { k: 'HR', v: st.vitals.hr, u: 'bpm' }),
            React.createElement(VRow, { k: 'TEMP', v: st.vitals.temp, u: '\u00b0F' }), React.createElement(VRow, { k: 'SPO\u2082', v: st.vitals.spo2, u: '%' }),
            React.createElement(VRow, { k: 'WT', v: st.vitals.wt, u: 'lb' }), React.createElement(VRow, { k: 'BMI', v: st.vitals.bmi }),
          )),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 18, marginTop: 18 } },
        React.createElement(DataCard, { title: 'MEDICATIONS' },
          React.createElement('div', { style: { fontWeight: 600, fontSize: 16 } }, st.meds.name),
          React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 4 } }, st.meds.detail)),
        React.createElement(DataCard, { title: 'PAST MEDICAL HISTORY' },
          React.createElement('div', { style: { fontWeight: 600, fontSize: 16 } }, st.pmh.name),
          React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--faint)', marginTop: 4 } }, st.pmh.code)),
        React.createElement(DataCard, { title: 'ALLERGIES' }, React.createElement(Pill, null, 'NKDA')),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 18, marginTop: 18 } },
        React.createElement(DataCard, { title: 'FAMILY HISTORY' },
          st.family.map((f, i) => React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '5px 0', fontSize: 14.5 } },
            React.createElement('span', { style: { fontWeight: 600, width: 56 } }, f.rel), React.createElement('span', { style: { color: 'var(--ink-2)' } }, f.cond), f.age && React.createElement('span', { style: { color: 'var(--faint)', marginLeft: 'auto', fontSize: 13 } }, '\u00b7 ', f.age)))),
        React.createElement(DataCard, { title: 'SOCIAL HISTORY' },
          st.social.map((s, i) => React.createElement('div', { key: i, style: { display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 14.5, borderTop: i ? '1px solid var(--line)' : 'none' } },
            React.createElement('span', { style: { color: 'var(--ink-2)' } }, s.k), React.createElement('span', { style: { fontWeight: 600 } }, s.v)))),
      ),
    );
  }

  function VisitDetail({ visitId, go }) {
    const v = D.visits.find(x => x.id === visitId) || D.visits[3];
    const p = D.byId(v.patient);
    const isSigned = v.status === 'signed';
    const hasAllergy = p.allergies.length > 0;
    const chief = p.id === 'sofia' ? D.soap.chiefSofia : D.soap.chiefGrace;
    const dur = v.duration === '—' ? '13:08' : v.duration;
    const role = window.useRole();
    const canSign = window.can(role, 'sign');
    const fx = window.useFx();
    const [hl, setHl] = React.useState([]);

    const headCol = (label, val, warn) => React.createElement('div', null,
      React.createElement('div', { className: 'label-eyebrow', style: { fontSize: 10.5 } }, label),
      React.createElement('div', { style: { fontSize: 14.5, fontWeight: 600, marginTop: 4, color: warn ? 'var(--o-700)' : 'var(--ink)' } }, val));

    return React.createElement('div', null,
      // breadcrumb + actions
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 700, letterSpacing: '.05em', color: 'var(--muted)' } },
          React.createElement('a', { onClick: () => go('visits'), style: { cursor: 'pointer' } }, 'VISITS'),
          React.createElement(Icon, { name: 'chevR', size: 13 }),
          React.createElement('span', { style: { color: 'var(--ink-2)' } }, `${v.date.toUpperCase()} \u00b7 ${v.time}`)),
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
          React.createElement(StatusBadge, { status: isSigned ? 'signed' : 'draft' }),
          !canSign
            ? React.createElement(window.ReadOnlyPill)
            : isSigned
            ? React.createElement('button', { onClick: () => fx.toast('Note re-signed', { body: `${p.name}'s note was updated and re-signed.` }), className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'pencil', size: 15 }), 'Edit & re-sign')
            : [React.createElement('button', { key: 'e', onClick: () => fx.toast('Editing note', { tone: 'info' }), className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'edit', size: 15 }), 'Edit'),
               React.createElement('button', { key: 's', onClick: () => fx.toast('Note signed', { body: `${p.name}'s note sent to the chart.` }), className: 'btn btn-primary' }, React.createElement(Icon, { name: 'send', size: 15 }), 'Sign & send')],
        ),
      ),
      // patient header
      React.createElement('div', { className: 'card', style: { padding: 22, display: 'flex', alignItems: 'center', gap: 28, marginBottom: 18, borderColor: 'var(--o-100)', background: 'linear-gradient(180deg, var(--o-50), var(--surface))' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 16, flex: 'none' } },
          React.createElement(Avatar, { init: p.init, size: 56 }),
          React.createElement('div', null,
            React.createElement('h2', { style: { fontSize: 22, fontWeight: 700, letterSpacing: '-0.01em' } }, p.name),
            React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 3 } }, `${p.sex} \u00b7 ${p.dob} \u00b7 MRN ${p.mrn}`))),
        React.createElement('div', { style: { flex: 1, display: 'flex', gap: 40, paddingLeft: 12, borderLeft: '1px solid var(--o-100)' } },
          headCol('ALLERGIES', hasAllergy ? p.allergies.join(', ') : 'NKDA', hasAllergy),
          headCol('CONDITIONS', p.conditions.slice(0, 2).join(', ') || '\u2014'),
          headCol('PROVIDER', v.provider),
          headCol('DURATION', dur),
        ),
      ),
      // allergy banner
      hasAllergy && React.createElement('div', { style: { background: 'var(--warn-bg)', border: '1px solid #f0d9b6', borderRadius: 'var(--r-lg)', padding: '18px 22px', marginBottom: 18 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11, marginBottom: 8 } },
          React.createElement(Icon, { name: 'shieldAlert', size: 19, color: 'var(--o-600)', style: { flex: 'none' } }),
          React.createElement('h3', { style: { fontSize: 16, color: 'var(--o-700)', lineHeight: 1.2 } }, `${p.allergies[0]} allergy on file`)),
        React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink-2)', marginLeft: 30, lineHeight: 1.5 } }, `Patient has a documented ${p.allergies[0].toLowerCase()} allergy. Avoid beta-lactam antibiotics if antibiotics are considered.`),
        React.createElement('div', { className: 'mono', style: { fontSize: 13, color: 'var(--ink-2)', background: 'var(--surface)', border: '1px solid #f0d9b6', borderRadius: 10, padding: '10px 14px', marginTop: 12, marginLeft: 30 } },
          'Allergy list: Penicillin (anaphylaxis), Sulfa drugs (rash).'),
      ),
      // waveform
      React.createElement('div', { style: { marginBottom: 18 } }, React.createElement(Waveform, { total: dur, seed: p.id.length + 5 })),

      isSigned
        ? React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
            React.createElement(Transcript, { lines: D.transcript, highlight: hl }),
            React.createElement(SoapNote, { chief, onCite: setHl }))
        : React.createElement('div', null,
            React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
              React.createElement(Accordion, { title: 'Transcript', meta: `${D.transcript.length} lines` }, React.createElement('div', { style: { borderTop: '1px solid var(--line)' } }, D.transcript.map((l, i) => React.createElement('div', { key: i, style: { padding: '12px 22px', borderTop: i ? '1px solid var(--line)' : 'none', fontSize: 14.5 } }, React.createElement('b', { style: { color: l.who === 'doctor' ? 'var(--o-700)' : 'var(--o-400)', fontSize: 12 } }, l.who.toUpperCase(), '  '), l.text)))),
              React.createElement(Accordion, { title: 'SOAP note', right: React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, 'Standard SOAP') }, React.createElement('div', { style: { padding: '0 6px 6px' } }, React.createElement(SoapNote, { chief })))),
            React.createElement(StructuredData),
          ),
    );
  }

  window.VisitDetail = VisitDetail;
})();
