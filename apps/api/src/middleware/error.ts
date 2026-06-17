/* Central error handler. Never leak stack traces to clients. */
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { log } from '../log.js';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'validation', issues: err.flatten().fieldErrors });
    return;
  }
  if (err instanceof HttpError) {
    if (err.status >= 500) log.error('http error', { code: err.code, message: err.message, path: req.path });
    res.status(err.status).json({ error: err.code, message: err.message, details: err.details });
    return;
  }

  // Body-parser / http-errors-style client errors carry a numeric status
  // (malformed JSON -> 400, payload too large -> 413). Honor it rather than
  // masking a bad request as a 500 — without leaking the raw message or stack.
  const clientStatus = (err as { status?: number; statusCode?: number })?.status
    ?? (err as { statusCode?: number })?.statusCode;
  if (typeof clientStatus === 'number' && clientStatus >= 400 && clientStatus < 500) {
    const type = (err as { type?: string })?.type;
    const code = type === 'entity.too.large' ? 'payload-too-large'
      : type === 'entity.parse.failed' ? 'invalid-json'
      : 'bad-request';
    const message = clientStatus === 413 ? 'Request body too large.' : 'Malformed request body.';
    res.status(clientStatus).json({ error: code, message });
    return;
  }

  log.error('unhandled error', {
    err: (err as Error)?.message ?? String(err),
    stack: (err as Error)?.stack,
    path: req.path,
    method: req.method,
  });
  res.status(500).json({ error: 'internal', message: 'Something went wrong.' });
}
