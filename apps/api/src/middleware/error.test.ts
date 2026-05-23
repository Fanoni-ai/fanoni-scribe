import { describe, expect, it, vi } from 'vitest';
import { ZodError, z } from 'zod';
import { HttpError, errorHandler } from './error.js';

/* Build a fake Express (res, req, next) trio just sufficient for the
 * handler. We're testing the contract: status code + JSON body. */
function harness() {
  const res = {
    statusCode: 200,
    body: undefined as unknown,
    status(code: number) { this.statusCode = code; return this; },
    json(payload: unknown) { this.body = payload; return this; },
  };
  const req = { path: '/api/x', method: 'GET' } as any;
  const next = vi.fn();
  return { res, req, next };
}

describe('errorHandler', () => {
  it('maps a ZodError to 400 with field issues', () => {
    const { res, req, next } = harness();
    const zerr = (() => {
      try {
        z.object({ name: z.string().min(1) }).parse({ name: '' });
        return null;
      } catch (e) {
        return e as ZodError;
      }
    })();
    errorHandler(zerr, req, res as any, next);
    expect(res.statusCode).toBe(400);
    expect((res.body as { error: string }).error).toBe('validation');
    expect(next).not.toHaveBeenCalled();
  });

  it('passes HttpError through with its own status + code', () => {
    const { res, req, next } = harness();
    errorHandler(new HttpError(409, 'conflict', 'Already exists'), req, res as any, next);
    expect(res.statusCode).toBe(409);
    expect(res.body).toEqual({ error: 'conflict', message: 'Already exists', details: undefined });
  });

  it('hides unknown errors behind a generic 500 — never leaks stack', () => {
    const { res, req, next } = harness();
    errorHandler(new Error('private internal detail with secret'), req, res as any, next);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'internal', message: 'Something went wrong.' });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});
