/* Marketing landing — ported from the V2 prototype's Landing screen.
 * Desktop-first; the `/` route shows this on wide viewports and the
 * mobile SplashPage (PWA install prompt) on narrow ones.
 */
import { Link } from 'react-router-dom';
import { BrandMark } from '../../components/Brand';
import { Icon } from '../../components/Icon';

const FEATURES = [
  {
    icon: <Icon.Mic style={{ width: 22, height: 22 }} />,
    title: 'Record the visit',
    body: 'One tap to capture the conversation, ambiently, in the background.',
  },
  {
    icon: <Icon.Doc style={{ width: 22, height: 22 }} />,
    title: 'It drafts the note',
    body: 'A structured SOAP note — coded, cited, and organized in seconds.',
  },
  {
    icon: <Icon.Check style={{ width: 22, height: 22 }} />,
    title: 'Review & sign',
    body: 'Skim the citations, fix anything, and sign. The chart is done.',
  },
];

export function LandingPage() {
  return (
    <div className="landing">
      <header className="landing__top">
        <span className="landing__logo">
          <BrandMark size={34} />
          <span className="landing__wordmark">Fanoni</span>
        </span>
        <Link to="/login" className="btn btn-ghost">Sign in</Link>
      </header>

      <main className="landing__hero">
        <span className="landing__badge">
          <span className="landing__pulse" aria-hidden />
          Ambient AI medical scribe
        </span>
        <h1 className="landing__headline">
          The note writes<br /><em>itself.</em>
        </h1>
        <p className="landing__sub">
          Record the visit. Fanoni transcribes the conversation and drafts a
          structured SOAP note — coded, cited, and ready for you to review and
          sign in seconds.
        </p>
        <div className="landing__ctas">
          <Link to="/signup" className="btn btn-primary btn-lg">
            Create your clinic <Icon.ChevR style={{ width: 18, height: 18 }} />
          </Link>
          <Link to="/login" className="btn btn-lg">Sign in</Link>
        </div>
        <p className="landing__trust">
          <strong>HIPAA-shaped</strong> · Multi-tenant · No credit card to start
        </p>

        <div className="landing__features">
          {FEATURES.map((f) => (
            <div key={f.title} className="landing__feature">
              <div className="landing__feature-ico">{f.icon}</div>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
