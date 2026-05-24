/* Shared types between the email service public API and adapters.
 *
 * Keep this file dependency-free — adapters import from here, the
 * public service imports from adapters + here. No circular imports. */

export type EmailTemplate = 'welcome' | 'forgot-password' | 'invite' | 'password-changed' | 'account-deactivated';

export interface SendInput {
  to:       string;
  subject:  string;
  preview:  string;          // inbox-preview text (90 char max — clipped by adapters)
  text:     string;          // required — plain-text variant, sent in multipart/alternative
  html?:    string;          // optional — adapters that send HTML use this. LogDevAdapter ignores.
  template: EmailTemplate;
  /** Tenant association — adapters that log to `email_sends` use this so
   *  we can answer "did this clinic's invite email actually deliver?" */
  tenantId?: string;
}

export interface SendResult {
  ok: boolean;
  /** Adapter-specific message id (SES MessageId, Postmark id, etc).
   *  LogDevAdapter returns a synthetic id. */
  messageId?: string;
  error?: string;
  /** Set ONLY by LogDevAdapter in non-production envs. Includes the
   *  rendered verify/reset/invite link so the API route can return it
   *  in the response body for dev/CI use. Production adapters omit this
   *  + the route strips it before responding. */
  devLink?: string;
}

export interface EmailAdapter {
  send(input: SendInput): Promise<SendResult>;
}
