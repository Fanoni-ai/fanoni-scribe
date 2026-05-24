/* Email service — public API the rest of the app calls.
 *
 * One file per business-meaningful email. Each function takes a typed
 * payload, runs the suppression check, then delegates rendering + sending
 * to the active adapter (chosen by EMAIL_ADAPTER env).
 *
 * Adapters are interchangeable:
 *   • EMAIL_ADAPTER=log → LogDevAdapter (default; prints to stdout)
 *   • EMAIL_ADAPTER=ses → SesAdapter   (real outbound via AWS SES v2)
 *
 * Production refuses to boot with EMAIL_ADAPTER=log — see env.ts.
 *
 * Call-site contract: all callers use sendXxx(payload) and check
 * `result.ok`. They MUST NOT import an adapter directly. The
 * suppression check happens here, so if you bypass this layer you
 * could re-email a bounced/complained-about address.
 */
import { env } from '../../env.js';
import { log } from '../../log.js';
import { LogDevAdapter } from './log-dev.js';
import { SesAdapter } from './ses.js';
import { getSuppression } from './suppression.js';
import type { EmailAdapter, SendInput, SendResult } from './types.js';

let cached: EmailAdapter | null = null;

function adapter(): EmailAdapter {
  if (cached) return cached;
  if (env.EMAIL_ADAPTER === 'ses') {
    cached = new SesAdapter({
      region:          env.AWS_REGION,
      fromAddress:     env.EMAIL_FROM,
      configurationSet: env.AWS_SES_CONFIG_SET,
      accessKeyId:     env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    });
    log.info('email: using SesAdapter', { from: env.EMAIL_FROM, region: env.AWS_REGION });
  } else {
    cached = new LogDevAdapter();
    log.info('email: using LogDevAdapter (set EMAIL_ADAPTER=ses for real outbound)');
  }
  return cached;
}

/* Suppression-aware send wrapper used by every send*Email function.
 * Returns a successful-looking SendResult when the address is suppressed,
 * so the caller can't tell the user "your address is suppressed"
 * (enumeration + UX: the user re-requesting their reset link should
 *  not see an error caused by their own prior complaint).
 *
 * The skipped send is logged + auditable in email_suppressions.
 */
async function dispatch(input: SendInput): Promise<SendResult> {
  try {
    const sup = await getSuppression(input.to);
    if (sup) {
      log.info('email: skipping send — recipient is suppressed', {
        to: input.to.toLowerCase(),
        template: input.template,
        reason: sup.reason,
        bounceType: sup.bounceType,
        notedAt: sup.notedAt.toISOString(),
      });
      return {
        ok: true,
        messageId: `suppressed-${Date.now()}`,
      };
    }
  } catch (err) {
    // If the suppression-check query fails (DB blip), we LOG it and
    // fall through to send anyway. Better to send than to silently
    // drop a password-reset email because of a transient query error.
    log.warn('email: suppression check failed; sending anyway', {
      to: input.to,
      err: (err as Error).message,
    });
  }
  return adapter().send(input);
}

/* — Welcome / verify-email — sent right after POST /api/auth/signup — */

export interface WelcomeEmailInput {
  to:         string;
  recipientName: string;
  clinicName: string;
  verifyLink: string;       // https://scribe.fanoni.ai/api/auth/verify-email?token=...
}

export async function sendWelcomeEmail(input: WelcomeEmailInput): Promise<SendResult> {
  const subject = 'Verify your Fanoni Scribe account';
  const preview = `Click to verify ${input.to} and finish setting up ${input.clinicName}.`;
  const bodyText = [
    `Welcome to Fanoni Scribe, ${input.recipientName}.`,
    '',
    `You created ${input.clinicName} on Fanoni Scribe today. To complete`,
    'setup, verify this email address.',
    '',
    `Verify your email:`,
    input.verifyLink,
    '',
    'This link expires in 7 days. After that, you can request a new one',
    'from your account settings.',
    '',
    '—',
    `${input.clinicName}`,
    '',
    'Questions? Reply to this email — we\'re here.',
    'support@fanoni.ai',
  ].join('\n');

  return dispatch({
    to: input.to, subject, preview, text: bodyText,
    html: htmlWrap(subject, [
      `<p>Welcome to Fanoni Scribe, <strong>${esc(input.recipientName)}</strong>.</p>`,
      `<p>You created <strong>${esc(input.clinicName)}</strong> on Fanoni Scribe today. To complete setup, verify this email address.</p>`,
      ctaButton('Verify your email', input.verifyLink),
      `<p class="meta">This link expires in 7 days. After that, you can request a new one from your account settings.</p>`,
    ]),
    template: 'welcome',
  });
}

/* — Forgot password — sent when user requests a reset — */

export interface ForgotPasswordEmailInput {
  to:            string;
  recipientName: string;
  clinicName:    string;
  resetLink:     string;       // https://scribe.fanoni.ai/reset-password?token=...
  requestedAt:   Date;
  requestIp?:    string;
}

export async function sendForgotPasswordEmail(input: ForgotPasswordEmailInput): Promise<SendResult> {
  const subject = 'Reset your Fanoni Scribe password';
  const preview = `Click to set a new password. Expires in 30 minutes.`;
  const bodyText = [
    `Reset your password, ${input.recipientName}.`,
    '',
    'Someone requested a password reset for your Fanoni Scribe account at',
    `${input.clinicName}.`,
    '',
    'Set a new password:',
    input.resetLink,
    '',
    'This link expires in 30 MINUTES. If you did not request a reset,',
    'ignore this email — your password is unchanged.',
    '',
    '—',
    `Sent at ${input.requestedAt.toISOString()}${input.requestIp ? ` from IP ${input.requestIp}` : ''}`,
    '',
    `If you didn't request this, contact your admin immediately.`,
    'Reply to this email to reach support.',
  ].join('\n');
  return dispatch({
    to: input.to, subject, preview, text: bodyText,
    html: htmlWrap(subject, [
      `<p>Reset your password, <strong>${esc(input.recipientName)}</strong>.</p>`,
      `<p>Someone requested a password reset for your Fanoni Scribe account at <strong>${esc(input.clinicName)}</strong>.</p>`,
      ctaButton('Set a new password', input.resetLink),
      `<p class="meta">This link expires in <strong>30 minutes</strong>. If you did not request a reset, ignore this email — your password is unchanged.</p>`,
      `<p class="meta">Sent at ${esc(input.requestedAt.toISOString())}${input.requestIp ? ` from IP ${esc(input.requestIp)}` : ''}.</p>`,
    ]),
    template: 'forgot-password',
  });
}

/* — Team invite — sent when Owner/Admin invites a clinician — */

export interface InviteEmailInput {
  to:           string;
  recipientName: string;
  inviterName:  string;
  inviterEmail: string;
  clinicName:   string;
  role:         string;
  acceptLink:   string;        // https://scribe.fanoni.ai/accept-invite?token=...
}

export async function sendInviteEmail(input: InviteEmailInput): Promise<SendResult> {
  const subject = `${input.inviterName} invited you to ${input.clinicName}`;
  const preview = `Join ${input.clinicName} on Fanoni Scribe as a ${input.role}.`;
  const bodyText = [
    `You're invited to ${input.clinicName}.`,
    '',
    `${input.inviterName} (${input.inviterEmail}) invited you to join`,
    `${input.clinicName} on Fanoni Scribe as a ${input.role}.`,
    '',
    'Fanoni Scribe is the ambient AI scribe your team uses to draft',
    "visit notes. Your account will let you record visits, sign notes,",
    "and see your patients' charts.",
    '',
    'Accept invitation:',
    input.acceptLink,
    '',
    'This invitation expires in 7 days. If you weren\'t expecting this,',
    'you can ignore the email.',
    '',
    '—',
    `${input.clinicName}`,
    '',
    'Questions? Reply to this email.',
  ].join('\n');
  return dispatch({
    to: input.to, subject, preview, text: bodyText,
    html: htmlWrap(subject, [
      `<p>You're invited to <strong>${esc(input.clinicName)}</strong>.</p>`,
      `<p><strong>${esc(input.inviterName)}</strong> (${esc(input.inviterEmail)}) invited you to join <strong>${esc(input.clinicName)}</strong> on Fanoni Scribe as a <strong>${esc(input.role)}</strong>.</p>`,
      `<p>Fanoni Scribe is the ambient AI scribe your team uses to draft visit notes. Your account will let you record visits, sign notes, and see your patients' charts.</p>`,
      ctaButton('Accept invitation', input.acceptLink),
      `<p class="meta">This invitation expires in 7 days. If you weren't expecting this, you can ignore the email.</p>`,
    ]),
    template: 'invite',
  });
}

/* — Password changed — sent after every successful password change — */

export interface PasswordChangedEmailInput {
  to:           string;
  recipientName: string;
  clinicName:   string;
  changedAt:    Date;
  changedFromIp?: string;
  via:          'reset-link' | 'settings';
}

export async function sendPasswordChangedEmail(input: PasswordChangedEmailInput): Promise<SendResult> {
  const subject = 'Your Fanoni Scribe password was changed';
  const preview = `If this wasn't you, take action — your account may be compromised.`;
  const via = input.via === 'reset-link' ? 'via a password-reset link' : 'in account settings';
  const bodyText = [
    `Your password was changed.`,
    '',
    `The password for your Fanoni Scribe account at ${input.clinicName}`,
    `was updated ${via} on:`,
    '',
    `${input.changedAt.toISOString()}${input.changedFromIp ? ` from IP ${input.changedFromIp}` : ''}`,
    '',
    'If this WAS you, no action needed.',
    '',
    "If this WASN'T you, contact your admin immediately at",
    'hello@fanoni.ai. All your existing sessions have been signed out',
    'for your safety.',
    '',
    '—',
    'This email is sent for every password change. It cannot be disabled.',
  ].join('\n');
  return dispatch({
    to: input.to, subject, preview, text: bodyText,
    html: htmlWrap(subject, [
      `<p>Your password was changed.</p>`,
      `<p>The password for your Fanoni Scribe account at <strong>${esc(input.clinicName)}</strong> was updated ${esc(via)} on:</p>`,
      `<p class="meta"><strong>${esc(input.changedAt.toISOString())}</strong>${input.changedFromIp ? ` from IP ${esc(input.changedFromIp)}` : ''}</p>`,
      `<p>If this WAS you, no action needed.</p>`,
      `<p>If this WASN'T you, contact <a href="mailto:hello@fanoni.ai">hello@fanoni.ai</a> immediately. All your existing sessions have been signed out for your safety.</p>`,
      `<p class="meta">This email is sent for every password change. It cannot be disabled.</p>`,
    ]),
    template: 'password-changed',
  });
}

export { type SendResult } from './types.js';

/* ─── tiny HTML helpers — kept here so the templates above stay readable ─── */

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function ctaButton(label: string, href: string): string {
  // Inline-styled because Gmail strips <style> in some clients. Keep
  // it minimal — accessible focus styling isn't possible in email anyway.
  return `<p style="text-align:center;margin:24px 0;">
    <a href="${esc(href)}"
       style="display:inline-block;background:#1f5fff;color:#fff;
              padding:12px 28px;border-radius:8px;text-decoration:none;
              font-weight:600;font-family:-apple-system,Segoe UI,sans-serif;">${esc(label)}</a>
  </p>
  <p style="text-align:center;font-size:12px;color:#888;margin-top:-8px;">
    Or copy this link: ${esc(href)}
  </p>`;
}

/* Wraps body fragments in a minimal HTML scaffold with web-safe styling.
 * No external CSS — every property inlined or in a <style> block that
 * works in Apple Mail / Gmail / Outlook. Kept under 50 lines so most
 * email clients render it consistently. */
function htmlWrap(title: string, fragments: string[]): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(title)}</title>
</head>
<body style="margin:0;padding:0;background:#f6f7f9;
             font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;
             color:#0f1419;line-height:1.5;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"
         width="100%" style="background:#f6f7f9;">
    <tr><td align="center" style="padding:24px 12px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0"
             width="540" style="background:#fff;border-radius:12px;
                                box-shadow:0 1px 3px rgba(0,0,0,0.06);">
        <tr><td style="padding:32px 36px 20px;">
          <div style="font-weight:700;font-size:16px;color:#1f5fff;">Fanoni Scribe</div>
        </td></tr>
        <tr><td style="padding:0 36px 32px;">
          ${fragments.join('\n          ')}
        </td></tr>
        <tr><td style="padding:16px 36px 28px;border-top:1px solid #eef0f3;
                       font-size:12px;color:#888;">
          You're receiving this because you have a Fanoni Scribe account.
          Reply to this email to reach support.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}
