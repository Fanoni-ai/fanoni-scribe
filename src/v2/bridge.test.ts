import { afterEach, describe, expect, it, vi } from 'vitest';
import { isLiveData, liveOrMock, freezeDataReference } from './bridge';

/* The bridge helpers operate on the global `window`. The frontend vitest env is
 * 'node', so we stub a real window object (no mocking of the functions under
 * test — they run for real against a real object). */
afterEach(() => vi.unstubAllGlobals());

describe('isLiveData', () => {
  it('is false when DATA is missing or not live', () => {
    vi.stubGlobal('window', {});
    expect(isLiveData()).toBe(false);
    vi.stubGlobal('window', { DATA: {} });
    expect(isLiveData()).toBe(false);
    vi.stubGlobal('window', { DATA: { live: false } });
    expect(isLiveData()).toBe(false);
  });

  it('is true once DATA.live is set', () => {
    vi.stubGlobal('window', { DATA: { live: true } });
    expect(isLiveData()).toBe(true);
  });
});

describe('liveOrMock', () => {
  it('picks the mock value when not live', () => {
    vi.stubGlobal('window', { DATA: { live: false } });
    expect(liveOrMock('LIVE', 'MOCK')).toBe('MOCK');
  });
  it('picks the live value when live', () => {
    vi.stubGlobal('window', { DATA: { live: true } });
    expect(liveOrMock('LIVE', 'MOCK')).toBe('LIVE');
  });
});

describe('freezeDataReference', () => {
  it('prevents reassigning window.DATA but keeps keys mutable', () => {
    const win: { DATA?: Record<string, unknown> } = { DATA: { live: true, n: 1 } };
    vi.stubGlobal('window', win);

    freezeDataReference();

    // Reassigning the reference is blocked (strict mode → throws).
    expect(() => { (window as { DATA?: unknown }).DATA = { live: false }; }).toThrow();
    // The original object is untouched...
    expect(window.DATA?.live).toBe(true);
    // ...and its keys are still mutable (fanoniReload re-runs Object.assign).
    Object.assign(window.DATA as object, { n: 2, fresh: 'ok' });
    expect((window.DATA as Record<string, unknown>).n).toBe(2);
    expect((window.DATA as Record<string, unknown>).fresh).toBe('ok');
  });

  it('is a no-op when DATA is missing', () => {
    vi.stubGlobal('window', {});
    expect(() => freezeDataReference()).not.toThrow();
  });
});
