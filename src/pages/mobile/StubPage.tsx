/* Placeholder for screens not yet implemented in PR 1.
 * Each stub points to which PR will fill it in.
 */
import { Link, useLocation } from 'react-router-dom';

interface StubPageProps {
  title: string;
  pr: string;
}

export function StubPage({ title, pr }: StubPageProps) {
  const { pathname } = useLocation();
  return (
    <div className="mobile-shell">
      <header className="mobile-header">
        <Link to="/worklist" className="t-small">← Worklist</Link>
        <div className="mobile-header__title">{title}</div>
        <span style={{ width: 56 }} />
      </header>
      <section className="mobile-content" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 'var(--s-3)', paddingTop: 'var(--s-7)' }}>
        <div className="t-micro text-3">{pr}</div>
        <p className="text-2" style={{ margin: 0 }}>
          Screen lands in <strong>{pr}</strong>. Stub route to keep navigation honest.
        </p>
        <code className="t-mono t-small text-3">{pathname}</code>
      </section>
    </div>
  );
}
