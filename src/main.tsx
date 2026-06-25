import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { AuthProvider } from './lib/auth-context';
import { initTheme } from './lib/theme';

/* The product UI is the Figma design (src/v2) — light theme by default,
 * dark theme served when the OS prefers it (initTheme; #146). Only base
 * font + token resets remain global. */
import './styles/fonts.css';
import './styles/tokens.css';

initTheme();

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
