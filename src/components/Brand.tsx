import type { CSSProperties } from 'react';

interface BrandProps {
  size?: number;
  variant?: 'on-light' | 'on-dark';
  style?: CSSProperties;
}

/* Brand glyph — italic serif "F" on the V2 terracotta gradient square. */
export function BrandMark({ size = 26 }: { size?: number }) {
  const radius = Math.round(size * 0.3);
  return (
    <span
      style={{
        width: size, height: size, borderRadius: radius,
        background: 'linear-gradient(150deg, var(--o-400), var(--o-600))', color: '#fff',
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: 'var(--font-serif)', fontStyle: 'italic', fontWeight: 500,
        fontSize: Math.round(size * 0.62),
      }}
      aria-hidden
    >
      F
    </span>
  );
}

/* "Fanoni Scribe" wordmark — used in splash, login, sidebar */
export function Wordmark({ size = 15, variant = 'on-light', style }: BrandProps) {
  return (
    <span style={{
      fontWeight: 600,
      fontSize: size,
      letterSpacing: '-0.005em',
      color: variant === 'on-dark' ? 'var(--on-brand)' : 'var(--fg)',
      ...style,
    }}>
      Fanoni Scribe
    </span>
  );
}
