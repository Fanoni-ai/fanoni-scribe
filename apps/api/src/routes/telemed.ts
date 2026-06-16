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
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { withTenant } from '../db.js';
import { env, telemedJoinSecret } from '../env.js';

export const telemedRouter = Router();

const DAILY_BASE = 'https://api.daily.co/v1';
const ROOM_TTL_S = 3600; // 1 h

const CreateRoomBody = z.object({
  encounterId: z.string().min(1),
});

const PatientTokenBody = z.object({
  encounterId: z.string().min(1),
  joinToken: z.string().min(20),
  participantName: z.string().trim().min(1).max(80).optional(),
});

interface TelemedJoinClaims extends jwt.JwtPayload {
  typ: 'telemed-patient';
  encounterId: string;
  roomUrl: string;
  roomName: string;
}

function dailyHeaders(): Record<string, string> {
  if (!env.DAILY_API_KEY) {
    throw new HttpError(503, 'not-configured', 'Daily.co API key not set — telemedicine is not available');
  }
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${env.DAILY_API_KEY}`,
  };
}

async function mintMeetingToken(roomName: string, isOwner: boolean, exp: number, userName?: string): Promise<string> {
  const resp = await fetch(`${DAILY_BASE}/meeting-tokens`, {
    method: 'POST',
    headers: dailyHeaders(),
    body: JSON.stringify({ properties: { room_name: roomName, is_owner: isOwner, exp, user_name: userName } }),
  });
  if (!resp.ok) {
    const err = await resp.text();
    throw new HttpError(502, 'daily-error', `Daily.co token creation failed: ${err}`);
  }
  const { token } = await resp.json() as { token: string };
  return token;
}

telemedRouter.post('/patient-token', async (req, res, next) => {
  try {
    const { encounterId, joinToken, participantName } = PatientTokenBody.parse(req.body);
    let claims: TelemedJoinClaims;
    try {
      claims = jwt.verify(joinToken, telemedJoinSecret) as TelemedJoinClaims;
    } catch {
      throw new HttpError(403, 'invalid-link', 'Telehealth link is invalid or expired');
    }
    if (
      claims.typ !== 'telemed-patient' ||
      claims.encounterId !== encounterId ||
      !claims.roomUrl ||
      !claims.roomName
    ) {
      throw new HttpError(403, 'invalid-link', 'Telehealth link is invalid or expired');
    }

    const exp = Math.floor(Date.now() / 1000) + ROOM_TTL_S;
    const patientToken = await mintMeetingToken(claims.roomName, false, exp, participantName ?? 'Patient');
    res.json({ ok: true, roomUrl: claims.roomUrl, patientToken });
  } catch (err) {
    next(err);
  }
});

telemedRouter.use(requireAuth);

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
    const headers = dailyHeaders();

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
    const providerToken = await mintMeetingToken(room.name, true, exp);

    // 3. Patient token (non-owner)
    const patientToken = await mintMeetingToken(room.name, false, exp);
    const patientJoinToken = jwt.sign(
      { typ: 'telemed-patient', encounterId, roomUrl: room.url, roomName: room.name },
      telemedJoinSecret,
      { expiresIn: ROOM_TTL_S },
    );

    res.json({ roomUrl: room.url, providerToken, patientToken, patientJoinToken });
  } catch (err) {
    next(err);
  }
});
