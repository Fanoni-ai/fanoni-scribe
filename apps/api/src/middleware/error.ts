/* Central error handler. Never leak stack traces to clients. */
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { log } from '../log.js';

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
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

  log.error('unhandled error', {
    err: (err as Error)?.message ?? String(err),
    stack: (err as Error)?.stack,
    path: req.path,
    method: req.method,
  });
  res.status(500).json({ error: 'internal', message: 'Something went wrong.' });
}
