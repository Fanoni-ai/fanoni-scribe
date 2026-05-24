/* Webhooks router — receives async signals from external services.
 *
 * Currently:
 *   • POST /api/webhooks/ses — SNS notifications for SES bounces + complaints
 *
 * Future:
 *   • POST /api/webhooks/stripe — billing events (if/when we add Stripe)
 *
 * Webhook handlers are PUBLIC (no auth header) but require provider-specific
 * signature validation. They DO NOT use the RLS/tenant guard middleware —
 * a webhook from an external service has no tenant context. Anything they
 * insert lives in non-tenant tables (email_suppressions).
 *
 * Idempotency: every handler must tolerate redelivery. SNS/Stripe etc all
 * retry on 5xx, and the network can dup-deliver. We rely on unique
 * indexes (feedback_id, event_id) + ON CONFLICT DO NOTHING.
 */
import { Router } from 'express';
import type { Request, Response } from 'express';
import MessageValidator from 'sns-validator';
import { env } from '../env.js';
import { log } from '../log.js';
import { recordSuppression } from '../services/email/suppression.js';

export const webhooksRouter = Router();

// SNS POSTs application/json but sets Content-Type: text/plain (yes, really).
// We accept both so express.json() doesn't pre-parse, then JSON.parse manually.
// Actually it's simpler to just rely on the express.json() in server.ts that
// parses any body with type=application/json AND we add a raw-text fallback
// here for SNS's quirky Content-Type.

// SNS message envelope. Real shape per AWS docs.
interface SnsEnvelope {
  Type:             'SubscriptionConfirmation' | 'Notification' | 'UnsubscribeConfirmation';
  MessageId:        string;
  Token?:           string;
  TopicArn:         string;
  Subject?:         string;
  Message:          string;       // stringified JSON when Type=Notification
  Timestamp:        string;
  SubscribeURL?:    string;       // only on SubscriptionConfirmation
  Signature:        string;
  SignatureVersion: string;
  SigningCertURL:   string;
  UnsubscribeURL?:  string;
}

// Shape of the SES notification inside SnsEnvelope.Message (after JSON.parse).
interface SesNotification {
  notificationType: 'Bounce' | 'Complaint' | 'Delivery';
  mail: {
    messageId: string;
    timestamp: string;
    destination: string[];
    source: string;
  };
  bounce?: {
    bounceType:    'Permanent' | 'Transient' | 'Undetermined';
    bounceSubType: string;
    feedbackId:    string;
    timestamp:     string;
    bouncedRecipients: { emailAddress: string; status?: string; diagnosticCode?: string }[];
  };
  complaint?: {
    feedbackId: string;
    timestamp:  string;
    complainedRecipients: { emailAddress: string }[];
    complaintFeedbackType?: string;
  };
}

const validator = new MessageValidator();

function validateSnsMessage(payload: SnsEnvelope): Promise<void> {
  return new Promise((resolve, reject) => {
    // sns-validator checks the signing cert URL is from AWS + verifies the
    // RSA signature over the canonical string of fields. Returns the
    // payload back on success; we just want the ok/err signal.
    validator.validate(payload as unknown as Parameters<typeof validator.validate>[0],
      (err) => {
        if (err) reject(err);
        else resolve();
      },
    );
  });
}

/** SES → SNS → here. Handles three SNS message types:
 *    1. SubscriptionConfirmation: confirm by GETing the SubscribeURL
 *    2. Notification: parse SES bounce/complaint, write to email_suppressions
 *    3. UnsubscribeConfirmation: log + 200 (we never auto-unsubscribe)
 */
webhooksRouter.post('/ses', async (req: Request, res: Response) => {
  // Body could already be parsed by express.json() if Content-Type was right,
  // or be a Buffer if our middleware passed it through. Handle both.
  let envelope: SnsEnvelope;
  try {
    envelope =
      typeof req.body === 'string' ? JSON.parse(req.body)
      : Buffer.isBuffer(req.body) ? JSON.parse(req.body.toString('utf8'))
      : req.body as SnsEnvelope;
  } catch {
    log.warn('webhooks/ses: invalid JSON', { ct: req.header('content-type') });
    return res.status(400).json({ error: 'invalid-json' });
  }

  if (!envelope || typeof envelope.Type !== 'string') {
    return res.status(400).json({ error: 'invalid-envelope' });
  }

  // Defense-in-depth: only accept messages from our configured topic ARN.
  // This is BEFORE the signature check so we fail fast on obvious spoofing.
  if (env.AWS_SNS_TOPIC_ARN && envelope.TopicArn !== env.AWS_SNS_TOPIC_ARN) {
    log.warn('webhooks/ses: topic ARN mismatch', {
      expected: env.AWS_SNS_TOPIC_ARN, got: envelope.TopicArn,
    });
    return res.status(403).json({ error: 'topic-mismatch' });
  }

  // Cryptographic signature validation against the cert AWS publishes.
  try {
    await validateSnsMessage(envelope);
  } catch (err) {
    log.warn('webhooks/ses: signature validation failed', {
      err: (err as Error).message, messageId: envelope.MessageId,
    });
    return res.status(403).json({ error: 'invalid-signature' });
  }

  // Type-specific handling.
  if (envelope.Type === 'SubscriptionConfirmation') {
    // AWS recommends confirming by HTTP GET on SubscribeURL — that proves
    // we control this endpoint. We do this server-side rather than
    // asking the operator to click the URL.
    if (!envelope.SubscribeURL) {
      return res.status(400).json({ error: 'missing-subscribe-url' });
    }
    try {
      const confirm = await fetch(envelope.SubscribeURL, { method: 'GET' });
      log.info('webhooks/ses: SNS subscription confirmed', {
        topic: envelope.TopicArn, status: confirm.status,
      });
    } catch (err) {
      log.error('webhooks/ses: SNS subscription confirm failed', {
        err: (err as Error).message,
      });
      return res.status(500).json({ error: 'confirm-failed' });
    }
    return res.status(200).json({ ok: true, confirmed: true });
  }

  if (envelope.Type === 'UnsubscribeConfirmation') {
    log.warn('webhooks/ses: received unsubscribe-confirmation (someone removed our subscription)', {
      topic: envelope.TopicArn,
    });
    return res.status(200).json({ ok: true });
  }

  // Notification — parse SES payload + handle bounce/complaint.
  let notif: SesNotification;
  try {
    notif = JSON.parse(envelope.Message) as SesNotification;
  } catch {
    log.warn('webhooks/ses: SES Message field is not valid JSON');
    return res.status(400).json({ error: 'invalid-ses-message' });
  }

  if (notif.notificationType === 'Bounce' && notif.bounce) {
    // Only permanent bounces are suppressed. Transient bounces (mailbox
    // full, greylisted) SES retries on its own; we don't want to nuke
    // future sends just because the recipient was over quota for an hour.
    const isPermanent = notif.bounce.bounceType === 'Permanent';
    if (!isPermanent) {
      log.info('webhooks/ses: transient bounce ignored', {
        type: notif.bounce.bounceType,
        subtype: notif.bounce.bounceSubType,
        recipients: notif.bounce.bouncedRecipients.length,
      });
      return res.status(200).json({ ok: true, ignored: 'transient' });
    }
    for (const recipient of notif.bounce.bouncedRecipients) {
      await recordSuppression({
        email: recipient.emailAddress,
        reason: 'bounce',
        bounceType: notif.bounce.bounceType,
        bounceSubtype: notif.bounce.bounceSubType,
        feedbackId: notif.bounce.feedbackId,
        sourceMessageId: notif.mail.messageId,
        rawPayload: notif,
      });
    }
    return res.status(200).json({ ok: true, suppressed: notif.bounce.bouncedRecipients.length });
  }

  if (notif.notificationType === 'Complaint' && notif.complaint) {
    for (const recipient of notif.complaint.complainedRecipients) {
      await recordSuppression({
        email: recipient.emailAddress,
        reason: 'complaint',
        feedbackId: notif.complaint.feedbackId,
        sourceMessageId: notif.mail.messageId,
        rawPayload: notif,
      });
    }
    return res.status(200).json({ ok: true, suppressed: notif.complaint.complainedRecipients.length });
  }

  // Delivery notifications (success events) — useful for analytics later
  // but not actionable. Log + 200.
  log.info('webhooks/ses: notification ignored', {
    type: notif.notificationType,
  });
  return res.status(200).json({ ok: true, ignored: notif.notificationType });
});
