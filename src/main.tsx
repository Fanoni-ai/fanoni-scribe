import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './lib/auth-context';
import { applyTheme, getInitialTheme } from './lib/theme';

// Untitled UI's Tailwind v4 globals — imports tailwindcss + theme.css + typography.css
// + 3 plugins (typography, react-aria-components, animate). MUST load FIRST so the
// shadcn semantic vars (--background, etc) are defined before any UU component renders.
import '@/styles/globals.css';
// Fanoni brand overrides — recolors UU's purple brand to the EHR "ink" palette.
// Must load AFTER globals.css to shadow UU's --color-bg-brand-solid etc.
import './styles/brand-overrides.css';
// Legacy custom CSS — coexists with UU during migration. Loaded AFTER so legacy
// class names (--blue-600, --surface-1, .wapp, .mobile-shell) win where targeted.
import './styles/tokens.css';
import './styles/mobile.css';
import './styles/web.css';

applyTheme(getInitialTheme());

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
