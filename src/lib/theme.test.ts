/* Unit tests for the theme initializer (#146).
 *
 * The CSS layer is already token-driven; this module's only job is to set
 * data-theme on <html> from a combination of OS preference + the user's
 * stored choice. Tests stub a minimal DOM (no jsdom dependency) — the
 * module only touches document.documentElement.dataset and localStorage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* Fresh module per test — initTheme caches "listener attached". */
async function loadTheme() {
  vi.resetModules();
  return import('./theme');
}

/* Hand-rolled tiny DOM stubs. The theme module only needs:
 *   document.documentElement.dataset.theme  (set/read)
 *   window.matchMedia(query).matches + addEventListener('change', cb)
 *   window.localStorage.getItem / setItem
 */
function makeEnv(initial: { matchesDark: boolean; storage?: Record<string, string> }) {
  const dataset: Record<string, string> = {};
  const storage = new Map(Object.entries(initial.storage ?? {}));
  const listeners = new Set<(e: { matches: boolean }) => void>();
  let currentDark = initial.matchesDark;

  const matchMedia = (query: string) => ({
    matches: query.includes('dark') ? currentDark : false,
    media: query,
    addEventListener: (_t: string, cb: (e: { matches: boolean }) => void) => listeners.add(cb),
    removeEventListener: (_t: string, cb: (e: { matches: boolean }) => void) => listeners.delete(cb),
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  });

  const documentStub = { documentElement: { dataset } };
  const localStorageStub = {
    getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
    setItem: (k: string, v: string) => { storage.set(k, v); },
    removeItem: (k: string) => { storage.delete(k); },
    clear: () => storage.clear(),
    key: () => null, length: 0,
  };
  const windowStub = { matchMedia, localStorage: localStorageStub };

  vi.stubGlobal('document', documentStub);
  vi.stubGlobal('window', windowStub);

  return {
    dataset,
    storage,
    listeners,
    flipOsTo(dark: boolean) {
      currentDark = dark;
      listeners.forEach((cb) => cb({ matches: dark }));
    },
  };
}

beforeEach(() => {
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('initTheme — system mode (default)', () => {
  it('applies "dark" when OS prefers dark and no override is stored', async () => {
    const env = makeEnv({ matchesDark: true });
    const { initTheme } = await loadTheme();
    initTheme();
    expect(env.dataset.theme).toBe('dark');
  });

  it('applies "light" when OS prefers light and no override is stored', async () => {
    const env = makeEnv({ matchesDark: false });
    const { initTheme } = await loadTheme();
    initTheme();
    expect(env.dataset.theme).toBe('light');
  });
});

describe('initTheme — explicit override', () => {
  it('honors localStorage "dark" even if OS prefers light', async () => {
    const env = makeEnv({ matchesDark: false, storage: { 'fanoni.theme': 'dark' } });
    const { initTheme } = await loadTheme();
    initTheme();
    expect(env.dataset.theme).toBe('dark');
  });

  it('honors localStorage "light" even if OS prefers dark', async () => {
    const env = makeEnv({ matchesDark: true, storage: { 'fanoni.theme': 'light' } });
    const { initTheme } = await loadTheme();
    initTheme();
    expect(env.dataset.theme).toBe('light');
  });

  it('falls back to system on an unknown stored value (garbage-safe)', async () => {
    const env = makeEnv({ matchesDark: true, storage: { 'fanoni.theme': 'neon' } });
    const { initTheme } = await loadTheme();
    initTheme();
    expect(env.dataset.theme).toBe('dark');
  });
});

describe('OS toggle reactivity', () => {
  it('updates theme when OS preference changes AND mode is "system"', async () => {
    const env = makeEnv({ matchesDark: false });
    const { initTheme } = await loadTheme();
    initTheme();
    expect(env.dataset.theme).toBe('light');
    env.flipOsTo(true);
    expect(env.dataset.theme).toBe('dark');
    env.flipOsTo(false);
    expect(env.dataset.theme).toBe('light');
  });

  it('does NOT follow OS when a hard override is set', async () => {
    const env = makeEnv({ matchesDark: false, storage: { 'fanoni.theme': 'light' } });
    const { initTheme } = await loadTheme();
    initTheme();
    expect(env.dataset.theme).toBe('light');
    env.flipOsTo(true);
    expect(env.dataset.theme).toBe('light');
  });
});

describe('setTheme / getTheme', () => {
  it('setTheme persists + applies immediately', async () => {
    const env = makeEnv({ matchesDark: false });
    const { initTheme, setTheme, getTheme } = await loadTheme();
    initTheme();
    setTheme('dark');
    expect(env.storage.get('fanoni.theme')).toBe('dark');
    expect(env.dataset.theme).toBe('dark');
    expect(getTheme()).toBe('dark');
  });

  it('setTheme("system") returns the OS-resolved theme', async () => {
    const env = makeEnv({ matchesDark: true });
    const { initTheme, setTheme } = await loadTheme();
    initTheme();
    setTheme('light');
    expect(env.dataset.theme).toBe('light');
    setTheme('system');
    expect(env.dataset.theme).toBe('dark');
  });
});

describe('idempotence', () => {
  it('calling initTheme twice does not double-attach the listener', async () => {
    const env = makeEnv({ matchesDark: false });
    const { initTheme } = await loadTheme();
    initTheme();
    initTheme();
    expect(env.listeners.size).toBe(1);
  });
});
