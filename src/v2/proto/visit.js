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
      /* #125 — billing codes the clinician attests to on sign. E/M + CPT are
       * produced by the pipeline but were never surfaced for review. */
      em: sp.em || null,
      emRationale: sp.emRationale || '',
      emDecision: sp.emDecision || null,
      cpt: (sp.cpt || []).map(c => ({ code: c.code, display: c.display, modifier: c.modifier || '', rationale: c.rationale || '', decision: c.decision })),
      // #136 — show the measured value + unit, not just the label.
      vitalsList: (cit.vitals || []).map(x => (x.value != null && x.value !== '') ? `${x.display}: ${x.value}${x.unit ? ' ' + x.unit : ''}` : x.display),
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
      return React.createElement('span', { className: 'badge', title: 'Cross-verified: Gemini and AWS Comprehend Medical agree', style: { color: 'var(--ok)', background: 'var(--ok-bg)', border: '1px solid var(--ok-line)', marginLeft: 8, fontSize: 10.5 } }, '✓ VERIFIED');
    if (source === 'aws-comprehend-medical')
      return React.createElement('span', { className: 'badge', title: 'Added by AWS Comprehend Medical', style: { color: 'var(--warn)', background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', marginLeft: 8, fontSize: 10.5 } }, 'AWS');
    return null;
  }

  /* Safety alerts (live visits) — design-language banners; critical blocks
   * signing, mirroring the API's 409 safety-blocked behaviour. */
  function SafetyAlerts({ alerts }) {
    if (!alerts.length) return null;
    const tone = (sev) => sev === 'critical'
      ? { fg: 'var(--danger)', bg: 'var(--danger-bg)', bd: 'var(--danger-line)' }
      : sev === 'warning'
        ? { fg: 'var(--warn)', bg: 'var(--warn-bg)', bd: 'var(--warn-line)' }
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
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid var(--line)' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14 } },
          React.createElement('h3', { style: { fontSize: 17 } }, 'Transcript'),
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--muted)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--o-600)' } }), 'Doctor'),
          React.createElement('span', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--muted)' } }, React.createElement('span', { className: 'dot', style: { background: 'var(--o-300)' } }), 'Patient'),
        ),
        React.createElement('button', { onClick: () => {
          // #45 — actually copy the transcript (was a toast with no copy).
          const text = lines.map(l => `${l.who === 'doctor' ? 'DOCTOR' : 'PATIENT'} [${l.t}]: ${l.text}`).join('\n');
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text)
              .then(() => fx.toast('Transcript copied', { tone: 'info' }))
              .catch(() => fx.toast('Could not copy', { body: 'Clipboard access was blocked.', tone: 'warn' }));
          } else {
            fx.toast('Copy not supported', { body: 'This browser blocks clipboard access.', tone: 'warn' });
          }
        }, className: 'btn btn-quiet', style: { fontSize: 13.5, padding: '7px 12px' } }, React.createElement(Icon, { name: 'copy', size: 15 }), 'Copy'),
      ),
      React.createElement('div', { style: { maxHeight: 560, overflowY: 'auto' } },
        lines.map((l, i) => {
          const doc = l.who === 'doctor';
          const on = highlight.includes(i);
          return React.createElement('div', { key: i, 'data-line': i, style: { display: 'flex', gap: 14, padding: '14px 20px', borderTop: i ? '1px solid var(--line)' : 'none', background: on ? 'var(--o-100)' : (doc ? 'transparent' : 'var(--surface-2)'), boxShadow: on ? 'inset 3px 0 0 var(--brand)' : 'none', transition: 'background .2s' } },
            React.createElement('div', { style: { width: 76, flex: 'none' } },
              React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, fontWeight: 700, letterSpacing: '.06em', color: doc ? 'var(--o-700)' : 'var(--o-400)' } },
                React.createElement('span', { className: 'dot', style: { background: doc ? 'var(--o-600)' : 'var(--o-300)' } }), doc ? 'DOCTOR' : 'PATIENT'),
              React.createElement('div', { className: 'mono', style: { fontSize: 11, color: 'var(--faint)', marginTop: 4 } }, `[${i}] \u00b7 ${l.t}`)),
            React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink)', lineHeight: 1.55 } }, l.text),
          );
        }),
      ),
    );
  }

  function CiteChip({ refs, onClick }) {
    return React.createElement('button', { onClick, title: 'Show source lines', style: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, fontWeight: 600, color: 'var(--o-700)', background: 'var(--o-50)', border: '1px solid var(--o-100)', borderRadius: 6, padding: '2px 7px', verticalAlign: 'middle', marginLeft: 8, cursor: onClick ? 'pointer' : 'default' },
      onMouseEnter: e => { if (onClick) e.currentTarget.style.background = 'var(--o-100)'; },
      onMouseLeave: e => { if (onClick) e.currentTarget.style.background = 'var(--o-50)'; } },
      React.createElement(Icon, { name: 'fileText', size: 12 }), refs);
  }

  function SoapNote({ chief, onCite, soap }) {
    /* #126/BUG-026 — on a LIVE visit with no SOAP yet, render an honest empty
     * state. The old `soap || D.soap` fell back to the design pack's mock Sofia
     * asthma narrative (fabricated HPI/ROS/exam) on a real patient's chart. */
    const live = !!D.live;
    if (live && !soap) {
      return React.createElement('div', { className: 'card', style: { overflow: 'hidden', alignSelf: 'start' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid var(--line)' } },
          React.createElement('h3', { style: { fontSize: 17 } }, 'SOAP note'),
          React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, 'Standard SOAP')),
        React.createElement('div', { style: { padding: '44px 24px', textAlign: 'center' } },
          React.createElement('p', { style: { fontSize: 14.5, color: 'var(--muted)' } }, 'No SOAP note generated yet.'),
          chief && chief !== '—' && React.createElement('p', { style: { fontSize: 13, color: 'var(--faint)', marginTop: 8 } }, `Chief complaint: ${chief}`)));
    }
    const s = soap || D.soap;
    const Section = ({ title, cite, children }) => React.createElement('div', { style: { marginBottom: 22 } },
      React.createElement('div', { className: 'label-eyebrow', style: { color: 'var(--o-700)', fontSize: 11, letterSpacing: '0.55px', marginBottom: 8 } }, title, cite && React.createElement(CiteChip, { refs: cite, onClick: onCite ? () => onCite(cite.split(',').map(x => parseInt(x.trim(), 10))) : null })),
      children);
    const Row = ({ k, v, flag }) => React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '130px 1fr', gap: 14, padding: '7px 0' } },
      React.createElement('div', { style: { fontWeight: 600, fontSize: 13.5, color: 'var(--ink-2)', display: 'flex', alignItems: 'center', gap: 6 } },
        React.createElement('span', { className: 'dot', style: { background: flag ? 'var(--warn)' : 'var(--o-600)' } }), k),
      React.createElement('div', { style: { fontSize: 14.5, color: 'var(--ink)', lineHeight: 1.5 } }, v));

    return React.createElement('div', { className: 'card', style: { overflow: 'hidden', alignSelf: 'start' } },
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: '1px solid var(--line)' } },
        React.createElement('h3', { style: { fontSize: 17 } }, 'SOAP note'),
        React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, 'Standard SOAP')),
      React.createElement('div', { style: { padding: '22px 24px', maxHeight: 560, overflowY: 'auto' } },
        React.createElement(Section, { title: 'CHIEF COMPLAINT' }, React.createElement('p', { style: { fontSize: 15.5, color: 'var(--ink)' } }, chief)),
        React.createElement(Section, { title: 'HISTORY OF PRESENT ILLNESS', cite: soap ? (s.hpiCite || null) : '2, 4, 6' }, React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.65 } }, s.hpi)),
        s.ros.length > 0 && React.createElement(Section, { title: 'REVIEW OF SYSTEMS' }, s.ros.map((r, i) => React.createElement(Row, { key: i, k: r.sys, v: r.txt, flag: r.flag }))),
        s.exam.length > 0 && React.createElement(Section, { title: 'PHYSICAL EXAMINATION' }, s.exam.map((r, i) => React.createElement(Row, { key: i, k: r.sys, v: r.txt }))),
        soap && s.assessment.length > 0 && React.createElement(Section, { title: 'ASSESSMENT' }, s.assessment.map((a, i) => React.createElement('p', { key: i, style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 6 } }, `${i + 1}. ${a}`))),
        soap && s.plan.length > 0 && React.createElement(Section, { title: 'PLAN' }, s.plan.map((a, i) => React.createElement('p', { key: i, style: { fontSize: 14.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 6 } }, `${i + 1}. ${a}`))),
        React.createElement('div', { style: { display: 'flex', gap: 10, padding: '16px', borderRadius: 12, background: 'var(--o-50)', border: '1px solid var(--o-100)' } },
          React.createElement(Icon, { name: 'check', size: 17, color: 'var(--o-600)', style: { marginTop: 1, flex: 'none' } }),
          React.createElement('p', { style: { fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5 } },
            React.createElement('b', { style: { color: 'var(--o-700)' } }, 'Confidence indicators'), ' — blue dots are high confidence; amber means review before signing.')),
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
    /* #147 — Accept/Dismiss mutates the chart. Reviewer is read-only;
     * the role matrix gates the buttons. The accepted/dismissed pills
     * still render so the Reviewer sees the chart state, just without
     * the interactive controls — a "Pending" badge takes their place. */
    const role = window.useRole ? window.useRole() : 'owner';
    const canReviewCodes = window.can ? window.can(role, 'reviewCodes') : true;
    const pendingPill = () => React.createElement('span', { className: 'badge',
      style: { flex: 'none', color: 'var(--muted)', background: 'var(--bg-2)',
        border: '1px solid var(--line-2)', padding: '4px 9px', fontSize: 11.5, fontWeight: 600 } },
      'Pending review');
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
    /* #125 — E/M + CPT review. New/Established + the MDM level each code
     * implies (CMS 2021), so the clinician sees WHY this level, not just a
     * number. Accept/dismiss persists like ICD-10 (decision on soap). */
    const EM_INFO = {
      '99202': ['New patient', 'Straightforward MDM'], '99203': ['New patient', 'Low MDM'],
      '99204': ['New patient', 'Moderate MDM'], '99205': ['New patient', 'High MDM'],
      '99212': ['Established patient', 'Straightforward MDM'], '99213': ['Established patient', 'Low MDM'],
      '99214': ['Established patient', 'Moderate MDM'], '99215': ['Established patient', 'High MDM'],
    };
    const [emDec, setEmDec] = React.useState(st.emDecision ? (st.emDecision === 'dismissed' ? 'rejected' : 'accepted') : undefined);
    const [cptDec, setCptDec] = React.useState(() => {
      const init = {}; (st.cpt || []).forEach((c, i) => { if (c.decision) init[i] = c.decision === 'dismissed' ? 'rejected' : 'accepted'; }); return init;
    });
    /* Persist a soap mutation (accept/dismiss) — same edit({soap}) path as ICD-10. */
    const patchSoap = (mutate, revert, okMsg) => {
      if (!live || !st._lv) { fx.toast(okMsg.title, { body: okMsg.body, tone: okMsg.tone }); return; }
      const soap = JSON.parse(JSON.stringify(st._lv.soap)); mutate(soap);
      window.fanoniVisits.edit(st._lv.id, { soap })
        .then(() => { fx.toast(okMsg.title, { body: okMsg.body, tone: okMsg.tone }); if (window.fanoniReload) window.fanoniReload(); })
        .catch((e) => { revert(); fx.toast('Could not save decision', { body: (e && e.message) || '', tone: 'warn' }); });
    };
    const decideEm = (status) => {
      setEmDec(status);
      patchSoap((soap) => { soap.emDecision = status === 'accepted' ? 'accepted' : 'dismissed'; }, () => setEmDec(undefined),
        { title: status === 'accepted' ? 'E/M accepted' : 'E/M dismissed', body: `${st.em} ${status === 'accepted' ? 'confirmed for billing' : 'removed from the bill'}.`, tone: status === 'accepted' ? 'success' : 'warn' });
    };
    const decideCpt = (i, code, status) => {
      setCptDec((s) => ({ ...s, [i]: status }));
      patchSoap((soap) => { if (soap.cpt && soap.cpt[i]) soap.cpt[i].decision = status === 'accepted' ? 'accepted' : 'dismissed'; },
        () => setCptDec((s) => ({ ...s, [i]: undefined })),
        { title: status === 'accepted' ? 'CPT accepted' : 'CPT dismissed', body: `${code} ${status === 'accepted' ? 'added to the bill' : 'removed from suggestions'}.`, tone: status === 'accepted' ? 'success' : 'warn' });
    };
    const dxBasis = (st.icd || []).filter((_c, i) => icd[i] !== 'rejected').map((c) => c.code).join(', ');

    const VRow = ({ k, v, u }) => React.createElement('div', null,
      React.createElement('div', { className: 'label-eyebrow', style: { fontSize: 10.5 } }, k),
      React.createElement('div', { style: { fontWeight: 700, fontSize: 19, marginTop: 3 } }, v, u && React.createElement('span', { style: { fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginLeft: 3 } }, u)));
    /* Figma 13058:2681 — ICD-10 suggestions as a single full-width card:
     * 16px title + subtitle + "X of Y reviewed" pill, full-width rows. */
    const reviewedCount = (st.icd || []).reduce((n, _c, i) => n + (icd[i] ? 1 : 0), 0);
    return React.createElement('div', null,
      React.createElement('h2', { style: { fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em', margin: '28px 0 18px' } }, 'Structured data'),
      React.createElement('div', { className: 'card', style: { padding: 20, borderRadius: 'var(--r-lg)', marginBottom: 18 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, marginBottom: 14 } },
          React.createElement('div', null,
            React.createElement('h3', { style: { fontSize: 16, fontWeight: 600, color: 'var(--ink)' } }, 'ICD-10 suggestions'),
            React.createElement('p', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 2 } }, 'Review each code before signing — provenance is stamped on every suggestion.')),
          st.icd.length > 0 && React.createElement('span', { className: 'badge', style: { flex: 'none', color: 'var(--ink-2)', background: 'var(--bg-2)', border: '1px solid var(--line-2)' } }, `${reviewedCount} of ${st.icd.length} reviewed`)),
        React.createElement('div', { style: { display: 'flex', flexDirection: 'column', gap: 14 } },
          st.icd.map((c, i) => {
            const status = icd[i];
            return React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--bg-2)', opacity: status === 'rejected' ? 0.5 : 1 } },
              React.createElement('span', { className: 'mono', style: { flex: 'none', fontWeight: 700, fontSize: 13, color: 'var(--o-700)', background: '#eaf2fa', borderRadius: 8, padding: '5px 10px', textDecoration: status === 'rejected' ? 'line-through' : 'none' } }, c.code),
              React.createElement('div', { style: { flex: 1, minWidth: 0 } },
                React.createElement('div', { style: { fontSize: 14, fontWeight: 600, color: 'var(--ink)' } }, c.label),
                React.createElement('p', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 3, lineHeight: 1.5 } }, c.note)),
              React.createElement(SourceBadge, { source: c.source }),
              status
                ? React.createElement('span', { className: 'badge', style: { flex: 'none', color: status === 'accepted' ? 'var(--o-700)' : 'var(--muted)', background: status === 'accepted' ? 'var(--o-50)' : 'var(--bg-2)', border: `1px solid ${status === 'accepted' ? 'var(--o-150)' : 'var(--line-2)'}` } }, React.createElement(Icon, { name: status === 'accepted' ? 'check' : 'x', size: 12 }), status === 'accepted' ? 'Accepted' : 'Dismissed')
                : canReviewCodes
                ? React.createElement('div', { style: { display: 'flex', gap: 8, flex: 'none' } },
                    React.createElement('button', { onClick: () => decide(i, c.code, 'accepted'), className: 'btn btn-primary', style: { padding: '9px 14px', fontSize: 13 } }, React.createElement(Icon, { name: 'check', size: 14 }), 'Accept'),
                    React.createElement('button', { onClick: () => decide(i, c.code, 'rejected'), className: 'btn btn-ghost', style: { padding: '9px 14px', fontSize: 13 } }, 'Dismiss'))
                : pendingPill());
          })),
      ),
      // #125 — Billing & coding: E/M level + CPT the clinician attests to.
      live && (st.em || (st.cpt && st.cpt.length > 0)) && React.createElement('div', { className: 'card', style: { padding: 20, borderRadius: 'var(--r-lg)', marginBottom: 18 } },
        React.createElement('div', { style: { marginBottom: 14 } },
          React.createElement('h3', { style: { fontSize: 16, fontWeight: 600, color: 'var(--ink)' } }, 'Billing & coding'),
          React.createElement('p', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 2 } }, 'You attest to these codes when you sign. Review the level and supporting diagnoses.')),
        // E/M level row
        st.em && (function () {
          const info = EM_INFO[st.em] || ['Office visit', ''];
          const status = emDec;
          return React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--bg-2)', marginBottom: st.cpt && st.cpt.length ? 12 : 0, opacity: status === 'rejected' ? 0.5 : 1 } },
            React.createElement('span', { className: 'mono', style: { flex: 'none', fontWeight: 700, fontSize: 13, color: 'var(--o-700)', background: '#eaf2fa', borderRadius: 8, padding: '5px 10px', textDecoration: status === 'rejected' ? 'line-through' : 'none' } }, st.em),
            React.createElement('div', { style: { flex: 1, minWidth: 0 } },
              React.createElement('div', { style: { fontSize: 14, fontWeight: 600, color: 'var(--ink)' } }, `E/M · ${info[0]}`, info[1] && React.createElement('span', { style: { fontWeight: 500, color: 'var(--muted)' } }, ` · ${info[1]}`)),
              React.createElement('p', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 3, lineHeight: 1.5 } }, st.emRationale || 'No justification text was generated — confirm the level supports the documented MDM or time.'),
              dxBasis && React.createElement('p', { style: { fontSize: 12, color: 'var(--faint)', marginTop: 3 } }, `Supporting Dx: ${dxBasis}`)),
            status
              ? React.createElement('span', { className: 'badge', style: { flex: 'none', color: status === 'accepted' ? 'var(--o-700)' : 'var(--muted)', background: status === 'accepted' ? 'var(--o-50)' : 'var(--bg-2)', border: `1px solid ${status === 'accepted' ? 'var(--o-150)' : 'var(--line-2)'}` } }, React.createElement(Icon, { name: status === 'accepted' ? 'check' : 'x', size: 12 }), status === 'accepted' ? 'Accepted' : 'Dismissed')
              : canReviewCodes
              ? React.createElement('div', { style: { display: 'flex', gap: 8, flex: 'none' } },
                  React.createElement('button', { onClick: () => decideEm('accepted'), className: 'btn btn-primary', style: { padding: '9px 14px', fontSize: 13 } }, React.createElement(Icon, { name: 'check', size: 14 }), 'Accept'),
                  React.createElement('button', { onClick: () => decideEm('rejected'), className: 'btn btn-ghost', style: { padding: '9px 14px', fontSize: 13 } }, 'Dismiss'))
              : pendingPill());
        })(),
        // CPT rows (procedures / orders performed in-visit)
        (st.cpt || []).map((c, i) => {
          const status = cptDec[i];
          return React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--bg-2)', marginTop: 10, opacity: status === 'rejected' ? 0.5 : 1 } },
            React.createElement('span', { className: 'mono', style: { flex: 'none', fontWeight: 700, fontSize: 13, color: 'var(--o-700)', background: '#eaf2fa', borderRadius: 8, padding: '5px 10px', textDecoration: status === 'rejected' ? 'line-through' : 'none' } }, c.code, c.modifier && React.createElement('span', { style: { color: 'var(--muted)' } }, `-${c.modifier}`)),
            React.createElement('div', { style: { flex: 1, minWidth: 0 } },
              React.createElement('div', { style: { fontSize: 14, fontWeight: 600, color: 'var(--ink)' } }, c.display),
              c.rationale && React.createElement('p', { style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 3, lineHeight: 1.5 } }, c.rationale)),
            status
              ? React.createElement('span', { className: 'badge', style: { flex: 'none', color: status === 'accepted' ? 'var(--o-700)' : 'var(--muted)', background: status === 'accepted' ? 'var(--o-50)' : 'var(--bg-2)', border: `1px solid ${status === 'accepted' ? 'var(--o-150)' : 'var(--line-2)'}` } }, React.createElement(Icon, { name: status === 'accepted' ? 'check' : 'x', size: 12 }), status === 'accepted' ? 'Accepted' : 'Dismissed')
              : canReviewCodes
              ? React.createElement('div', { style: { display: 'flex', gap: 8, flex: 'none' } },
                  React.createElement('button', { onClick: () => decideCpt(i, c.code, 'accepted'), className: 'btn btn-primary', style: { padding: '9px 14px', fontSize: 13 } }, React.createElement(Icon, { name: 'check', size: 14 }), 'Accept'),
                  React.createElement('button', { onClick: () => decideCpt(i, c.code, 'rejected'), className: 'btn btn-ghost', style: { padding: '9px 14px', fontSize: 13 } }, 'Dismiss'))
              : pendingPill());
        })),
      React.createElement('div', null,
        React.createElement(DataCard, { title: 'VITALS' },
          live
            ? (st.vitalsList.length === 0
                ? React.createElement('span', { style: { color: 'var(--faint)' } }, 'None documented')
                : React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px 28px' } }, st.vitalsList.map((x, i) => React.createElement('div', { key: i, style: { fontWeight: 600, fontSize: 15, padding: '4px 0' } }, x))))
            : React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '18px 16px' } },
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
  function AmendModal({ lv, patient, onClose, onAmended }) {
    React.useEffect(() => {
      const h = (ev) => { if (ev.key === 'Escape') onClose(); };
      window.addEventListener('keydown', h);
      return () => window.removeEventListener('keydown', h);
    }, [onClose]);
    const trapRef = window.useModalFocus ? window.useModalFocus() : null;   // #79
    const sp = lv.soap || {};
    /* Figma 13060:2748 — patient context chip "MRN · sex · age".
     * Only render the parts present in real patient data; age is derived
     * from dob when parseable (never fabricate a number). */
    const p = patient || {};
    const ageFromDob = (dob) => {
      const d = dob ? new Date(dob) : null;
      if (!d || isNaN(d.getTime())) return null;
      const now = new Date();
      let a = now.getFullYear() - d.getFullYear();
      const m = now.getMonth() - d.getMonth();
      if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
      return a >= 0 && a < 150 ? a : null;
    };
    const chipMeta = [
      p.mrn ? `MRN ${p.mrn}` : null,
      p.sex && p.sex !== '—' ? p.sex : null,
      (() => { const a = ageFromDob(p.dob); return a == null ? null : `${a}y`; })(),
    ].filter(Boolean).join(' · ');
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
    return React.createElement('div', { onClick: onClose, style: { position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(15,23,42,.5)', display: 'grid', placeItems: 'center', padding: 24 } },
      React.createElement('div', { ref: trapRef, onClick: e => e.stopPropagation(), role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Amend signed note', className: 'card fade-up', style: { width: 620, maxWidth: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 28, boxShadow: 'var(--sh-lg)' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 } },
          React.createElement('h3', { style: { fontSize: 21, fontWeight: 700 } }, 'Amend signed note'),
          React.createElement('button', { onClick: onClose, 'aria-label': 'Close', className: 'btn-quiet', style: { border: 'none', width: 32, height: 32, borderRadius: 8, display: 'grid', placeItems: 'center' } }, React.createElement(Icon, { name: 'x', size: 18, color: 'var(--muted)' }))),
        React.createElement('p', { style: { color: 'var(--muted)', fontSize: 14, marginBottom: 18 } }, 'The original signature is preserved; this records a HIPAA amendment with your reason in the audit trail.'),
        // Figma 13060:2748 — patient context chip
        p.name && React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 12, marginBottom: 14 } },
          React.createElement(Avatar, { init: p.init || '?', size: 44 }),
          React.createElement('div', { style: { flex: 1, minWidth: 0 } },
            React.createElement('div', { style: { fontSize: 15, fontWeight: 600, color: 'var(--ink)' } }, p.name),
            chipMeta && React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 3 } }, chipMeta))),
        // Figma 13060:2754 — amber "appended, never destructive" banner
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', borderRadius: 10, marginBottom: 18 } },
          React.createElement(Icon, { name: 'shieldAlert', size: 17, color: 'var(--warn)', style: { flex: 'none' } }),
          React.createElement('p', { style: { flex: 1, fontSize: 13.5, fontWeight: 500, color: 'var(--warn)', lineHeight: 1.45 } }, 'Amendments are appended to the chart, never destructive.')),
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
          React.createElement('button', { onClick: save, disabled: !canSave, className: 'btn btn-primary', style: canSave ? null : { opacity: .5, cursor: 'not-allowed' } }, React.createElement(Icon, { name: 'check', size: 15 }), busy ? 'Saving…' : 'Sign amendment'))));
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
      React.createElement('div', { style: { fontSize: 14, fontWeight: 600, marginTop: 4, color: warn ? 'var(--o-700)' : 'var(--ink)' } }, val));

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
      React.createElement('div', { className: 'card', style: { padding: '20px 24px', display: 'flex', alignItems: 'center', gap: 28, marginBottom: 18, borderColor: 'var(--o-100)', background: 'linear-gradient(180deg, var(--o-50), var(--surface))' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 16, flex: 'none' } },
          React.createElement(Avatar, { init: p.init, size: 56 }),
          React.createElement('div', null,
            React.createElement('h2', { style: { fontSize: 22, fontWeight: 700, letterSpacing: '-0.01em' } }, p.name),
            React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--muted)', marginTop: 3 } }, `${p.sex} \u00b7 ${p.dob} \u00b7 MRN ${p.mrn}`))),
        React.createElement('div', { style: { flex: 1, display: 'flex', gap: 36, paddingLeft: 12, borderLeft: '1px solid var(--o-100)' } },
          headCol('ALLERGIES', hasAllergy ? p.allergies.join(', ') : 'NKDA', hasAllergy),
          headCol('CONDITIONS', p.conditions.slice(0, 2).join(', ') || '\u2014'),
          headCol('PROVIDER', v.provider),
          headCol('DURATION', dur),
        ),
      ),
      // allergy banner
      hasAllergy && React.createElement('div', { style: { background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', borderRadius: 'var(--r-lg)', padding: '18px 22px', marginBottom: 18 } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 11, marginBottom: 8 } },
          React.createElement(Icon, { name: 'shieldAlert', size: 19, color: 'var(--o-600)', style: { flex: 'none' } }),
          React.createElement('h3', { style: { fontSize: 16, color: 'var(--o-700)', lineHeight: 1.2 } }, `${p.allergies[0]} allergy on file`)),
        React.createElement('p', { style: { fontSize: 14.5, color: 'var(--ink-2)', marginLeft: 30, lineHeight: 1.5 } }, lm ? `Patient has a documented ${p.allergies[0].toLowerCase()} allergy on file. Check compatibility before prescribing.` : `Patient has a documented ${p.allergies[0].toLowerCase()} allergy. Avoid beta-lactam antibiotics if antibiotics are considered.`),
        React.createElement('div', { className: 'mono', style: { fontSize: 13, color: 'var(--ink-2)', background: 'var(--surface)', border: '1px solid var(--warn-line)', borderRadius: 10, padding: '10px 14px', marginTop: 12, marginLeft: 30 } },
          (lm ? `Allergy list: ${p.allergies.join(', ')}.` : 'Allergy list: Penicillin (anaphylaxis), Sulfa drugs (rash).')),
      ),
      // safety alerts (live visits) — critical alerts block signing
      lm && React.createElement(SafetyAlerts, { alerts: lm.alerts }),

      // decorative waveform — #134: only when the REAL audio player isn't shown,
      // so it never implies it's visualizing the actual recording on a live visit.
      !(lm && lm.lv && lm.lv.hasAudio && window.VisitAudioPlayer) &&
        React.createElement('div', { style: { marginBottom: 18 } }, React.createElement(Waveform, { total: dur, seed: p.id.length + 5 })),

      // real audio player (#106) — only for live visits that actually have
      // uploaded audio; uses the server-stored duration (#104/#105).
      lm && lm.lv && lm.lv.hasAudio && window.VisitAudioPlayer &&
        React.createElement(window.VisitAudioPlayer, { visitId: lm.lv.id, durationSec: lm.lv.durationSec, mime: lm.lv.audioMime }),

      inFlight
        ? React.createElement('div', { className: 'card', style: { padding: 48, textAlign: 'center' } },
            lm.status === 'error'
              ? React.createElement(React.Fragment, null,
                  React.createElement('h3', { style: { fontSize: 19, color: 'var(--danger)' } }, 'Transcription failed'),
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
            // Figma 13058:2558 — transcript + SOAP expanded by default (Review & Sign)
            React.createElement('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 } },
              React.createElement(Transcript, { lines: lm ? lm.lines : D.transcript, highlight: hl }),
              React.createElement(SoapNote, { chief, onCite: setHl, soap: lm ? lm.soap : null })),
            React.createElement(StructuredData, { data: lm && lm.structured ? Object.assign({}, lm.structured, { allergies: p.allergies, _lv: lm.lv }) : null }),
            // Figma 13058:2725 — full-width "Ready to sign?" bar (reuses the sign handler)
            React.createElement('div', { className: 'card', style: { display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px', marginTop: 18, borderRadius: 'var(--r-lg)' } },
              React.createElement('div', { style: { flex: 1 } },
                React.createElement('div', { style: { fontWeight: 600, fontSize: 14, color: 'var(--ink)' } }, 'Ready to sign?'),
                React.createElement('div', { style: { fontSize: 13, color: 'var(--muted)', marginTop: 2 } }, 'Signing locks this note and writes it to the chart as FHIR.')),
              canSign && React.createElement('button', { 'data-testid': 'v2-readybar-sign', disabled: criticalBlock, title: criticalBlock ? 'Resolve critical safety alerts before signing' : undefined,
                onClick: () => {
                  if (criticalBlock) return;
                  if (!lm) { fx.toast('Note signed', { body: `${p.name}'s note sent to the chart.` }); return; }
                  window.fanoniVisits.sign(lm.lv.id)
                    .then(() => { fx.toast('Note signed', { body: `${p.name}'s note sent to the chart.` }); if (window.fanoniReload) window.fanoniReload(); })
                    .catch((e) => fx.toast('Signing blocked', { body: (e && e.message) || 'Could not sign.', tone: 'warn' }));
                },
                className: 'btn btn-primary', style: criticalBlock ? { opacity: 0.5, cursor: 'not-allowed' } : null }, React.createElement(Icon, { name: 'send', size: 15 }), 'Sign note')),
          ),
      amending && lm && React.createElement(AmendModal, { lv: lm.lv, patient: p, onClose: () => setAmending(false),
        onAmended: () => { setAmending(false); fx.toast('Note amended', { body: 'Amendment recorded with your reason.' }); if (window.fanoniReload) window.fanoniReload(); } }),
    );
  }

  window.VisitDetail = VisitDetail;
})();
