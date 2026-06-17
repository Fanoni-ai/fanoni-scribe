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

  /* #77 — adversarial probes found malformed/oversized bodies returning 500.
   * body-parser raises errors carrying an HTTP status; honor it (400/413). */
  it('maps a malformed-JSON body-parser error to 400 (not 500)', () => {
    const { res, req, next } = harness();
    const syntax = Object.assign(new SyntaxError('Unexpected token'), { status: 400, type: 'entity.parse.failed' });
    errorHandler(syntax, req, res as any, next);
    expect(res.statusCode).toBe(400);
    expect((res.body as { error: string }).error).toBe('invalid-json');
  });

  it('maps an oversized-payload body-parser error to 413 (not 500)', () => {
    const { res, req, next } = harness();
    const tooLarge = Object.assign(new Error('request entity too large'), { status: 413, type: 'entity.too.large' });
    errorHandler(tooLarge, req, res as any, next);
    expect(res.statusCode).toBe(413);
    expect((res.body as { error: string }).error).toBe('payload-too-large');
  });

  it('does not leak the raw message of a client error', () => {
    const { res, req, next } = harness();
    const syntax = Object.assign(new SyntaxError('secret parser internals at line 5'), { status: 400, type: 'entity.parse.failed' });
    errorHandler(syntax, req, res as any, next);
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});
