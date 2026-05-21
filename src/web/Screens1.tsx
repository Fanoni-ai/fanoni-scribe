import React, { useState } from 'react';
import { Icon } from '../mobile/icons';

type NavFn = (to: string) => void;

export function Sidebar({ route, nav }: { route: string; nav: NavFn }) {
  const items = [
    { id: 'dashboard', label: 'Dashboard', icon: <Icon.Home /> },
    { id: 'visits',    label: 'Visits',    icon: <Icon.Doc />, badge: '2' },
    { id: 'patients',  label: 'Patients',  icon: <Icon.User /> },
    { id: 'team',      label: 'Team',      icon: <Icon.Team /> },
    { id: 'analytics', label: 'Analytics', icon: <Icon.Trend /> },
  ];
  const admin = [
    { id: 'admin',  label: 'Settings',  icon: <Icon.Settings /> },
    { id: 'audit',  label: 'Audit log', icon: <Icon.Shield /> },
  ];
  return (
    <aside className="sidebar">
      <div className="brand"><span className="glyph">F</span>Fanoni Scribe</div>
      <div className="org-pill">
        <div className="org-glyph">MH</div>
        <div className="org-info">
          <div className="org-name">Mercy Health</div>
          <div className="org-sub">Internal Medicine</div>
        </div>
        <Icon.ChevD style={{ color: 'var(--fg-3)', width: 14, height: 14 }} />
      </div>
      <h6>Workspace</h6>
      {items.map(i => (
        <button key={i.id} className={'navlink ' + (route === i.id ? 'active' : '')} onClick={() => nav(i.id)}>
          <span className="navicon">{i.icon}</span>
          <span>{i.label}</span>
          {'badge' in i && i.badge && <span className="badge">{i.badge}</span>}
        </button>
      ))}
      <h6>Admin</h6>
      {admin.map(i => (
        <button key={i.id} className={'navlink ' + (route === i.id ? 'active' : '')} onClick={() => nav(i.id)}>
          <span className="navicon">{i.icon}</span>
          <span>{i.label}</span>
        </button>
      ))}
      <div className="user">
        <div className="avatar">HA</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="name">Hassan Ali, MD</div>
          <div className="role">Provider · Admin</div>
        </div>
        <Icon.ChevD style={{ color: 'var(--fg-3)', width: 14, height: 14 }} />
      </div>
    </aside>
  );
}

export function Topbar({ crumb, title, action }: { crumb?: React.ReactNode; title: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="topbar">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {crumb && <span className="crumb">{crumb}</span>}
        <h1>{title}</h1>
      </div>
      <div className="spacer" />
      <div className="search">
        <Icon.Search />
        <input placeholder="Search patients, visits, codes…" />
        <span className="kbd" style={{ marginLeft: 'auto' }}>⌘K</span>
      </div>
      <button className="icon-btn"><Icon.Bell /></button>
      {action}
    </div>
  );
}

function StatCard({ label, value, trend, trendDir, sparkline }: { label: string; value: string; trend: string; trendDir?: string; sparkline?: number[] }) {
  return (
    <div className="stat-card">
      <div className="stat-label">{label}</div>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}>
        <span className="stat-value">{value}</span>
        {sparkline && <Sparkline data={sparkline} />}
      </div>
      <div className={'stat-trend ' + (trendDir || '')}>{trend}</div>
    </div>
  );
}

function Sparkline({ data }: { data: number[] }) {
  const w = 80, h = 28;
  const max = Math.max(...data), min = Math.min(...data);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * h}`).join(' ');
  return (
    <svg className="sparkline" width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <polyline points={pts} fill="none" stroke="var(--blue-500)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ActivityRow({ icon, text, time }: { icon: React.ReactNode; text: React.ReactNode; time: string }) {
  return (
    <div className="activity-row">
      <div className="act-icon">{icon}</div>
      <div className="act-text">{text}</div>
      <div className="act-time">{time}</div>
    </div>
  );
}

function WeekChart() {
  const data = [8, 11, 9, 14, 12, 4, 0];
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const max = Math.max(...data);
  const today = 4;
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 18, height: 140, paddingBottom: 24, position: 'relative' }}>
      {data.map((v, i) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, height: '100%', justifyContent: 'flex-end', position: 'relative' }}>
          <span style={{ position: 'absolute', top: 0, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>{v || ''}</span>
          <div style={{ width: '100%', height: max ? `${(v / max) * 100}%` : 0, background: i === today ? 'var(--brand-900)' : 'var(--surface-3)', borderRadius: 6, transition: 'height 240ms ease' }} />
          <span style={{ position: 'absolute', bottom: -22, fontSize: 11, color: i === today ? 'var(--fg)' : 'var(--fg-3)', fontWeight: i === today ? 600 : 400 }}>{days[i]}</span>
        </div>
      ))}
    </div>
  );
}

function LineChart() {
  const data = Array.from({ length: 30 }, (_, i) => 4 - i * 0.05 + Math.sin(i * 0.7) * 0.3);
  const w = 480, h = 140, pad = 8;
  const max = Math.max(...data), min = Math.min(...data);
  const pts = data.map((v, i) => `${pad + (i / (data.length - 1)) * (w - pad * 2)},${pad + h - pad * 2 - ((v - min) / (max - min)) * (h - pad * 2)}`);
  return (
    <div>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 140 }}>
        <defs>
          <linearGradient id="lg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--blue-500)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--blue-500)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polyline points={`${pts[0].split(',')[0]},${h - pad} ${pts.join(' ')} ${pts[pts.length - 1].split(',')[0]},${h - pad}`} fill="url(#lg)" stroke="none" />
        <polyline points={pts.join(' ')} fill="none" stroke="var(--blue-500)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', marginTop: 8 }}>
        <span>Apr 15</span><span>May 1</span><span>Today</span>
      </div>
    </div>
  );
}

export function Dashboard({ nav }: { nav: NavFn }) {
  return (
    <>
      <Topbar crumb="Tuesday · May 15" title="Good morning, Hassan." action={<button className="btn btn-primary btn-sm" onClick={() => nav('visits')}>Review unsigned</button>} />
      <div className="page">
        <div style={{ background: 'var(--warning-bg)', border: '1px solid transparent', borderRadius: 12, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 14, marginBottom: 24 }}>
          <div style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--warning)' }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--warning)' }}>2 unsigned notes from this week</div>
            <div style={{ fontSize: 12, color: 'var(--fg-2)' }}>Maria Reyes (today) and Walk-in · D. Park (today). Notes auto-expire from draft after 7 days.</div>
          </div>
          <button className="btn btn-sm" style={{ background: 'transparent', border: '1px solid var(--warning)', color: 'var(--warning)' }} onClick={() => nav('visit')}>Review</button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          <StatCard label="Today" value="6" trend="2 remaining" />
          <StatCard label="This week" value="38" trend="+12% vs. last" trendDir="up" />
          <StatCard label="Avg note time" value="1m 48s" trend="−14s from baseline" trendDir="up" sparkline={[8,6,5,4,3,3.5,2.8,2,1.8]} />
          <StatCard label="Signed today" value="4 of 6" trend="2 drafts open" trendDir="down" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 24, marginTop: 24 }}>
          <div className="wcard">
            <div className="wcard-head">
              <h3>Today's schedule</h3>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>4 done · 2 upcoming</span>
                <button className="btn btn-sm">View all</button>
              </div>
            </div>
            <table className="wtable">
              <thead><tr><th>Time</th><th>Patient</th><th>Reason</th><th>Duration</th><th>Status</th><th></th></tr></thead>
              <tbody>
                <tr onClick={() => nav('visit')}><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>10:30 AM</td><td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="wavatar">MR</span>Maria Reyes</div></td><td style={{ color: 'var(--fg-2)' }}>Productive cough x 3d</td><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>14:32</td><td><span className="wchip draft">Draft</span></td><td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td></tr>
                <tr><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>09:15 AM</td><td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="wavatar" style={{ background: 'var(--warning-bg)', color: 'var(--warning)', borderColor: 'transparent' }}>DP</span>Daniel Park <span className="wchip walkin" style={{ height: 18, fontSize: 10 }}>Walk-in</span></div></td><td style={{ color: 'var(--fg-2)' }}>Sore throat</td><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>08:22</td><td><span className="wchip draft">Draft</span></td><td><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td></tr>
                <tr><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>08:45 AM</td><td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="wavatar">LT</span>Lina Tanaka</div></td><td style={{ color: 'var(--fg-2)' }}>Hypothyroid follow-up</td><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>12:04</td><td><span className="wchip signed">Signed</span></td><td><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td></tr>
                <tr style={{ opacity: 0.6 }}><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>11:15 AM</td><td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="wavatar">JO</span>James Okafor</div></td><td style={{ color: 'var(--fg-2)' }}>Diabetes follow-up</td><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-3)' }}>—</td><td><span className="wchip scheduled">Scheduled</span></td><td><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td></tr>
                <tr style={{ opacity: 0.6 }}><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>01:45 PM</td><td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="wavatar">PS</span>Priya Subramanian</div></td><td style={{ color: 'var(--fg-2)' }}>Right knee pain</td><td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-3)' }}>—</td><td><span className="wchip scheduled">Scheduled</span></td><td><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td></tr>
              </tbody>
            </table>
          </div>
          <div className="wcard">
            <div className="wcard-head"><h3>Recent activity</h3></div>
            <div className="wcard-body">
              <ActivityRow icon={<Icon.Check />} text={<>Lina Tanaka's note <strong>signed</strong> and sent to Epic</>} time="3m" />
              <ActivityRow icon={<Icon.Doc />} text={<>Maria Reyes's note <strong>drafted</strong> from 14:32 visit</>} time="14m" />
              <ActivityRow icon={<Icon.Mic />} text={<>Started recording — Maria Reyes</>} time="29m" />
              <ActivityRow icon={<Icon.Edit />} text={<>Edited Daniel Park's HPI</>} time="2h" />
              <ActivityRow icon={<Icon.Team />} text={<>R. Mensah (NP) joined the workspace</>} time="Yesterday" />
              <ActivityRow icon={<Icon.Check />} text={<>4 notes signed yesterday</>} time="Yesterday" />
            </div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, marginTop: 24 }}>
          <div className="wcard">
            <div className="wcard-head"><h3>Visits this week</h3><span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>Mon — Sun</span></div>
            <div className="wcard-body" style={{ paddingTop: 24 }}><WeekChart /></div>
          </div>
          <div className="wcard">
            <div className="wcard-head"><h3>Note completion time</h3><span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>Last 30 days</span></div>
            <div className="wcard-body" style={{ paddingTop: 24 }}><LineChart /></div>
          </div>
        </div>
      </div>
    </>
  );
}

export function VisitsList({ nav }: { nav: NavFn }) {
  const [filter, setFilter] = useState('all');
  const rows = [
    { time: '10:30 AM', date: 'Today',     patient: 'Maria Reyes',      reason: 'Productive cough x 3d',     duration: '14:32', status: 'draft' },
    { time: '09:15 AM', date: 'Today',     patient: 'Daniel Park',      reason: 'Sore throat',               duration: '08:22', status: 'draft', walkin: true },
    { time: '08:45 AM', date: 'Today',     patient: 'Lina Tanaka',      reason: 'Hypothyroid follow-up',     duration: '12:04', status: 'signed' },
    { time: '4:20 PM',  date: 'Yesterday', patient: 'Clara Bauer',      reason: 'Annual physical',           duration: '15:48', status: 'signed' },
    { time: '3:00 PM',  date: 'Yesterday', patient: 'Adam Schroeder',   reason: 'Back pain, chronic',        duration: '09:36', status: 'signed' },
    { time: '11:10 AM', date: 'Yesterday', patient: 'Mary Aleyamma',    reason: 'Diabetes follow-up',        duration: '18:12', status: 'signed' },
    { time: '10:00 AM', date: 'Yesterday', patient: 'Robert Frost',     reason: 'Routine medication review', duration: '07:48', status: 'signed' },
    { time: '4:45 PM',  date: 'May 13',    patient: 'Sara Mendez',      reason: 'URI symptoms',              duration: '11:22', status: 'signed' },
    { time: '2:30 PM',  date: 'May 13',    patient: 'David Choi',       reason: 'Hypertension follow-up',    duration: '13:15', status: 'signed' },
    { time: '11:00 AM', date: 'May 13',    patient: 'Anna Kovács',      reason: 'Headache, 1 wk',            duration: '16:42', status: 'signed' },
  ] as const;
  const filtered = filter === 'all' ? rows : rows.filter(r => r.status === filter);
  return (
    <>
      <Topbar crumb="Workspace" title="Visits" action={<div style={{ display: 'flex', gap: 8 }}><button className="btn btn-sm">Export</button><button className="btn btn-primary btn-sm">New visit</button></div>} />
      <div className="page">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div className="pill-tabs">
            {[['all', 'All'], ['draft', 'Drafts'], ['signed', 'Signed'], ['error', 'Errors']].map(([k, l]) => (
              <button key={k} onClick={() => setFilter(k)} className={filter === k ? 'active' : ''}>{l}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-sm">Last 7 days <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
            <button className="btn btn-sm">All providers <Icon.ChevD style={{ width: 12, height: 12 }} /></button>
          </div>
        </div>
        <div className="wcard">
          <table className="wtable">
            <thead><tr><th>Date</th><th>Patient</th><th>Reason</th><th>Provider</th><th>Duration</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {filtered.map((r, i) => (
                <tr key={i} onClick={() => nav('visit')}>
                  <td><div style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>{r.time}</div><div style={{ fontSize: 11, color: 'var(--fg-3)' }}>{r.date}</div></td>
                  <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="wavatar">{r.patient.split(' ').map(x => x[0]).join('').slice(0, 2)}</span><span>{r.patient}</span>{'walkin' in r && r.walkin && <span className="wchip walkin" style={{ height: 18, fontSize: 10 }}>Walk-in</span>}</div></td>
                  <td style={{ color: 'var(--fg-2)' }}>{r.reason}</td>
                  <td style={{ color: 'var(--fg-2)' }}>Hassan Ali, MD</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--fg-2)' }}>{r.duration}</td>
                  <td><span className={'wchip ' + r.status}>{r.status[0].toUpperCase() + r.status.slice(1)}</span></td>
                  <td style={{ width: 24 }}><Icon.ChevR style={{ color: 'var(--fg-4)', width: 16, height: 16 }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
