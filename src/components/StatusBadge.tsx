interface StatusBadgeProps {
  kind: 'draft' | 'ready' | 'live';
  children: React.ReactNode;
}

export function StatusBadge({ kind, children }: StatusBadgeProps) {
  return <span className={`status-badge status-badge--${kind}`}>{children}</span>;
}
