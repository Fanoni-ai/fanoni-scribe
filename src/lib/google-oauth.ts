/* Google OAuth — frontend helper.
 *
 * WHY the hidden-button approach:
 *
 *   gsi.prompt() is One Tap — a passive overlay that browsers suppress
 *   when 3rd-party cookies are restricted or after a cancelled attempt.
 *   It also requires prompt() to run in a user-gesture context, but
 *   `await loadGsi()` breaks that chain.
 *
 *   The reliable path: pre-load GSI on mount, render an official Google
 *   button in a hidden off-screen div (ux_mode=popup), then forward our
 *   button's click to it synchronously so Chrome's popup-blocker sees a
 *   real user gesture → popup always opens.
 *
 * Usage (in a component):
 *
 *   useEffect(() => { void preloadGoogleSignIn(); }, []);
 *
 *   // Inside a click handler (synchronous):
 *   const token = await signInWithGoogle();
 */

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: IdInitConfig) => void;
          renderButton: (parent: HTMLElement, config: RenderButtonConfig) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

interface IdInitConfig {
  client_id: string;
  callback: (resp: { credential: string }) => void;
  ux_mode?: 'popup' | 'redirect';
  cancel_on_tap_outside?: boolean;
}
interface RenderButtonConfig {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill';
  width?: number;
}

const GSI_SRC  = 'https://accounts.google.com/gsi/client';
const CLIENT_ID = (import.meta as unknown as {
  env?: { VITE_GOOGLE_OAUTH_CLIENT_ID?: string };
}).env?.VITE_GOOGLE_OAUTH_CLIENT_ID ?? '';

export function isGoogleConfigured(): boolean { return CLIENT_ID.length > 0; }
export function getGoogleClientId(): string   { return CLIENT_ID; }

// ── internal state ──────────────────────────────────────────────────────────

let scriptPromise: Promise<void> | null = null;

function loadGsi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Not in browser'));
  if (window.google?.accounts?.id)   return Promise.resolve();
  if (scriptPromise)                  return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    if (existing) {
      existing.addEventListener('load',  () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services')));
      return;
    }
    const s    = document.createElement('script');
    s.src      = GSI_SRC;
    s.async    = true;
    s.defer    = true;
    s.onload   = () => resolve();
    s.onerror  = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

let hiddenContainer: HTMLDivElement | null = null;
let pendingResolve:  ((token: string) => void) | null = null;
let pendingReject:   ((err: Error) => void) | null = null;

// ── public API ──────────────────────────────────────────────────────────────

/** Pre-load GSI and render the hidden Google button. Call this in useEffect
 *  on every page that has a "Continue with Google" button so the button is
 *  ready before the user clicks — keeps signInWithGoogle() synchronous. */
export async function preloadGoogleSignIn(): Promise<void> {
  if (!isGoogleConfigured()) return;
  if (hiddenContainer)       return;

  await loadGsi();
  const gsi = window.google?.accounts?.id;
  if (!gsi) return;

  hiddenContainer = document.createElement('div');
  // Off-screen but not display:none — GSI won't render into a hidden element.
  hiddenContainer.style.cssText =
    'position:fixed;top:-9999px;left:-9999px;width:200px;height:50px;overflow:hidden;';
  document.body.appendChild(hiddenContainer);

  gsi.initialize({
    client_id: CLIENT_ID,
    ux_mode:   'popup',
    callback:  (resp) => {
      if (resp.credential) pendingResolve?.(resp.credential);
      else                 pendingReject?.(new Error('Google sign-in returned no credential'));
      pendingResolve = null;
      pendingReject  = null;
    },
    cancel_on_tap_outside: true,
  });

  gsi.renderButton(hiddenContainer, { type: 'standard', size: 'large' });
}

/** Open the Google account-picker popup and resolve with the ID token.
 *  MUST be called from a synchronous click handler so the popup is not
 *  blocked. Call preloadGoogleSignIn() in useEffect first. */
export function signInWithGoogle(): Promise<string> {
  if (!isGoogleConfigured()) {
    return Promise.reject(new Error(
      'Google sign-in is not configured. Set VITE_GOOGLE_OAUTH_CLIENT_ID at build time.',
    ));
  }
  if (!hiddenContainer) {
    return Promise.reject(new Error(
      'Google sign-in not ready — preloadGoogleSignIn() not called yet.',
    ));
  }

  return new Promise<string>((resolve, reject) => {
    pendingResolve = resolve;
    pendingReject  = reject;

    // Forward the click to the hidden official Google button. Because this
    // runs synchronously inside the original click handler, Chrome counts it
    // as a user gesture and allows the popup.
    const btn = hiddenContainer!.querySelector<HTMLElement>(
      '[role="button"], button',
    );
    if (!btn) {
      pendingResolve = null;
      pendingReject  = null;
      reject(new Error('Google sign-in button not rendered yet. Try reloading.'));
      return;
    }
    btn.click();
  });
}

/** Render the official Google branded button directly into an element.
 *  Use when the page wants Google's own branding rather than our styled button. */
export async function renderOfficialButton(el: HTMLElement, mode: 'signin' | 'signup'): Promise<void> {
  if (!isGoogleConfigured()) return;
  await loadGsi();
  window.google?.accounts.id.initialize({
    client_id: CLIENT_ID,
    ux_mode:   'popup',
    callback:  (resp) => {
      if (resp.credential) pendingResolve?.(resp.credential);
      else                 pendingReject?.(new Error('No credential'));
      pendingResolve = null;
      pendingReject  = null;
    },
  });
  window.google?.accounts.id.renderButton(el, {
    type:  'standard',
    theme: 'outline',
    size:  'large',
    text:  mode === 'signin' ? 'signin_with' : 'signup_with',
    shape: 'rectangular',
  });
}
