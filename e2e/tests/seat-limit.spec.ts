import { expect, test, type APIRequestContext } from '@playwright/test';

/* Seat-limit concurrency regression (#142).
 *
 * Seat enforcement on POST /api/team/invite used to COUNT seats in one
 * transaction and INSERT the invite in a LATER one — a check-then-insert
 * race. Two concurrent invites at cap-1 both passed the `used < cap` check
 * and both inserted, overfilling the plan. The fix takes a per-tenant,
 * transaction-scoped advisory lock and counts AND inserts in ONE transaction
 * so concurrent inviters serialize.
 *
 * This spec provisions a FRESH, isolated tenant (its own pilot seat cap),
 * fills it to exactly one seat below the cap, then fires a burst of
 * concurrent invites into the single remaining seat. The invariant: exactly
 * one wins, the rest get 402, and the tenant never exceeds its cap. It runs
 * API-only (no browser), so it executes once on desktop-chrome.
 *
 * Purely-API, so it uses the bare `request` fixture (bearer-token auth, not
 * the page's cookie jar — see gotcha #6) and owns 100% of its own data on a
 * tenant no other spec touches (gotcha #10).
 */

// Mirror routes/team.ts — the pilot seat cap for a tenant with no purchased
// (tenant_billing.seats) subscription.
const PILOT_SEAT_LIMIT = 25;

function uniq(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Self-serve signup → returns the new Owner's access token. The tenant is
 *  brand-new: 1 active Owner, no tenant_billing row, so cap = pilot limit. */
async function signupIsolatedTenant(request: APIRequestContext): Promise<string> {
  const u = uniq();
  const res = await request.post('/api/auth/signup', {
    data: {
      clinicName:  `Seat Test ${u}`,
      name:        'Seat Owner',
      email:       `seat-owner-${u}@example.com`,
      password:    'super-secret-12chars',
      acceptedBaa: true,
    },
  });
  if (!res.ok()) throw new Error(`signup failed (${res.status()}): ${await res.text()}`);
  return ((await res.json()) as { accessToken: string }).accessToken;
}

function sendInvite(request: APIRequestContext, token: string, tag: string | number) {
  return request.post('/api/team/invite', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      email: `seat-invitee-${tag}-${uniq()}@example.com`,
      name:  `Invitee ${tag}`,
      role:  'Provider',
    },
  });
}

test.describe('Seat limit — concurrent invite race (#142)', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome',
      'API-only contract; run once on desktop-chrome.');
  });

  test('concurrent invites at cap-1 consume only the one remaining seat', async ({ request }) => {
    const token = await signupIsolatedTenant(request);

    // Fill to exactly cap-1 USED: Owner (1 active user) + N pending invites,
    // leaving precisely ONE open seat. used = 1 + N, want used = cap - 1.
    const toFill = PILOT_SEAT_LIMIT - 1 /* owner */ - 1 /* leave one seat open */;
    const filled = await Promise.all(
      Array.from({ length: toFill }, (_, i) => sendInvite(request, token, i)),
    );
    for (const r of filled) {
      expect(r.status(), 'pre-fill invites (well under cap) should all succeed').toBe(201);
    }

    // One seat remains. Fire a burst of concurrent invites at the boundary.
    // Pre-fix, several of these raced past the stale count and inserted,
    // pushing the tenant over cap. Post-fix, exactly one may win.
    const BURST = 5;
    const raced = await Promise.all(
      Array.from({ length: BURST }, (_, i) => sendInvite(request, token, `race-${i}`)),
    );
    const created  = raced.filter((r) => r.status() === 201);
    const rejected = raced.filter((r) => r.status() === 402);

    expect(created.length,  'exactly one concurrent invite may take the last seat').toBe(1);
    expect(rejected.length, 'every other concurrent invite must get 402 seat-limit').toBe(BURST - 1);

    // Ground truth: Owner (1) + pending invites must equal the cap EXACTLY —
    // never above it. This is the assertion the old check-then-insert failed.
    const list = await request.get('/api/team/invites', {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(list.ok()).toBeTruthy();
    const { invites } = (await list.json()) as { invites: unknown[] };
    expect(invites.length + 1, 'tenant must sit exactly at the seat cap, not over').toBe(PILOT_SEAT_LIMIT);
  });
});
