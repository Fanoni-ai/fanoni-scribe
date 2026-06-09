/* Auth split-screen — ported from the V2 prototype's AuthSplit.
 * Left: gradient brand panel with the pitch. Right: the auth form
 * (children). Below 1024px the brand panel hides and the form fills
 * the viewport, preserving the existing mobile layout untouched.
 */
import type { ReactNode } from 'react';
import { BrandMark } from './Brand';
import { Icon } from './Icon';

export function AuthSplit({ children }: { children: ReactNode }) {
  return (
    <div className="auth-split">
      <div className="auth-split__brand" aria-hidden>
        <span className="auth-split__logo">
          <BrandMark size={36} />
          <span>Fanoni</span>
        </span>
        <div>
          <h2 className="auth-split__headline">
            Documentation that<br />disappears into the visit.
          </h2>
          <p className="auth-split__sub">
            Ambient AI that listens, drafts a structured SOAP note, and hands it
            back ready to review &amp; sign — so you can stay present with the
            patient in front of you.
          </p>
        </div>
        <div className="auth-split__badges">
          <span><Icon.Shield style={{ width: 17, height: 17 }} /> HIPAA-shaped</span>
          <span><Icon.Shield style={{ width: 16, height: 16 }} /> Encrypted &amp; multi-tenant</span>
        </div>
      </div>
      <div className="auth-split__form">{children}</div>
    </div>
  );
}
