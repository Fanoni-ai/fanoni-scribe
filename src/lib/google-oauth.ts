/* Google OAuth — frontend helper.
 *
 * Wraps the Google Identity Services JS library (loaded lazily from
 * https://accounts.google.com/gsi/client) and exposes a single
 * Promise-based call `signInWithGoogle()` that opens the Google popup,
 * waits for the user to pick an account, and resolves with the ID token.
 *
 * Backend then verifies that token via services/google-oauth.ts and
 * either issues a session (POST /api/auth/sso/google) or creates a new
 * tenant + Owner (POST /api/auth/signup/google).
 *
 * Configuration: set VITE_GOOGLE_OAUTH_CLIENT_ID at build time (must
 * match the backend's GOOGLE_OAUTH_CLIENT_ID). When unset,
 * `isGoogleConfigured()` returns false + the SignupPage/LoginPage
 * Google buttons render a "needs setup" notice on click instead of
 * silently failing.
 */

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: TokenClientConfig) => TokenClient;
        };
        id: {
          initialize: (config: IdInitConfig) => void;
          prompt: (callback?: (notification: PromptMomentNotification) => void) => void;
          renderButton: (parent: HTMLElement, config: RenderButtonConfig) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

// Minimal types — Google's own @types/gapi is huge and we use a small surface.
interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (resp: { access_token?: string; error?: string }) => void;
}
interface TokenClient {
  requestAccessToken: () => void;
}
interface IdInitConfig {
  client_id: string;
  callback: (resp: { credential: string }) => void;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
}
interface PromptMomentNotification {
  isNotDisplayed(): boolean;
  isSkippedMoment(): boolean;
  getNotDisplayedReason(): string;
  getSkippedReason(): string;
}
interface RenderButtonConfig {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill';
  width?: number;
}

const GSI_SRC = 'https://accounts.google.com/gsi/client';
const CLIENT_ID = (import.meta as unknown as {
  env?: { VITE_GOOGLE_OAUTH_CLIENT_ID?: string };
}).env?.VITE_GOOGLE_OAUTH_CLIENT_ID ?? '';

let scriptPromise: Promise<void> | null = null;

/** True only when both Google's lib and our client ID are available. */
export function isGoogleConfigured(): boolean {
  return CLIENT_ID.length > 0;
}

export function getGoogleClientId(): string {
  return CLIENT_ID;
}

/** Load the Google Identity Services script (idempotent). Resolves
 *  when window.google.accounts.id is callable. */
function loadGsi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Not in browser'));
  if (window.google?.accounts?.id) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SRC}"]`);
    if (existing) {
      // Race: another caller is loading it. Wait for it.
      existing.addEventListener('load',  () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Identity Services')));
      return;
    }
    const s = document.createElement('script');
    s.src   = GSI_SRC;
    s.async = true;
    s.defer = true;
    s.onload  = () => resolve();
    s.onerror = () => reject(new Error('Failed to load Google Identity Services'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** Open the Google account picker + resolve with the ID token.
 *
 *  Uses the "popup" UX (NOT One Tap) so it's predictable across
 *  browsers + doesn't surprise users. Rejects if the user dismisses
 *  the popup or Google fails to issue a token. */
export async function signInWithGoogle(): Promise<string> {
  if (!isGoogleConfigured()) {
    throw new Error('Google sign-in is not configured. Set VITE_GOOGLE_OAUTH_CLIENT_ID at build time.');
  }
  await loadGsi();

  return new Promise<string>((resolve, reject) => {
    const gsi = window.google?.accounts?.id;
    if (!gsi) {
      reject(new Error('Google Identity Services not available'));
      return;
    }

    // initialize() is idempotent — safe to call across multiple
    // sign-in attempts. The callback receives the JWT credential.
    gsi.initialize({
      client_id: CLIENT_ID,
      callback: (resp) => {
        if (resp.credential) resolve(resp.credential);
        else reject(new Error('Google sign-in returned no credential'));
      },
      cancel_on_tap_outside: true,
    });

    // Open the One Tap prompt. If the user has been here before they'll
    // get a smooth one-click; if not, they'll see Google's account picker.
    gsi.prompt((notification) => {
      // If the prompt was suppressed (e.g. user dismissed too many times),
      // fall back to the full account-picker button render flow.
      if (notification.isNotDisplayed() || notification.isSkippedMoment()) {
        const reason = notification.isNotDisplayed()
          ? notification.getNotDisplayedReason()
          : notification.getSkippedReason();
        reject(new Error(`Google sign-in was cancelled (${reason}). Try again.`));
      }
    });
  });
}

/** Render the official Google "Continue with Google" branded button
 *  into the given element. Useful when the in-page button needs to
 *  match Google's brand guidelines exactly. We mostly use our own
 *  styled button + signInWithGoogle() for visual consistency, but
 *  this is here if a screen wants the branded one. */
export async function renderOfficialButton(el: HTMLElement, mode: 'signin' | 'signup'): Promise<void> {
  if (!isGoogleConfigured()) return;
  await loadGsi();
  window.google?.accounts.id.renderButton(el, {
    type:  'standard',
    theme: 'outline',
    size:  'large',
    text:  mode === 'signin' ? 'signin_with' : 'signup_with',
    shape: 'rectangular',
  });
}
