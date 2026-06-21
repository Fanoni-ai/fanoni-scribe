/* Patient detail — profile + visit history */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, StatusBadge = window.StatusBadge, Pill = window.Pill, D = window.DATA;

  /* Rail card \u2014 matches the Figma summary cards: header row (title) over a
   * divider, then a padded body. Reuses the shared .card surface. */
  function RailCard({ title, bodyStyle, children }) {
    return React.createElement('div', { className: 'card', style: { overflow: 'hidden', width: '100%' } },
      React.createElement('div', { style: { padding: '14px 18px', borderBottom: '1px solid var(--line)' } },
        React.createElement('h3', { style: { fontSize: 14.5, color: 'var(--ink)' } }, title)),
      React.createElement('div', { style: { padding: '16px 18px', ...(bodyStyle || {}) } }, children));
  }

  function PatientDetail({ patientId, go }) {
    const fx = window.useFx();
    const role = window.useRole();
    const p = D.byId(patientId) || D.patients[0];
    const visits = D.visits.filter(v => v.patient === p.id);

    /* #97 — Edit patient via the full intake modal (PatientFormModal). */
    const editPatient = () => {
      if (!D.live) { fx.toast('Preview mode', { body: 'Sign in to a live clinic to edit patients.', tone: 'info' }); return; }
      fx.openPatientForm('edit', p.id);
    };
    /* #130 \u2014 Medications: on live, fetch the patient's real meds from the API
     * (GET /patients/:id/medications via the fanoniPatients bridge). The old
     * per-id mock literal silently showed "None recorded" for real UUID
     * patients who actually had meds. Preview/mock mode keeps sample data. */
    const MOCK_MEDS = { sofia: [['Albuterol HFA', '90 mcg \u00b7 2 puffs PRN'], ['Fluticasone', '110 mcg \u00b7 BID']], grace: [['Sumatriptan', '50 mg \u00b7 PO PRN']], david: [['Metformin', '1000 mg \u00b7 BID'], ['Lisinopril', '20 mg \u00b7 daily']], henry: [['Apixaban', '5 mg \u00b7 BID'], ['Metoprolol', '50 mg \u00b7 BID']] };
    const [meds, setMeds] = React.useState(D.live ? [] : (MOCK_MEDS[p.id] || []));
    const [medsLoading, setMedsLoading] = React.useState(!!D.live);
    React.useEffect(() => {
      if (!D.live || !window.fanoniPatients || !window.fanoniPatients.medications) { setMedsLoading(false); return; }
      let alive = true;
      setMedsLoading(true);
      window.fanoniPatients.medications(p.id)
        .then((list) => {
          if (!alive) return;
          const rows = (list || [])
            .filter((m) => m && m.status !== 'stopped' && m.status !== 'completed')
            .map((m) => [m.name, [m.dose, m.route, m.frequency].filter(Boolean).join(' \u00b7 ')]);
          setMeds(rows);
        })
        .catch(() => { if (alive) setMeds([]); })
        .finally(() => { if (alive) setMedsLoading(false); });
      return () => { alive = false; };
    }, [p.id]);
    /* Latest vitals: only when the patient record actually carries vitals \u2014
     * never fabricated. Accepts the structured-vitals shape
     * { bp, hr, temp, spo2, wt, bmi }; renders only the keys present. */
    const pv = p.vitals && typeof p.vitals === 'object' ? p.vitals : null;
    const vitalDefs = pv ? [
      ['BP', pv.bp, 'mmHg'], ['HR', pv.hr, 'bpm'], ['TEMP', pv.temp, '\u00b0F'],
      ['SPO\u2082', pv.spo2, '%'], ['WEIGHT', pv.wt, 'lb'], ['BMI', pv.bmi, ''],
    ].filter(d => d[1] != null && d[1] !== '') : [];

    /* ---- right rail summary cards (Figma 372px column) ---- */
    const condCard = React.createElement(RailCard, { key: 'cond', title: 'Active conditions', bodyStyle: { display: 'flex', flexDirection: 'column', gap: 8 } },
      p.conditions.length
        ? p.conditions.map((c, i) => React.createElement('div', { key: i, style: { display: 'flex', alignItems: 'center', gap: 8 } },
            React.createElement('span', { style: { width: 7, height: 7, borderRadius: 2, background: 'var(--brand)', flex: 'none' } }),
            React.createElement('span', { style: { fontSize: 14, fontWeight: 600, color: 'var(--ink-2)' } }, c)))
        : React.createElement('span', { style: { color: 'var(--faint)', fontSize: 13.5 } }, 'None recorded'));

    const allergyCard = React.createElement(RailCard, { key: 'alg', title: 'Allergies', bodyStyle: { display: 'flex', flexDirection: 'column', gap: 10 } },
      p.allergies.length
        ? p.allergies.map((a, i) => React.createElement('div', { key: i, style: {
            display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
            background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', borderRadius: 'var(--r)' } },
            React.createElement(Icon, { name: 'shieldAlert', size: 16, color: 'var(--warn)' }),
            React.createElement('span', { style: { fontSize: 13.5, fontWeight: 600, color: 'var(--warn)' } }, a)))
        : React.createElement(Pill, null, 'NKDA'));

    const vitalsCard = vitalDefs.length ? React.createElement(RailCard, { key: 'vit', title: 'Latest vitals',
      bodyStyle: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 } },
      vitalDefs.map((v, i) => React.createElement('div', { key: i, style: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 } },
        React.createElement('div', { style: { fontSize: 10.5, fontWeight: 600, letterSpacing: '0.04em', color: 'var(--faint)' } }, v[0]),
        React.createElement('div', { style: { display: 'flex', alignItems: 'baseline', gap: 3 } },
          React.createElement('span', { style: { fontSize: 19, fontWeight: 700, color: 'var(--ink)' } }, v[1]),
          v[2] && React.createElement('span', { style: { fontSize: 11.5, fontWeight: 500, color: 'var(--faint)' } }, v[2]))))) : null;

    const medsCard = React.createElement(RailCard, { key: 'med', title: 'Medications', bodyStyle: { display: 'flex', flexDirection: 'column', gap: 10 } },
      medsLoading
        ? React.createElement('span', { style: { color: 'var(--faint)', fontSize: 13.5 } }, 'Loading…')
        : meds.length
          ? meds.map((m, i) => React.createElement('div', { key: i },
              React.createElement('div', { style: { fontWeight: 600, fontSize: 14, color: 'var(--ink-2)' } }, m[0]),
              m[1] && React.createElement('div', { className: 'mono', style: { fontSize: 12.5, color: 'var(--faint)', marginTop: 1 } }, m[1])))
          : React.createElement('span', { style: { color: 'var(--faint)', fontSize: 13.5 } }, 'None recorded'));

    return React.createElement('div', null,
      // breadcrumb (Figma: PATIENTS \u203a <name>)
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 } },
        React.createElement('a', { onClick: () => go('patients'), style: { cursor: 'pointer', fontSize: 12.5, fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--faint)' } }, 'Patients'),
        React.createElement(Icon, { name: 'chevR', size: 13, color: 'var(--faint)' }),
        React.createElement('span', { style: { fontSize: 12.5, fontWeight: 600, letterSpacing: '0.05em', textTransform: 'uppercase', color: 'var(--ink-2)' } }, p.name)),

      // header
      React.createElement('div', { className: 'card', style: { padding: 24, display: 'flex', alignItems: 'center', gap: 20, marginBottom: 20, background: 'linear-gradient(180deg, var(--o-50), var(--surface))', borderColor: 'var(--o-100)' } },
        React.createElement(Avatar, { init: p.init, size: 56 }),
        React.createElement('div', { style: { flex: 1 } },
          React.createElement('h1', { style: { fontSize: 22, fontWeight: 700, letterSpacing: '-0.01em' } }, p.name),
          React.createElement('div', { className: 'mono', style: { fontSize: 13, color: 'var(--muted)', marginTop: 4 } }, `${p.sex} \u00b7 ${p.dob} \u00b7 ${p.age}y \u00b7 MRN ${p.mrn}`)),
        window.can(role, 'create') && React.createElement('button', { onClick: () => fx.startRecording(p.id), className: 'btn btn-primary' }, React.createElement(Icon, { name: 'mic', size: 16 }), 'New visit'),
        window.can(role, 'editPatients') && React.createElement('button', { onClick: editPatient, className: 'btn btn-quiet' }, React.createElement(Icon, { name: 'edit', size: 15 }), 'Edit')),

      // two-column layout: LEFT = visit history (flex:1), RIGHT = 372px summary rail
      React.createElement('div', { className: 'v2-pd-cols', style: { display: 'flex', gap: 16, alignItems: 'flex-start' } },
        // LEFT \u2014 visit history
        React.createElement('div', { style: { flex: 1, minWidth: 0 } },
          React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
            React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 18px', borderBottom: '1px solid var(--line)' } },
              React.createElement('h3', { style: { fontSize: 14.5 } }, 'Visit history'),
              React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`)),
            visits.length === 0
              ? React.createElement('div', { style: { padding: '48px', textAlign: 'center', color: 'var(--muted)' } }, 'No visits recorded for this patient yet.')
              : visits.map((v, i) => React.createElement('button', { key: v.id, onClick: () => window.useFx ? fx.openVisit(v.id) : null, style: {
                  display: 'grid', gridTemplateColumns: '160px 1fr 90px 120px 24px', gap: 14, alignItems: 'center', width: '100%', textAlign: 'left', padding: '14px 18px', border: 'none', borderTop: i ? '1px solid var(--line)' : 'none', background: 'transparent', cursor: 'pointer' },
                  onMouseEnter: e => e.currentTarget.style.background = 'var(--surface-2)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
                  React.createElement('div', null, React.createElement('div', { style: { fontWeight: 600, fontSize: 14 } }, v.date), React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--muted)', marginTop: 2 } }, v.time)),
                  React.createElement('div', { style: { fontSize: 14, color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, v.reason),
                  React.createElement('div', { className: 'mono', style: { fontSize: 13, color: v.duration === '\u2014' ? 'var(--faint)' : 'var(--ink-2)' } }, v.duration),
                  React.createElement('div', { style: { justifySelf: 'start' } }, React.createElement(StatusBadge, { status: v.status })),
                  React.createElement(Icon, { name: 'chevR', size: 16, color: 'var(--faint)' }))),
          )),
        // RIGHT \u2014 372px summary rail: conditions, allergies, vitals (if any), meds
        React.createElement('div', { className: 'v2-pd-rail', style: { width: 372, flex: 'none', display: 'flex', flexDirection: 'column', gap: 16 } },
          condCard, allergyCard, vitalsCard, medsCard),
      ),
    );
  }

  window.PatientDetail = PatientDetail;
})();
