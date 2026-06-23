/* Write an audit event. Never throws — audit failure must not block the
 * primary action, but we log loudly so we notice in monitoring.
 */
import type { Request } from 'express';
import { withTenant } from './db.js';
import { log } from './log.js';

export type AuditAction =
  | 'visit.created'
  | 'visit.recorded'
  | 'visit.transcribed'
  | 'visit.signed'
  | 'visit.edited'
  | 'visit.viewed'
  | 'visit.cancelled'
  | 'audio.uploaded'
  | 'audio.played'
  | 'patient.created'
  | 'patient.viewed'
  | 'patient.updated'
  | 'team.invited'
  | 'team.role-changed'
  | 'login.success'
  | 'login.failure'
  | 'logout.success'
  | 'token.refreshed'
  | 'export.audit-log'
  | 'visit.consent-signed'
  | 'visit.participant-added'
  | 'visit.participant-removed'
  | 'consent.signed-out-of-visit'
  | 'consent.reused-active'
  | 'consent.revoked'
  | 'tenant.updated'
  | 'auth.signup'
  | 'auth.email-verified'
  | 'auth.password-reset-requested'
  | 'auth.password-reset-completed'
  | 'auth.password-changed'
  | 'team.invite-sent'
  | 'team.invite-accepted'
  | 'team.invite-cancelled'
  | 'team.invite-resent'
  | 'visit.amended'
  | 'user.profile.updated'
  | 'form.created'
  | 'form.updated'
  | 'form.deleted'
  | 'form.response.created'
  | 'form.share_link.created'
  | 'form.share_link.revoked'
  | 'billing.checkout.started'
  | 'billing.portal.opened'
  | 'billing.subscription.updated'
  | 'team.member-deactivated';

export interface AuditInput {
  tenantId: string;
  actorId?: string | null;
  actorName?: string | null;
  action: AuditAction;
  targetKind?: string;
  targetId?: string;
  targetLabel?: string;
  outcome: 'success' | 'failure';
  req?: Request;
  meta?: Record<string, unknown>;
}

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    const ip = input.req
      ? (input.req.headers['x-forwarded-for']?.toString().split(',')[0].trim() ?? input.req.ip)
      : null;
    const ua = input.req?.headers['user-agent']?.toString() ?? null;

    // audit_events is RLS-scoped; we must write inside withTenant so the
    // WITH CHECK matches the row's tenant_id.
    await withTenant(input.tenantId, async (client) => {
      await client.query(
        `INSERT INTO audit_events
           (tenant_id, actor_id, actor_name, action, target_kind, target_id, target_label, ip, user_agent, outcome, meta)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          input.tenantId,
          input.actorId ?? null,
          input.actorName ?? null,
          input.action,
          input.targetKind ?? null,
          input.targetId ?? null,
          input.targetLabel ?? null,
          ip,
          ua,
          input.outcome,
          input.meta ? JSON.stringify(input.meta) : null,
        ],
      );
    });
  } catch (err) {
    log.error('audit write failed — investigate', {
      err: (err as Error).message,
      action: input.action,
      target: input.targetId,
    });
  }
}
