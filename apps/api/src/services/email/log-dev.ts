/* LogDevAdapter — prints emails to stdout, used in dev + CI.
 *
 * Never enabled in production (EMAIL_ENABLED=true switches to AwsSes
 * in PR 3). The point: developers can see + click verify/reset links
 * without setting up SMTP; CI smoke tests can extract the link from
 * the API response body via `devLink`.
 *
 * Format is deliberately easy to grep + parse from a Docker log tail. */
import { log } from '../../log.js';
import type { EmailAdapter, SendInput, SendResult } from './types.js';

/** Pulls any https://...?token=... links out of plain-text body so we
 *  can echo them as `devLink` in the response. Picks the first match. */
function extractLink(text: string): string | undefined {
  const m = text.match(/https?:\/\/\S+\?token=[\w%.~-]+/);
  return m ? m[0] : undefined;
}

export class LogDevAdapter implements EmailAdapter {
  async send(input: SendInput): Promise<SendResult> {
    const devLink = extractLink(input.text);
    const messageId = `dev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    // Block of stdout that's grep-friendly + visually scannable in
    // `docker compose logs -f api`. Keep the format stable — the
    // Playwright spec parses these lines.
    const lines = [
      '',
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      `📧 [dev email] template=${input.template}  id=${messageId}`,
      `   To: ${input.to}`,
      `   Subject: ${input.subject}`,
      `   Preview: ${input.preview}`,
      ...(devLink ? [`   Link: ${devLink}`] : []),
      '',
      ...input.text.split('\n').map((l) => `   ${l}`),
      '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━',
      '',
    ];
    // Use console.log directly — log.info would JSON-wrap and ruin
    // the human-readable format we want here.
    console.log(lines.join('\n'));

    log.info('email: sent via LogDevAdapter', {
      to: input.to, template: input.template, messageId,
    });

    return { ok: true, messageId, devLink };
  }
}
