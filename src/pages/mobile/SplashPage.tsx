import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandMark } from '../../components/Brand';
import { useAuth } from '../../lib/auth-context';

export function SplashPage() {
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (loading) return;
    // Everyone lands in the unified web shell; it responds to viewport width
    // so phones get the narrow layout automatically.
    const dest = user ? '/web' : '/login';
    const t = setTimeout(() => navigate(dest, { replace: true }), 900);
    return () => clearTimeout(t);
  }, [navigate, loading, user]);

  return (
    <div className="splash">
      <div className="splash__mark">
        <BrandMark size={48} />
      </div>
      <div className="splash__word">
        Fanoni <em>scribe.</em>
      </div>
      <div className="splash__tag">be present.</div>
    </div>
  );
}
