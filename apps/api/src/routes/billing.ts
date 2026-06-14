/* /api/billing — Stripe subscription management.
 *
 * Mirrors the Stripe subscription into tenant_billing (migration 022) so the
 * V2 Billing screen renders real plan/seat/period state. Designed to degrade
 * gracefully: when STRIPE_SECRET_KEY is unset the route still answers GET
 * /api/billing with `configured: false` and the UI shows pilot mode — no dead
 * buttons, no crashes.
 *
 * Routes:
 *   GET  /api/billing            subscription status for the caller's tenant
 *   POST /api/billing/checkout   create a Checkout Session (Owner) → { url }
 *   POST /api/billing/portal     create a Billing Portal session (Owner) → { url }
 *   POST /api/billing/webhook    Stripe → us (mounted raw in server.ts)
 *
 * The webhook handler is exported separately (stripeWebhookHandler) because it
 * must be mounted with express.raw BEFORE express.json() to verify signatures.
 */
import { Router, type Request, type Response } from 'express';
import Stripe from 'stripe';
import { withTenant, withRlsOff } from '../db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../middleware/error.js';
import { env } from '../env.js';
import { writeAudit } from '../audit.js';
import { log } from '../log.js';

/* Lazily construct the Stripe client so an unconfigured deploy never throws at
 * import time. Returns null when billing is not configured. */
let _stripe: Stripe | null = null;
function stripe(): Stripe | null {
  if (!env.STRIPE_SECRET_KEY) return null;
  if (!_stripe) _stripe = new Stripe(env.STRIPE_SECRET_KEY, { apiVersion: '2025-02-24.acacia' });
  return _stripe;
}

export function billingConfigured(): boolean {
  return Boolean(env.STRIPE_SECRET_KEY);
}

function returnUrl(): string {
  if (env.STRIPE_RETURN_URL) return env.STRIPE_RETURN_URL;
  const origin = env.FRONTEND_ORIGIN[0] ?? 'http://localhost:8088';
  return `${origin}/billing`;
}

interface BillingRow {
  tenant_id: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  status: string;
  plan: string | null;
  seats: number;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
}

function row2json(r: BillingRow | null) {
  return {
    status: r?.status ?? 'none',
    plan: r?.plan ?? null,
    seats: r?.seats ?? 0,
    currentPeriodEnd: r?.current_period_end ?? null,
    cancelAtPeriodEnd: r?.cancel_at_period_end ?? false,
    hasSubscription: Boolean(r?.stripe_subscription_id),
  };
}

/* Read (creating if absent) the tenant_billing row under RLS. */
async function readBilling(tenantId: string): Promise<BillingRow | null> {
  return withTenant(tenantId, async (client) => {
    const r = await client.query<BillingRow>(
      `SELECT tenant_id, stripe_customer_id, stripe_subscription_id, status, plan,
              seats, current_period_end, cancel_at_period_end
         FROM tenant_billing WHERE tenant_id = $1`,
      [tenantId],
    );
    return r.rows[0] ?? null;
  });
}

export const billingRouter = Router();
billingRouter.use(requireAuth);

/* GET /api/billing — subscription status. Always 200 (pilot mode when
 * unconfigured), so the screen can always render something honest. */
billingRouter.get('/', async (req, res, next) => {
  try {
    const row = await readBilling(req.user!.tid);
    res.json({ configured: billingConfigured(), ...row2json(row) });
  } catch (err) { next(err); }
});

/* POST /api/billing/checkout — Owner creates a subscription checkout. */
billingRouter.post('/checkout', requireRole('Owner'), async (req, res, next) => {
  try {
    const s = stripe();
    if (!s || !env.STRIPE_PRICE_ID) {
      throw new HttpError(503, 'not-configured', 'Billing is not configured. Contact your account manager.');
    }
    const seats = Math.max(1, Math.min(Number(req.body?.seats) || 1, 500));

    // Reuse the tenant's Stripe customer if we already have one.
    const existing = await readBilling(req.user!.tid);
    let customerId = existing?.stripe_customer_id ?? undefined;
    if (!customerId) {
      const customer = await s.customers.create({
        name: req.user!.name,
        metadata: { tenantId: req.user!.tid },
      });
      customerId = customer.id;
      await withRlsOff(async (client) => {
        await client.query(
          `INSERT INTO tenant_billing (tenant_id, stripe_customer_id)
           VALUES ($1, $2)
           ON CONFLICT (tenant_id) DO UPDATE SET stripe_customer_id = EXCLUDED.stripe_customer_id, updated_at = NOW()`,
          [req.user!.tid, customerId],
        );
      });
    }

    const session = await s.checkout.sessions.create({
      mode: 'subscription',
      customer: customerId,
      line_items: [{ price: env.STRIPE_PRICE_ID, quantity: seats }],
      success_url: `${returnUrl()}?checkout=success`,
      cancel_url: `${returnUrl()}?checkout=cancelled`,
      subscription_data: { metadata: { tenantId: req.user!.tid } },
      client_reference_id: req.user!.tid,
    });

    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'billing.checkout.started', targetLabel: `${seats} seats`, outcome: 'success',
    }).catch(() => {});

    res.json({ url: session.url });
  } catch (err) { next(err); }
});

/* POST /api/billing/portal — Owner opens the Stripe customer portal. */
billingRouter.post('/portal', requireRole('Owner'), async (req, res, next) => {
  try {
    const s = stripe();
    if (!s) throw new HttpError(503, 'not-configured', 'Billing is not configured.');
    const row = await readBilling(req.user!.tid);
    if (!row?.stripe_customer_id) {
      throw new HttpError(409, 'no-customer', 'No billing account yet. Start a subscription first.');
    }
    const session = await s.billingPortal.sessions.create({
      customer: row.stripe_customer_id,
      return_url: returnUrl(),
    });
    await writeAudit({
      tenantId: req.user!.tid, actorId: req.user!.sub, actorName: req.user!.name,
      action: 'billing.portal.opened', outcome: 'success',
    }).catch(() => {});
    res.json({ url: session.url });
  } catch (err) { next(err); }
});

/* ─── Webhook ─────────────────────────────────────────────────────────────
 * Mounted in server.ts with express.raw({ type: 'application/json' }) BEFORE
 * express.json() so req.body is the exact bytes Stripe signed.
 *
 * We mirror subscription state into tenant_billing keyed by the Stripe
 * customer id. Writes run with RLS OFF (withRlsOff) because the webhook has no
 * authenticated tenant context — the customer id IS the tenant link. */
async function upsertFromSubscription(sub: Stripe.Subscription, customerId: string): Promise<void> {
  const item = sub.items.data[0];
  const seats = item?.quantity ?? 0;
  const plan = item?.price?.nickname ?? item?.price?.id ?? null;
  const periodEndUnix = sub.current_period_end ?? null;
  const periodEnd = periodEndUnix ? new Date(periodEndUnix * 1000).toISOString() : null;

  await withRlsOff(async (client) => {
    const r = await client.query(
      `UPDATE tenant_billing
          SET stripe_subscription_id = $2,
              status = $3,
              plan = $4,
              seats = $5,
              current_period_end = $6,
              cancel_at_period_end = $7,
              updated_at = NOW()
        WHERE stripe_customer_id = $1
        RETURNING tenant_id`,
      [customerId, sub.id, sub.status, plan, seats, periodEnd, sub.cancel_at_period_end],
    );
    if (r.rowCount === 0) {
      // Customer row not found by id — fall back to subscription metadata.
      const tenantId = (sub.metadata?.tenantId as string | undefined) ?? null;
      if (tenantId) {
        await client.query(
          `INSERT INTO tenant_billing
             (tenant_id, stripe_customer_id, stripe_subscription_id, status, plan, seats, current_period_end, cancel_at_period_end)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (tenant_id) DO UPDATE SET
             stripe_customer_id = EXCLUDED.stripe_customer_id,
             stripe_subscription_id = EXCLUDED.stripe_subscription_id,
             status = EXCLUDED.status, plan = EXCLUDED.plan, seats = EXCLUDED.seats,
             current_period_end = EXCLUDED.current_period_end,
             cancel_at_period_end = EXCLUDED.cancel_at_period_end, updated_at = NOW()`,
          [tenantId, customerId, sub.id, sub.status, plan, seats, periodEnd, sub.cancel_at_period_end],
        );
      }
    }
  });
}

export async function stripeWebhookHandler(req: Request, res: Response): Promise<void> {
  const s = stripe();
  if (!s || !env.STRIPE_WEBHOOK_SECRET) {
    res.status(503).json({ error: 'not-configured' });
    return;
  }
  const sig = req.headers['stripe-signature'];
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(req.body as Buffer, sig as string, env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    log.warn('billing/webhook: signature verification failed', { err: (err as Error).message });
    res.status(400).json({ error: 'invalid-signature' });
    return;
  }

  try {
    switch (event.type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
        await upsertFromSubscription(sub, customerId);
        break;
      }
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.subscription && session.customer) {
          const customerId = typeof session.customer === 'string' ? session.customer : session.customer.id;
          const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription.id;
          const sub = await s.subscriptions.retrieve(subId);
          await upsertFromSubscription(sub, customerId);
        }
        break;
      }
      default:
        // Ignore unrelated events.
        break;
    }
    res.json({ received: true });
  } catch (err) {
    log.error('billing/webhook: handler error', { type: event.type, err: (err as Error).message });
    // 200 anyway so Stripe doesn't hammer retries for a transient DB blip we'll
    // reconcile on the next event; the error is logged for investigation.
    res.json({ received: true, deferred: true });
  }
}
