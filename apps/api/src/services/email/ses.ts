/* SesAdapter — real outbound email via AWS SES v2.
 *
 * Pairs with LogDevAdapter (dev) and is selected by EMAIL_ADAPTER=ses.
 * Wire-up + selection happens in index.ts.
 *
 * Decisions:
 *   • SDK v3 + SES v2 (sesv2). v2 is the modern API surface for SES,
 *     gives us account-level suppression list integration, configuration
 *     sets, and a cleaner SendEmail shape.
 *   • Configuration set (env: AWS_SES_CONFIG_SET) is optional but
 *     recommended — it's how SES publishes bounce/complaint events to
 *     our SNS topic. Without it set, SES still sends but we get no
 *     bounce notifications.
 *   • We pass `text` always + `html` optionally (multipart/alternative).
 *     Email clients pick whichever they support.
 *   • Errors are CAUGHT, logged, and surfaced as { ok: false, error }.
 *     We never throw out of send() — callers (auth routes) should
 *     never see a delivery failure as an API 500. Email is async
 *     in spirit even though SES SendEmail is sync; treat downstream
 *     delivery as best-effort.
 *
 * Suppression: we DO NOT check suppression here. That check happens
 * in services/email/index.ts before calling adapter().send(). If
 * the address is locally suppressed we never even construct an
 * adapter call. SES itself ALSO has account-level suppression and
 * will refuse the send with `AccountSuppressionListEnforcement` —
 * we surface that as a normal error (not a crash).
 */
import {
  SESv2Client,
  SendEmailCommand,
  SendEmailCommandInput,
  AccountSuspendedException,
  MailFromDomainNotVerifiedException,
  MessageRejected,
  SendingPausedException,
} from '@aws-sdk/client-sesv2';
import { log } from '../../log.js';
import type { EmailAdapter, SendInput, SendResult } from './types.js';

export interface SesAdapterConfig {
  region:           string;       // 'us-east-2'
  fromAddress:      string;       // 'Fanoni Scribe <noreply@fanoni.ai>'
  configurationSet?: string;      // optional but recommended; enables bounce/complaint SNS pipe
  accessKeyId?:     string;       // omit to use AWS default credential chain (Cloud Run mounts via env or metadata)
  secretAccessKey?: string;
}

export class SesAdapter implements EmailAdapter {
  private client: SESv2Client;
  private cfg: SesAdapterConfig;

  constructor(cfg: SesAdapterConfig) {
    this.cfg = cfg;
    this.client = new SESv2Client({
      region: cfg.region,
      ...(cfg.accessKeyId && cfg.secretAccessKey
        ? {
            credentials: {
              accessKeyId:     cfg.accessKeyId,
              secretAccessKey: cfg.secretAccessKey,
            },
          }
        : {}),
    });
    log.info('email: SesAdapter configured', {
      region: cfg.region,
      fromAddress: cfg.fromAddress,
      configSet: cfg.configurationSet ?? '(none)',
      credSource: cfg.accessKeyId ? 'explicit' : 'default-chain',
    });
  }

  async send(input: SendInput): Promise<SendResult> {
    const cmdInput: SendEmailCommandInput = {
      FromEmailAddress: this.cfg.fromAddress,
      Destination: { ToAddresses: [input.to] },
      Content: {
        Simple: {
          Subject: { Data: input.subject, Charset: 'UTF-8' },
          Body: {
            Text: { Data: input.text, Charset: 'UTF-8' },
            ...(input.html
              ? { Html: { Data: input.html, Charset: 'UTF-8' } }
              : {}),
          },
          Headers: [
            // Inbox-preview text shown by some clients (Gmail in particular).
            // SES supports custom headers via Simple content's Headers field.
            { Name: 'X-Preview-Text', Value: input.preview.slice(0, 90) },
            // Tag the template so we can filter SES Configuration Set events
            // in CloudWatch / our own analytics by what we sent.
            { Name: 'X-Fanoni-Template', Value: input.template },
            ...(input.tenantId
              ? [{ Name: 'X-Fanoni-Tenant', Value: input.tenantId }]
              : []),
          ],
        },
      },
      ...(this.cfg.configurationSet
        ? { ConfigurationSetName: this.cfg.configurationSet }
        : {}),
      // EmailTags surface in SES event publishing; useful in CloudWatch dashboards.
      EmailTags: [
        { Name: 'template', Value: input.template },
        ...(input.tenantId ? [{ Name: 'tenant', Value: input.tenantId }] : []),
      ],
    };

    try {
      const cmd = new SendEmailCommand(cmdInput);
      const result = await this.client.send(cmd);
      log.info('email: sent via SES', {
        to: input.to, template: input.template, messageId: result.MessageId,
      });
      return { ok: true, messageId: result.MessageId };
    } catch (err) {
      // Distinguish hard failures (account suspended, sending paused,
      // identity not verified) from transient ones. We don't retry in
      // the adapter — caller should treat email as best-effort.
      const errName =
        err instanceof AccountSuspendedException ? 'account-suspended'
        : err instanceof SendingPausedException ? 'sending-paused'
        : err instanceof MailFromDomainNotVerifiedException ? 'mail-from-not-verified'
        : err instanceof MessageRejected ? 'message-rejected'
        : (err as Error).name ?? 'unknown';
      const errMessage = (err as Error).message ?? 'SES send failed';

      log.warn('email: SES send failed', {
        to: input.to, template: input.template, errName, errMessage,
      });
      return { ok: false, error: `${errName}: ${errMessage}` };
    }
  }
}
