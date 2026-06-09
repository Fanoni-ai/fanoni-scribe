/* Patient detail — profile + visit history */
(function () {
  const Icon = window.Icon, Avatar = window.Avatar, StatusBadge = window.StatusBadge, Pill = window.Pill, D = window.DATA;

  function InfoCard({ title, children }) {
    return React.createElement('div', { className: 'card', style: { padding: 22 } },
      React.createElement('div', { className: 'label-eyebrow', style: { marginBottom: 14 } }, title), children);
  }

  function PatientDetail({ patientId, go }) {
    const fx = window.useFx();
    const role = window.useRole();
    const p = D.byId(patientId) || D.patients[0];
    const visits = D.visits.filter(v => v.patient === p.id);
    const meds = { sofia: [['Albuterol HFA', '90 mcg \u00b7 2 puffs PRN'], ['Fluticasone', '110 mcg \u00b7 BID']], grace: [['Sumatriptan', '50 mg \u00b7 PO PRN']], david: [['Metformin', '1000 mg \u00b7 BID'], ['Lisinopril', '20 mg \u00b7 daily']], henry: [['Apixaban', '5 mg \u00b7 BID'], ['Metoprolol', '50 mg \u00b7 BID']] }[p.id] || [];

    return React.createElement('div', null,
      React.createElement('div', { style: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: 'var(--muted)', marginBottom: 20 } },
        React.createElement('a', { onClick: () => go('patients'), style: { cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 } }, React.createElement(Icon, { name: 'chevL', size: 15 }), 'Patients')),

      // header
      React.createElement('div', { className: 'card', style: { padding: 24, display: 'flex', alignItems: 'center', gap: 20, marginBottom: 20, background: 'linear-gradient(180deg, var(--o-50), var(--surface))', borderColor: 'var(--o-100)' } },
        React.createElement(Avatar, { init: p.init, size: 62 }),
        React.createElement('div', { style: { flex: 1 } },
          React.createElement('h1', { style: { fontSize: 26, fontWeight: 700, letterSpacing: '-0.01em' } }, p.name),
          React.createElement('div', { className: 'mono', style: { fontSize: 13, color: 'var(--muted)', marginTop: 4 } }, `${p.sex} \u00b7 ${p.dob} \u00b7 ${p.age}y \u00b7 MRN ${p.mrn}`)),
        window.can(role, 'create') && React.createElement('button', { onClick: () => fx.startRecording(p.id), className: 'btn btn-primary' }, React.createElement(Icon, { name: 'mic', size: 16 }), 'New visit')),

      // info grid
      React.createElement('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 18, marginBottom: 20 } },
        React.createElement(InfoCard, { title: 'ACTIVE CONDITIONS' },
          p.conditions.length ? React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 7 } }, p.conditions.map((c, i) => React.createElement(Pill, { key: i }, c))) : React.createElement('span', { style: { color: 'var(--faint)' } }, 'None recorded')),
        React.createElement(InfoCard, { title: 'ALLERGIES' },
          p.allergies.length ? React.createElement('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 7 } }, p.allergies.map((a, i) => React.createElement(Pill, { key: i, tone: 'warnDot' }, a))) : React.createElement(Pill, null, 'NKDA')),
        React.createElement(InfoCard, { title: 'MEDICATIONS' },
          meds.length ? meds.map((m, i) => React.createElement('div', { key: i, style: { padding: '4px 0' } }, React.createElement('div', { style: { fontWeight: 600, fontSize: 14 } }, m[0]), React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--muted)', marginTop: 1 } }, m[1]))) : React.createElement('span', { style: { color: 'var(--faint)' } }, 'None recorded'))),

      // visit history
      React.createElement('div', { className: 'card', style: { overflow: 'hidden' } },
        React.createElement('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 22px', borderBottom: '1px solid var(--line)' } },
          React.createElement('h3', { style: { fontSize: 17 } }, 'Visit history'),
          React.createElement('span', { style: { fontSize: 13, color: 'var(--muted)' } }, `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`)),
        visits.length === 0
          ? React.createElement('div', { style: { padding: '48px', textAlign: 'center', color: 'var(--muted)' } }, 'No visits recorded for this patient yet.')
          : visits.map((v, i) => React.createElement('button', { key: v.id, onClick: () => window.useFx ? fx.openVisit(v.id) : null, style: {
              display: 'grid', gridTemplateColumns: '160px 1fr 90px 120px 24px', gap: 16, alignItems: 'center', width: '100%', textAlign: 'left', padding: '15px 22px', border: 'none', borderTop: i ? '1px solid var(--line)' : 'none', background: 'transparent', cursor: 'pointer' },
              onMouseEnter: e => e.currentTarget.style.background = 'var(--surface-2)', onMouseLeave: e => e.currentTarget.style.background = 'transparent' },
              React.createElement('div', null, React.createElement('div', { style: { fontWeight: 600, fontSize: 14 } }, v.date), React.createElement('div', { className: 'mono', style: { fontSize: 12, color: 'var(--muted)', marginTop: 2 } }, v.time)),
              React.createElement('div', { style: { fontSize: 14, color: 'var(--ink-2)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, v.reason),
              React.createElement('div', { className: 'mono', style: { fontSize: 13, color: v.duration === '\u2014' ? 'var(--faint)' : 'var(--ink-2)' } }, v.duration),
              React.createElement('div', { style: { justifySelf: 'start' } }, React.createElement(StatusBadge, { status: v.status })),
              React.createElement(Icon, { name: 'chevR', size: 16, color: 'var(--faint)' }))),
      ),
    );
  }

  window.PatientDetail = PatientDetail;
})();
