/* Brand assets shared across Scribe + EHR.
 *
 * The mark is 4 overlapping circles (2x2 grid) with purple/blue/violet/cyan
 * gradients — same as Fanoni EHR's `public/fanoni-logo.svg`. Defined inline
 * here as a React component so it color-themes via currentColor where
 * needed and scales cleanly at any size.
 */
import type { CSSProperties } from 'react';

interface BrandProps {
  size?: number;
  variant?: 'on-light' | 'on-dark';
  style?: CSSProperties;
}

/* The Fanoni logo mark — 4 overlapping gradient circles. */
export function BrandMark({ size = 32, style }: { size?: number; style?: CSSProperties }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 56 56"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={style}
      aria-label="Fanoni"
    >
      <defs>
        <linearGradient id="fb1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#6D28D9" />
        </linearGradient>
        <linearGradient id="fb2" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="fb3" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#6366F1" />
        </linearGradient>
        <linearGradient id="fb4" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#06B6D4" />
          <stop offset="100%" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="14" fill="url(#fb1)" opacity="0.85" />
      <circle cx="36" cy="20" r="14" fill="url(#fb2)" opacity="0.75" />
      <circle cx="20" cy="36" r="14" fill="url(#fb3)" opacity="0.75" />
      <circle cx="36" cy="36" r="14" fill="url(#fb4)" opacity="0.75" />
    </svg>
  );
}

/* "Fanoni Scribe" wordmark — used next to the mark in sidebar/auth headers.
 *  Matches EHR's "ink" near-black for consistent visual weight. */
export function Wordmark({ size = 16, variant = 'on-light', style }: BrandProps) {
  return (
    <span style={{
      fontWeight: 600,
      fontSize: size,
      letterSpacing: '-0.01em',
      color: variant === 'on-dark' ? '#ffffff' : '#0F1115',
      ...style,
    }}>
      Fanoni Scribe
    </span>
  );
}
