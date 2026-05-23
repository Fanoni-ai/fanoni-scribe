/* Bearer-token gate. Populates req.user from a valid access token.
 * Anything not under /api/auth must pass through here.
 */
import type { NextFunction, Request, Response } from 'express';
import { verifyAccess, type AccessClaims } from '../auth.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AccessClaims;
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'unauthenticated', message: 'Missing bearer token' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  try {
    req.user = verifyAccess(token);
    next();
  } catch {
    res.status(401).json({ error: 'unauthenticated', message: 'Invalid or expired token' });
  }
}

export function requireRole(...allowed: AccessClaims['role'][]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) { res.status(401).json({ error: 'unauthenticated' }); return; }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({ error: 'forbidden', message: `Requires one of: ${allowed.join(', ')}` });
      return;
    }
    next();
  };
}
