/* Visit detail — signed (full transcript+SOAP) & draft (structured data) */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, StatusBadge = window.StatusBadge, Pill = window.Pill, Waveform = window.Waveform;
  const D = window.DATA;

  /* live wiring (W2): build the screen's view-model from the real visit
   * (v._live = ApiVisit) when present; null -> the pack's sample data. */
  function liveModel(v) {
    const lv = v && v._live;
    if (!lv) return null;
    const fmtMs = (ms) => { const sec = Math.floor((ms || 0) / 1000); return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
    const lines = (lv.transcript || []).map(u => ({
      who: String(u.speaker || '').toLowerCase() === 'doctor' ? 'doctor' : 'patient',
      t: fmtMs(u.startMs), text: u.text,
    }));
    const sp = lv.soap;
    const soap = sp ? {
      chief: sp.chiefComplaint || lv.chiefComplaint || '—',
      hpi: sp.hpi || '',
      hpiCite: (sp.hpiSources || []).join(', '),
      ros: Object.entries(sp.ros || {}).map(([sys, txt]) => ({ sys, txt, flag: false })),
      exam: Object.entries(sp.exam || {}).map(([sys, txt]) => ({ sys, txt })),
      assessment: sp.assessment || [],
      plan: sp.plan || [],
    } : null;
    const cit = (sp && sp.citations) || {};
    const structured = sp ? {
      icd: (sp.icd10 || []).map(c => ({ code: c.code, label: c.display, note: c.rationale || '', source: c.source, confidence: c.confidence, decision: c.decision })),
      vitalsList: (cit.vitals || []).map(x => x.display),
      medsList: (cit.medications || []).map(m => ({ name: m.name, detail: m.dose || '' })),
      pmhList: (cit.pmh || []).map(x => x.display),
      familyList: (cit.familyHistory || []).map(f => ({ rel: f.relation, cond: f.condition, age: '' })),
    } : null;
    return { lv, lines, soap, structured, alerts: lv.safetyAlerts || [], status: lv.status, amendmentCount: lv.amendmentCount || 0 };
  }

  /* Provenance badge per CLAUDE.md gotcha 18 — semantic green/amber, never
   * single-hue orange (DESIGN_V2_PLAN item C1). */
  function SourceBadge({ source }) {
    if (source === 'llm+aws-comprehend-medical')
      return React.createElement('span', { className: 'badge', title: 'Cross-verified: Gemini and AWS Comprehend Medical agree', style: { color: '#2E7D5B', background: '#E8F2EB', border: '1px solid #bfdccb', marginLeft: 8, fontSize: 10.5 } }, '✓ VERIFIED');
    if (source === 'aws-comprehend-medical')
      return React.createElement('span', { className: 'badge', title: 'Added by AWS Comprehend Medical', style: { color: '#B36A1A', background: '#FBEEDE', border: '1px solid #ecd3ae', marginLeft: 8, fontSize: 10.5 } }, 'AWS');
    return null;
  }

  /* Safety alerts (live visits) — design-language banners; critical blocks
   * signing, mirroring the API's 409 safety-blocked behaviour. */
  function SafetyAlerts({ alerts }) {
    if (!alerts.length) return null;
    const tone = (sev) => sev === 'critical'
      ? { fg: '#C6362C', bg: '#FBE8E0', bd: '#f0c4b4' }
      : sev === 'warning'
        ? { fg: '#B36A1A', bg: '#FBEEDE', bd: '#ecd3ae' }
        : { fg: 'var(--ink-2)', bg: 'var(--bg-2)', bd: 'var(--line-2)' };
    return React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 18 } },
      alerts.map((a, i) => {
        const t = tone(a.severity);
        return React.createElement('div', { key: i, style: { background: t.bg, border: `1px solid ${t.bd}`, borderRadius: 'var(--r-lg)', padding: '14px 18px' } },
          React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
            React.createElement(Icon, { name: 'shieldAlert', size: 18, color: t.fg, style: { flex: 'none' } }),
            React.createElement('span', { className: 'badge', style: { color: t.fg, background: 'var(--surface)', border: `1px solid ${t.bd}`, fontSize: 10.5 } }, a.severity.toUpperCase()),
            React.createElement('h3', { style: { fontSize: 15.5, color: t.fg, lineHeight: 1.2 } }, a.title)),
          React.createElement('p', { style: { fontSize: 14, color: 'var(--ink-2)', marginTop: 6, marginLeft: 28, lineHeight: 1.5 } }, a.message),
          a.evidence && String(a.evidence).split('\n').map((line, j) =>
            React.createElement('div', { key: j, className: 'mono', style: { fontSize: 12.5, color: 'var(--ink-2)', background: 'var(--surface)', border: `1px solid ${t.bd}`, borderRadius: 8, padding: '7px 11px', marginTop: 6, marginLeft: 28 } }, line)),
        );
      }));
  }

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

  function SoapNote({ chief, onCite, soap }) {
    const s = soap || D.soap;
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
        React.createElement(Section, { title: 'HISTORY OF PRESENT ILLNESS', cite: soap ? (s.hpiCite || null) : '2, 4, 6' }, React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.65 } }, s.hpi)),
        s.ros.length > 0 && React.createElement(Section, { title: 'REVIEW OF SYSTEMS' }, s.ros.map((r, i) => React.createElement(Row, { key: i, k: r.sys, v: r.txt, flag: r.flag }))),
        s.exam.length > 0 && React.createElement(Section, { title: 'PHYSICAL EXAMINATION' }, s.exam.map((r, i) => React.createElement(Row, { key: i, k: r.sys, v: r.txt }))),
        soap && s.assessment.length > 0 && React.createElement(Section, { title: 'ASSESSMENT' }, s.assessment.map((a, i) => React.createElement('p', { key: i, style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 6 } }, `${i + 1}. ${a}`))),
        soap && s.plan.length > 0 && React.createElement(Section, { title: 'PLAN' }, s.plan.map((a, i) => React.createElement('p', { key: i, style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 6 } }, `${i + 1}. ${a}`))),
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

  function StructuredData({ data }) {
    const st = data || D.structured;
    const live = !!data;
    const fx = window.useFx();
    /* live wiring (#45): seed local accept/dismiss state from the PERSISTED
     * decision field; decide() PATCHes the full SOAP back (decision added,
     * source/rationale preserved — CLAUDE.md gotcha 18). */
    const [icd, setIcd] = React.useState(() => {
      const init = {};
      (st.icd || []).forEach((c, i) => { if (c.decision) init[i] = c.decision === 'dismissed' ? 'rejected' : 'accepted'; });
      return init;
    });
    const decide = (i, code, status) => {
      setIcd(s => ({ ...s, [i]: status }));
      const announce = () => fx.toast(status === 'accepted' ? 'Code accepted' : 'Code dismissed', { body: `${code} ${status === 'accepted' ? 'added to the encounter' : 'removed from suggestions'}.`, tone: status === 'accepted' ? 'success' : 'warn' });
      if (!live || !st._lv) { announce(); return; }
      const soap = JSON.parse(JSON.stringify(st._lv.soap));
      if (soap.icd10 && soap.icd10[i]) soap.icd10[i].decision = status === 'accepted' ? 'accepted' : 'dismissed';
      window.fanoniVisits.edit(st._lv.id, { soap })
        .then(() => { announce(); if (window.fanoniReload) window.fanoniReload(); })
        .catch((e) => { setIcd(s => ({ ...s, [i]: undefined })); fx.toast('Could not save decision', { body: (e && e.message) || '', tone: 'warn' }); });
    };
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
                  React.createElement('div', { style: { fontSize: 15 } }, React.createElement('span', { className: 'mono', style: { fontWeight: 700, color: 'var(--o-700)', textDecoration: status === 'rejected' ? 'line-through' : 'none' } }, c.code), '  ', React.createElement('span', { style: { fontWeight: 600 } }, c.label), React.createElement(SourceBadge, { source: c.source })),
                  React.createElement('p', { style: { fontSize: 13.5, color: 'var(--muted)', marginTop: 4, lineHeight: 1.5 } }, c.note)),
                status
                  ? React.createElement('span', { className: 'badge', style: { flex: 'none', color: status === 'accepted' ? 'var(--o-700)' : 'var(--muted)', background: status === 'accepted' ? 'var(--o-50)' : 'var(--bg-2)', border: `1px solid ${status === 'accepted' ? 'var(--o-150)' : 'var(--line-2)'}` } }, React.createElement(Icon, { name: status === 'accepted' ? 'check' : 'x', size: 12 }), status === 'accepted' ? 'Accepted' : 'Dismissed')
                  : React.createElement('div', { style: { display: 'flex', gap: 6, flex: 'none' } },
                      React.createElement('button', { onClick: () => decide(i, c.code, 'accepted'), className: 'btn btn-primary', style: { padding: '7px 12px', fontSize: 13 } }, React.createElement(Icon, { name: 'check', size: 14 }), 'Accept'),
                      React.createElement('button', { onClick: () => decide(i, c.code, 'rejected'), className: 'btn btn-ghost', style: { padding: '7px 12px', fontSize: 13 } }, 'Dismiss'))));
          }),
        ),
        React.createElement(DataCard, { title: 'VITALS' },
          live
            ? (st.vitalsList.length === 0
                ? React.createElement('span', { style: { color: 'var(--faint)' } }, 'None documented')
                : st.vitalsList.map((x, i) => React.createElement('div', { key: i, style: { fontWeight: 600, fontSize: 15, padding: '4px 0' } }, x)))
            : React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '18px 16px' } },
                React.createElement(VRow, { k: 'BP', v: st.vitals.bp, u: 'mmHg' }), React.createElement(VRow, { k: 'HR', v: st.vitals.hr, u: 'bpm' }),
                React.createElement(VRow, { k: 'TEMP', v: st.vitals.temp, u: '\u00b0F' }), React.createElement(VRow, { k: 'SPO\u2082', v: st.vitals.spo2, u: '%' }),
                React.createElement(VRow, { k: 'WT', v: st.vitals.wt, u: 'lb' }), React.createElement(VRow, { k: 'BMI', v: st.vitals.bmi }),
              )),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 18, marginTop: 18 } },
        React.createElement(DataCard, { title: 'MEDICATIONS' },
          live
            ? (st.medsList.length === 0
                ? React.createElement('span', { style: { color: 'var(--faint)' } }, 'None documented')
                : st.medsList.map((m, i) => React.createElement('div', { key: i, style: { padding: '4px 0' } },
                    React.createElement('div', { style: { fontWeight: 600, fontSize: 15 } }, m.name),
                    m.detail && React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--muted)', marginTop: 1 } }, m.detail))))
            : React.createElement(React.Fragment, null,
                React.createElement('div', { style: { fontWeight: 600, fontSize: 16 } }, st.meds.name),
                React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 4 } }, st.meds.detail))),
        React.createElement(DataCard, { title: 'PAST MEDICAL HISTORY' },
          live
            ? (st.pmhList.length === 0
                ? React.createElement('span', { style: { color: 'var(--faint)' } }, 'None documented')
                : st.pmhList.map((x, i) => React.createElement('div', { key: i, style: { fontWeight: 600, fontSize: 15, padding: '4px 0' } }, x)))
            : React.createElement(React.Fragment, null,
                React.createElement('div', { style: { fontWeight: 600, fontSize: 16 } }, st.pmh.name),
                React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--faint)', marginTop: 4 } }, st.pmh.code))),
        React.createElement(DataCard, { title: 'ALLERGIES' },
          live && st.allergies && st.allergies.length > 0
            ? React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 7 } }, st.allergies.map((a, i) => React.createElement(Pill, { key: i, tone: 'warnDot' }, a)))
            : React.createElement(Pill, null, 'NKDA')),
      ),
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 18, marginTop: 18 } },
        React.createElement(DataCard, { title: 'FAMILY HISTORY' },
          (live ? (st.familyList.length === 0 ? null : st.familyList) : st.family) === null
            ? React.createElement('span', { style: { color: 'var(--faint)' } }, 'None documented')
            : (live ? st.familyList : st.family).map((f, i) => React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'baseline', gap: 8, padding: '5px 0', fontSize: 14.5 } },
            React.createElement('span', { style: { fontWeight: 600, width: 56 } }, f.rel), React.createElement('span', { style: { color: 'var(--ink-2)' } }, f.cond), f.age && React.createElement('span', { style: { color: 'var(--faint)', marginLeft: 'auto', fontSize: 13 } }, '\u00b7 ', f.age)))),
        React.createElement(DataCard, { title: 'SOCIAL HISTORY' },
          live
            ? React.createElement('span', { style: { color: 'var(--faint)' } }, 'See HPI narrative')
            : st.social.map((s, i) => React.createElement('div', { key: i, style: { display: 'flex', justifyContent: 'space-between', padding: '6px 0', fontSize: 14.5, borderTop: i ? '1px solid var(--line)' : 'none' } },
            React.createElement('span', { style: { color: 'var(--ink-2)' } }, s.k), React.createElement('span', { style: { fontWeight: 600 } }, s.v)))),
      ),
    );
  }

  /* Amend modal for SIGNED live visits (#45) — design-language modal;
   * reason gating mirrors the API contract (min 5 chars). */
  function AmendModal({ lv, onClose, onAmended }) {
    React.useEffect(() => {
      const h = (ev) => { if (ev.key === 'Escape') onClose(); };
      window.addEventListener('keydown', h);
      return () => window.removeEventListener('keydown', h);
    }, [onClose]);
    const trapRef = window.useModalFocus ? window.useModalFocus() : null;   // #79
    const sp = lv.soap || {};
    const [cc, setCc] = React.useState(sp.chiefComplaint || '');
    const [hpi, setHpi] = React.useState(sp.hpi || '');
    const [assessment, setAssessment] = React.useState((sp.assessment || []).join('\n'));
    const [plan, setPlan] = React.useState((sp.plan || []).join('\n'));
    const [reason, setReason] = React.useState('');
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState(null);
    const need = Math.max(0, 5 - reason.trim().length);
    const changed = [];
    if (cc !== (sp.chiefComplaint || '')) changed.push('chiefComplaint');
    if (hpi !== (sp.hpi || '')) changed.push('hpi');
    if (assessment !== (sp.assessment || []).join('\n')) changed.push('assessment');
    if (plan !== (sp.plan || []).join('\n')) changed.push('plan');
    const canSave = need === 0 && changed.length > 0 && !busy;
    const save = () => {
      if (!canSave) return;
      setBusy(true); setErr(null);
      const soap = JSON.parse(JSON.stringify(sp));
      soap.chiefComplaint = cc; soap.hpi = hpi;
      soap.assessment = assessment.split('\n').map(x => x.trim()).filter(Boolean);
      soap.plan = plan.split('\n').map(x => x.trim()).filter(Boolean);
      window.fanoniVisits.amend(lv.id, { soap, chiefComplaint: cc, reason: reason.trim(), changedSections: changed })
        .then(() => onAmended())
        .catch((e) => { setErr((e && e.message) || 'Amend failed.'); setBusy(false); });
    };
    const area = (label, val, set, rows) => React.createElement('div', { style: { marginBottom: 14 } },
      React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 6 } }, label),
      React.createElement('textarea', { className: 'field', rows: rows || 3, value: val, onChange: e => set(e.target.value), style: { resize: 'vertical', lineHeight: 1.5, fontSize: 14 } }));
    return React.createElement('div', { onClick: onClose, style: { position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(42,32,24,.5)', display: 'grid', placeItems: 'center', padding: 24 } },
      React.createElement('div', { ref: trapRef, onClick: e => e.stopPropagation(), role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Amend signed note', className: 'card fade-up', style: { width: 620, maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 28, boxShadow: 'var(--sh-lg)' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 } },
          React.createElement('h3', { style: { fontSize: 20, fontWeight: 700 } }, 'Amend signed note'),
          React.createElement('button', { onClick: onClose, 'aria-label': 'Close', className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center' } }, React.createElement(Icon, { name: 'x', size: 18, color: 'var(--muted)' }))),
        React.createElement('p', { style: { color: 'var(--muted)', fontSize: 13.5, marginBottom: 18 } }, 'The original signature is preserved; this records a HIPAA amendment with your reason in the audit trail.'),
        area('Chief complaint', cc, setCc, 2),
        area('HPI', hpi, setHpi, 4),
        area('Assessment (one item per line)', assessment, setAssessment, 3),
        area('Plan (one item per line)', plan, setPlan, 4),
        React.createElement('div', { style: { marginBottom: 6 } },
          React.createElement('label', { className: 'label-eyebrow', style: { display: 'block', marginBottom: 6 } }, 'Reason for amendment (required)'),
          React.createElement('input', { className: 'field', value: reason, onChange: e => setReason(e.target.value), placeholder: 'e.g. Corrected dosage documented in error' })),
        React.createElement('div', { style: { fontSize: 12.5, color: need > 0 ? 'var(--danger)' : 'var(--muted)', marginBottom: 16 } },
          need > 0 ? `Reason needs ${need} more character${need === 1 ? '' : 's'} (minimum 5).` : (changed.length === 0 ? 'No changes yet — edit a section above.' : `${changed.length} section${changed.length === 1 ? '' : 's'} changed.`)),
        err && React.createElement('div', { role: 'alert', style: { padding: '10px 14px', borderRadius: 10, background: 'var(--danger-bg)', color: 'var(--danger)', fontSize: 13.5, marginBottom: 14 } }, err),
        React.createElement('div', { style: { display: 'flex', justifyContent: 'flex-end', gap: 12 } },
          React.createElement('button', { onClick: onClose, className: 'btn btn-ghost' }, 'Cancel'),
          React.createElement('button', { onClick: save, className: 'btn btn-primary', style: canSave ? null : { opacity: .5, cursor: 'not-allowed' } }, busy ? 'Saving…' : 'Save amendment'))));
  }

  function VisitDetail({ visitId, go }) {
    /* #45 fix: the design's `|| D.visits[3]` fallback crashed on live
     * clinics with <4 visits (undefined → v.patient TypeError). Guard
     * with a safe empty-state instead of assuming index 3 exists. */
    const v = D.visits.find(x => x.id === visitId) || D.visits[0];
    if (!v) {
      return React.createElement('div', { className: 'card', style: { padding: 56, textAlign: 'center' } },
        React.createElement('h3', { style: { fontSize: 19 } }, 'Visit not found'),
        React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8 } }, 'This visit may have been cancelled or is no longer available.'),
        React.createElement('button', { onClick: () => go('visits'), className: 'btn btn-primary', style: { marginTop: 18 } }, 'Back to visits'));
    }
    const p = D.byId(v.patient) || { name: '—', init: '?', sex: '—', dob: '—', mrn: '—', allergies: [], conditions: [] };
    const lm = liveModel(v);
    const isSigned = v.status === 'signed';
    const inFlight = lm && (lm.status === 'processing' || lm.status === 'recording' || lm.status === 'error');
    const criticalBlock = lm ? lm.alerts.some(a => a.severity === 'critical') : false;
    const hasAllergy = p.allergies.length > 0;
    /* B2: a live visit without a note shows an explicit placeholder —
     * the sample chief complaints belong to the mock dataset only. */
    const chief = lm && lm.soap ? lm.soap.chief
      : D.live ? 'Not documented yet'
      : (p.id === 'sofia' ? D.soap.chiefSofia : D.soap.chiefGrace);
    const dur = v.duration === '—' && !D.live ? '13:08' : v.duration;
    const role = window.useRole();
    const canSign = window.can(role, 'sign');
    const fx = window.useFx();
    const [hl, setHl] = React.useState([]);
    const [amending, setAmending] = React.useState(false);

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
          React.createElement(StatusBadge, { status: lm ? lm.status === 'recording' ? 'recording' : lm.status : (isSigned ? 'signed' : 'draft') }),
          lm && lm.amendmentCount > 0 && React.createElement(Pill, { tone: 'brand' }, `Amended × ${lm.amendmentCount}`),
          !canSign
            ? React.createElement(window.ReadOnlyPill)
            : isSigned
            ? React.createElement('button', { onClick: () => lm ? setAmending(true) : fx.toast('Note re-signed', { body: `${p.name}'s note was updated and re-signed.` }), className: 'btn btn-ghost', 'data-testid': 'v2-open-amend' }, React.createElement(Icon, { name: 'pencil', size: 15 }), lm ? 'Amend' : 'Edit & re-sign')
            : inFlight
            ? null
            : [lm ? null : React.createElement('button', { key: 'e', onClick: () => fx.toast('Editing note', { tone: 'info' }), className: 'btn btn-ghost' }, React.createElement(Icon, { name: 'edit', size: 15 }), 'Edit'),
               React.createElement('button', { key: 's', disabled: criticalBlock, title: criticalBlock ? 'Resolve critical safety alerts before signing' : undefined,
                 onClick: () => {
                   if (criticalBlock) return;
                   if (!lm) { fx.toast('Note signed', { body: `${p.name}'s note sent to the chart.` }); return; }
                   window.fanoniVisits.sign(lm.lv.id)
                     .then(() => { fx.toast('Note signed', { body: `${p.name}'s note sent to the chart.` }); if (window.fanoniReload) window.fanoniReload(); })
                     .catch((e) => fx.toast('Signing blocked', { body: (e && e.message) || 'Could not sign.', tone: 'warn' }));
                 },
                 className: 'btn btn-primary', style: criticalBlock ? { opacity: 0.5, cursor: 'not-allowed' } : null }, React.createElement(Icon, { name: 'send', size: 15 }), 'Sign & send')],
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
        React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink-2)', marginLeft: 30, lineHeight: 1.5 } }, lm ? `Patient has a documented ${p.allergies[0].toLowerCase()} allergy on file. Check compatibility before prescribing.` : `Patient has a documented ${p.allergies[0].toLowerCase()} allergy. Avoid beta-lactam antibiotics if antibiotics are considered.`),
        React.createElement('div', { className: 'mono', style: { fontSize: 13, color: 'var(--ink-2)', background: 'var(--surface)', border: '1px solid #f0d9b6', borderRadius: 10, padding: '10px 14px', marginTop: 12, marginLeft: 30 } },
          (lm ? `Allergy list: ${p.allergies.join(', ')}.` : 'Allergy list: Penicillin (anaphylaxis), Sulfa drugs (rash).')),
      ),
      // safety alerts (live visits) — critical alerts block signing
      lm && React.createElement(SafetyAlerts, { alerts: lm.alerts }),

      // waveform
      React.createElement('div', { style: { marginBottom: 18 } }, React.createElement(Waveform, { total: dur, seed: p.id.length + 5 })),

      inFlight
        ? React.createElement('div', { className: 'card', style: { padding: 48, textAlign: 'center' } },
            lm.status === 'error'
              ? React.createElement(React.Fragment, null,
                  React.createElement('h3', { style: { fontSize: 19, color: '#C6362C' } }, 'Transcription failed'),
                  React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8 } }, 'The recording is intact — you can retry processing.'),
                  React.createElement('button', { className: 'btn btn-primary', style: { marginTop: 18 },
                    onClick: () => window.fanoniVisits.transcribe(lm.lv.id)
                      .then(() => { fx.toast('Retrying transcription', { tone: 'info' }); if (window.fanoniReload) window.fanoniReload(); })
                      .catch((e) => fx.toast('Retry failed', { body: (e && e.message) || '', tone: 'warn' })) }, 'Retry processing'))
              : React.createElement(React.Fragment, null,
                  React.createElement('div', { style: { width: 56, height: 56, margin: '0 auto 18px', borderRadius: '50%', border: '4px solid var(--o-100)', borderTopColor: 'var(--brand)', animation: 'spin 0.9s linear infinite' } }),
                  React.createElement('h3', { style: { fontSize: 19 } }, lm.status === 'recording' ? 'Recording in progress…' : 'Generating note…'),
                  React.createElement('p', { style: { color: 'var(--muted)', marginTop: 8 } }, lm.status === 'recording' ? 'The visit is still being captured.' : 'Transcribing and drafting the structured SOAP note.')))
        : isSigned
        ? React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
            React.createElement(Transcript, { lines: lm ? lm.lines : D.transcript, highlight: hl }),
            React.createElement(SoapNote, { chief, onCite: setHl, soap: lm ? lm.soap : null }))
        : React.createElement('div', null,
            React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
              React.createElement(Accordion, { title: 'Transcript', meta: `${(lm ? lm.lines : D.transcript).length} lines` }, React.createElement('div', { style: { borderTop: '1px solid var(--line)' } }, (lm ? lm.lines : D.transcript).map((l, i) => React.createElement('div', { key: i, style: { padding: '12px 22px', borderTop: i ? '1px solid var(--line)' : 'none', fontSize: 14.5 } }, React.createElement('b', { style: { color: l.who === 'doctor' ? 'var(--o-700)' : 'var(--o-400)', fontSize: 12 } }, l.who.toUpperCase(), '  '), l.text)))),
              React.createElement(Accordion, { title: 'SOAP note', right: React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, 'Standard SOAP') }, React.createElement('div', { style: { padding: '0 6px 6px' } }, React.createElement(SoapNote, { chief, soap: lm ? lm.soap : null })))),
            React.createElement(StructuredData, { data: lm && lm.structured ? Object.assign({}, lm.structured, { allergies: p.allergies, _lv: lm.lv }) : null }),
          ),
      amending && lm && React.createElement(AmendModal, { lv: lm.lv, onClose: () => setAmending(false),
        onAmended: () => { setAmending(false); fx.toast('Note amended', { body: 'Amendment recorded with your reason.' }); if (window.fanoniReload) window.fanoniReload(); } }),
    );
  }

  window.VisitDetail = VisitDetail;
})();
