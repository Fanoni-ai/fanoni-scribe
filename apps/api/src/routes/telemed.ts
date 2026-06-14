/* Telehealth — Daily.co room creation.
 * POST /api/telemed/room  (requireAuth)
 *   → creates a private Daily.co room + provider token (owner) + patient token (guest)
 *   → returns { roomUrl, providerToken, patientToken }
 *
 * If DAILY_API_KEY is unset the endpoint returns 503 so callers can degrade
 * gracefully. All Daily.co calls are direct REST (no SDK) to keep the bundle
 * small and avoid an extra dep.
 */
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { withTenant } from '../db.js';
import { env } from '../env.js';

export const telemedRouter = Router();
telemedRouter.use(requireAuth);

const DAILY_BASE = 'https://api.daily.co/v1';
const ROOM_TTL_S = 3600; // 1 h

const CreateRoomBody = z.object({
  encounterId: z.string().min(1),
});

telemedRouter.post('/room', requireRole('Owner', 'Admin', 'Provider'), async (req, res, next) => {
  try {
    if (!env.DAILY_API_KEY) {
      throw new HttpError(503, 'not-configured', 'Daily.co API key not set — telemedicine is not available');
    }

    const { encounterId } = CreateRoomBody.parse(req.body);

    // #76 — bind the room to a visit the caller's tenant actually owns. Without
    // this, any authenticated user could mint a Daily.co room (and a provider
    // token) for an arbitrary encounter id. The visit is a FHIR Encounter
    // (migration 001), so encounterId is the visit id; RLS scopes the lookup.
    const ownsEncounter = await withTenant(req.user!.tid, async (client) => {
      const { rows } = await client.query<{ id: string }>(
        'SELECT id FROM visits WHERE id = $1', [encounterId],
      );
      return rows.length > 0;
    });
    if (!ownsEncounter) {
      throw new HttpError(404, 'not-found', 'Encounter not found in your clinic');
    }

    const exp = Math.floor(Date.now() / 1000) + ROOM_TTL_S;
    const roomName = `enc-${encounterId}-${Date.now()}`;

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.DAILY_API_KEY}`,
    };

    // 1. Create private room
    const roomResp = await fetch(`${DAILY_BASE}/rooms`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: roomName,
        privacy: 'private',
        properties: { exp, enable_chat: false, enable_screenshare: false },
      }),
    });
    if (!roomResp.ok) {
      const err = await roomResp.text();
      throw new HttpError(502, 'daily-error', `Daily.co room creation failed: ${err}`);
    }
    const room = await roomResp.json() as { url: string; name: string };

    // 2. Provider token (owner = can start the call, admit guests)
    const provResp = await fetch(`${DAILY_BASE}/meeting-tokens`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ properties: { room_name: room.name, is_owner: true, exp } }),
    });
    if (!provResp.ok) {
      const err = await provResp.text();
      throw new HttpError(502, 'daily-error', `Provider token creation failed: ${err}`);
    }
    const { token: providerToken } = await provResp.json() as { token: string };

    // 3. Patient token (non-owner)
    const patResp = await fetch(`${DAILY_BASE}/meeting-tokens`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ properties: { room_name: room.name, is_owner: false, exp } }),
    });
    if (!patResp.ok) {
      const err = await patResp.text();
      throw new HttpError(502, 'daily-error', `Patient token creation failed: ${err}`);
    }
    const { token: patientToken } = await patResp.json() as { token: string };

    res.json({ roomUrl: room.url, providerToken, patientToken });
  } catch (err) {
    next(err);
  }
});
