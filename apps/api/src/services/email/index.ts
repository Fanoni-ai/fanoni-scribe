/* Email service — public API the rest of the app calls.
 *
 * One file per business-meaningful email. Each function takes a typed
 * payload + delegates rendering + sending to the active adapter (chosen
 * by env). Adapters are interchangeable: swap LogDev → AwsSes (PR 3)
 * without touching call sites.
 *
 * Dev / CI behavior (current — no SMTP wired yet):
 *   • EMAIL_ENABLED unset / 'false' → uses LogDevAdapter
 *     - Prints rendered email + verification/reset link to stdout
 *     - Returns the link in send result so the API response can include it
 *       (only in non-production envs; production endpoints strip it)
 *
 * Production (PR 3):
 *   • EMAIL_ENABLED=true → uses AwsSesAdapter
 *     - Real SES send, BAA-eligible
 *     - Hides the link from API responses; user must check inbox
 *
 * All call sites use sendXxx(payload) and check `result.ok` — never
 * import the adapter directly.
 */
import { env } from '../../env.js';
import { log } from '../../log.js';
import { LogDevAdapter } from './log-dev.js';
import type { EmailAdapter, SendResult } from './types.js';

let cached: EmailAdapter | null = null;

function adapter(): EmailAdapter {
  if (cached) return cached;
  // PR 3 will add: if (env.EMAIL_ENABLED) cached = new AwsSesAdapter(...);
  cached = new LogDevAdapter();
  log.info('email: using LogDevAdapter (set EMAIL_ENABLED=true + AWS SES creds in PR 3 to send for real)');
  return cached;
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

  return adapter().send({
    to: input.to,
    subject,
    preview,
    text: bodyText,
    // HTML rendering will plug in here in PR 3 — adapter receives both
    // text + html; LogDevAdapter just prints text. AwsSesAdapter will
    // require html when EMAIL_ENABLED=true.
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
  return adapter().send({
    to: input.to, subject, preview, text: bodyText, template: 'forgot-password',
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
  return adapter().send({
    to: input.to, subject, preview, text: bodyText, template: 'invite',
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
  return adapter().send({
    to: input.to, subject, preview, text: bodyText, template: 'password-changed',
  });
}

export { type SendResult } from './types.js';
