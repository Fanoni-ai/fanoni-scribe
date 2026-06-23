/* Theme initializer. The CSS variable system in src/styles/tokens.css
 * already defines a complete dark palette under [data-theme="dark"]; this
 * module is the missing piece that actually sets the attribute.
 *
 * Behavior:
 *   - On boot, read localStorage('fanoni.theme'): 'light' | 'dark' | 'system'
 *     (or absent → 'system'). Apply the chosen theme to <html>.
 *   - When in 'system' mode, follow the OS via prefers-color-scheme and
 *     re-apply on changes (user toggles their OS theme mid-session).
 *   - Idempotent — calling initTheme() twice is fine; the listener is
 *     attached once.
 *
 * The Settings module (#50) can later wire a "Theme" radio that calls
 * setTheme('light'|'dark'|'system') — that's the only API the UI needs.
 *
 * Implements #146. Before this module existed, the SPA always rendered
 * the light palette regardless of system preference.
 */
export type ThemeChoice = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'fanoni.theme';
const MEDIA = '(prefers-color-scheme: dark)';

function getChoice(): ThemeChoice {
  if (typeof window === 'undefined') return 'system';
  const raw = window.localStorage.getItem(STORAGE_KEY);
  return raw === 'light' || raw === 'dark' || raw === 'system' ? raw : 'system';
}

function resolveTheme(choice: ThemeChoice): 'light' | 'dark' {
  if (choice !== 'system') return choice;
  return window.matchMedia(MEDIA).matches ? 'dark' : 'light';
}

function apply(theme: 'light' | 'dark') {
  document.documentElement.dataset.theme = theme;
}

let mediaListenerAttached = false;

export function initTheme(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  apply(resolveTheme(getChoice()));

  /* Expose the API to the V2 prototype (.js files that can't import TS).
   * Bridge typing lives in src/v2/bridge.ts. */
  window.fanoniSetTheme = setTheme;
  window.fanoniGetTheme = getTheme;

  if (mediaListenerAttached) return;
  mediaListenerAttached = true;

  /* Follow OS toggles only while the user hasn't overridden — the choice
   * stays whichever 'system' the user explicitly picked. */
  window.matchMedia(MEDIA).addEventListener('change', () => {
    if (getChoice() === 'system') apply(resolveTheme('system'));
  });
}

export function setTheme(choice: ThemeChoice): void {
  window.localStorage.setItem(STORAGE_KEY, choice);
  apply(resolveTheme(choice));
}

export function getTheme(): ThemeChoice {
  return getChoice();
}
