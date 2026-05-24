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

// Future PR exports: sendForgotPasswordEmail, sendInviteEmail,
// sendPasswordChangedEmail, sendAccountDeactivatedEmail. Same shape.

export { type SendResult } from './types.js';
