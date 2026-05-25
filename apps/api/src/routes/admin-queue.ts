/* Owner/Admin queue visibility and failed-job recovery.
 * No PHI is returned; visit ids are enough to investigate in audit logs.
 */
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getQueueStats, listFailedJobs, retryFailedJobs } from '../queue.js';

export const adminQueueRouter = Router();
adminQueueRouter.use(requireAuth);
adminQueueRouter.use(requireRole('Owner', 'Admin'));

adminQueueRouter.get('/', async (_req, res, next) => {
  try {
    res.json(await getQueueStats());
  } catch (err) { next(err); }
});

adminQueueRouter.get('/failed', async (req, res, next) => {
  try {
    const q = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25) }).parse(req.query);
    res.json({ failed: await listFailedJobs(q.limit) });
  } catch (err) { next(err); }
});

adminQueueRouter.post('/failed/retry', async (req, res, next) => {
  try {
    const body = z.object({ limit: z.coerce.number().int().min(1).max(100).default(25) }).parse(req.body ?? {});
    res.json(await retryFailedJobs(body.limit));
  } catch (err) { next(err); }
});

