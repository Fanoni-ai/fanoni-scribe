// AppShell.tsx — top-level shell with sidebar nav and screen switcher.
// Each screen is registered by id and rendered into the main pane.

import React from 'react';
import { LR } from './tokens';

type ScreenId =
  | 'worklist'
  | 'briefing'
  | 'recording'
  | 'draft'
  | 'visitdx'
  | 'codereview'
  | 'send'
  | 'states'
  | 'settings'
  | 'admin';

type ScreenComponent = React.FC<{ onNav: (id: ScreenId) => void }>;
type ScreensMap = Partial<Record<ScreenId, ScreenComponent>>;

const { c, font, mono, Icon, Wordmark, Avatar } = LR;

function Sidebar({ current, onNav }: { current: ScreenId; onNav: (id: ScreenId) => void }) {
  const items: { id: ScreenId; label: string; icon: string }[] = [
    { id: 'worklist', label: 'Worklist', icon: 'home' },
    { id: 'briefing', label: 'Pre-visit briefing', icon: 'book' },
    { id: 'recording', label: 'Live recording', icon: 'mic' },
    { id: 'draft', label: 'Draft review', icon: 'edit' },
    { id: 'visitdx', label: 'Visit DX audit', icon: 'audit' },
    { id: 'codereview', label: 'Code review', icon: 'flag' },
    { id: 'send', label: 'Send to EHR', icon: 'send' },
    { id: 'states', label: 'Empty / error states', icon: 'wifi_off' },
    { id: 'settings', label: 'Settings', icon: 'settings' },
    { id: 'admin', label: 'Compliance dashboard', icon: 'chart' },
  ];
  return (
    <div
      style={{
        width: 220,
        background: c.panel2,
        borderRight: `1px solid ${c.hair}`,
        display: 'flex',
        flexDirection: 'column',
        flexShrink: 0,
      }}
    >
      <div style={{ padding: '20px 18px 16px', borderBottom: `1px solid ${c.hair}` }}>
        <Wordmark size={16} />
      </div>
      <div style={{ padding: '12px 10px', flex: 1, overflow: 'auto' }}>
        <div
          style={{
            fontSize: 10,
            color: c.ink3,
            fontFamily: mono,
            letterSpacing: 1,
            padding: '4px 10px 8px',
            textTransform: 'uppercase',
          }}
        >
          Screens · 1–10
        </div>
        {items.map((it, i) => (
          <button
            key={it.id}
            onClick={() => onNav(it.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              width: '100%',
              padding: '8px 10px',
              border: 'none',
              cursor: 'pointer',
              background: current === it.id ? c.tint : 'transparent',
              borderRadius: 6,
              fontFamily: font,
              textAlign: 'left',
              color: current === it.id ? c.ink : c.ink2,
              fontSize: 12.5,
              fontWeight: current === it.id ? 500 : 400,
              marginBottom: 2,
            }}
          >
            <span style={{ width: 18, textAlign: 'center', fontSize: 10, color: c.ink3, fontFamily: mono }}>
              {String(i + 1).padStart(2, '0')}
            </span>
            <Icon name={it.icon} size={14} />
            {it.label}
          </button>
        ))}
      </div>
      <div
        style={{
          padding: 14,
          borderTop: `1px solid ${c.hair}`,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Avatar name="Dr. Lin" size={28} hue={20} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 500, color: c.ink }}>Dr. Anna Lin</div>
          <div style={{ fontSize: 10.5, color: c.ink3, fontFamily: mono }}>Internal medicine</div>
        </div>
        <Icon name="settings" size={14} color={c.ink3} />
      </div>
    </div>
  );
}

function ScreenFrame({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        background: c.bg,
        overflow: 'hidden',
        position: 'relative',
        fontFamily: font,
        color: c.ink,
      }}
    >
      {children}
    </div>
  );
}

function Placeholder({ name }: { name: string }) {
  return (
    <div style={{ padding: 40, color: c.ink3 }}>
      Screen <strong>{name}</strong> not registered.
    </div>
  );
}

export function App({ initial = 'worklist', screens }: { initial?: ScreenId; screens: ScreensMap }) {
  const [screen, setScreen] = React.useState<ScreenId>(initial);
  const Screen = screens[screen] || (() => <Placeholder name={screen} />);
  return (
    <div
      style={{
        width: 1440,
        height: 900,
        display: 'flex',
        background: c.bg,
        fontFamily: font,
        color: c.ink,
        boxShadow: '0 30px 80px -30px rgba(15,17,21,0.25)',
        borderRadius: 14,
        overflow: 'hidden',
        border: `1px solid ${c.hair2}`,
      }}
    >
      <Sidebar current={screen} onNav={setScreen} />
      <ScreenFrame>
        <Screen onNav={setScreen} />
      </ScreenFrame>
    </div>
  );
}

export type { ScreenId, ScreenComponent, ScreensMap };
