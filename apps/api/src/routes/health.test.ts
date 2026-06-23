import { describe, expect, it, vi } from 'vitest';
import { operationalHealthBody, publicHealthBody } from './health.js';

describe('health response contracts', () => {
  it('keeps unauthenticated liveness free of infrastructure details', () => {
    vi.stubEnv('APP_VERSION', 'abc123');
    const body = publicHealthBody(true);
    expect(body).toEqual({ ok: true, db: true, version: 'abc123' });
    const serialized = JSON.stringify(body);
    for (const forbidden of ['pipeline', 'queue', 'project', 'dataset', 'store', 'model', 'region']) {
      expect(serialized).not.toContain(forbidden);
    }
    vi.unstubAllEnvs();
  });

  it('retains operational details only in the authenticated contract', () => {
    const body = operationalHealthBody(true, { enabled: true, counts: { waiting: 0 } });
    expect(body.pipeline).toBeDefined();
    expect(body.queue).toEqual({ enabled: true, counts: { waiting: 0 } });
  });
});
