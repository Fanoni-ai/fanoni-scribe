/* SES webhook handler tests.
 *
 * The handler does THREE things; we test each in isolation:
 *   1. SubscriptionConfirmation → HTTP GET the SubscribeURL
 *   2. Notification + Bounce/Permanent → write to email_suppressions
 *   3. Spoofed TopicArn or bad signature → reject
 *
 * We mock:
 *   • sns-validator default export (so we don't need a real AWS cert URL)
 *   • global.fetch (for SubscribeURL confirm)
 *   • recordSuppression (so we don't need a real DB)
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';

// Use vi.hoisted so the mock factories see initialized vars (vi.mock hoists ABOVE imports).
const { validateFn, recordSuppression } = vi.hoisted(() => ({
  validateFn: vi.fn((_msg: unknown, cb: (err: Error | null) => void) => cb(null)),
  recordSuppression: vi.fn(),
}));

vi.mock('sns-validator', () => ({
  // Regular function (not arrow) so `new MessageValidator()` is constructable —
  // vitest 4 forwards `new` to the mock implementation.
  default: vi.fn().mockImplementation(function () {
    return { validate: validateFn };
  }),
}));

vi.mock('../services/email/suppression.js', () => ({ recordSuppression }));

vi.mock('../env.js', () => ({
  env: {
    AWS_SNS_TOPIC_ARN: 'arn:aws:sns:us-east-1:123:fanoni-scribe-ses-events',
  },
}));

import { webhooksRouter } from './webhooks.js';

function buildApp() {
  const app = express();
  app.use(express.json({ type: ['application/json', 'text/plain'] }));
  app.use('/api/webhooks', webhooksRouter);
  return app;
}

beforeEach(() => {
  validateFn.mockReset();
  validateFn.mockImplementation((_msg, cb) => cb(null));
  recordSuppression.mockReset();
  recordSuppression.mockResolvedValue(true);
});

describe('POST /api/webhooks/ses', () => {
  it('confirms SubscriptionConfirmation by GETing the SubscribeURL', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 200 });
    vi.stubGlobal('fetch', fetchMock);

    const res = await request(buildApp())
      .post('/api/webhooks/ses')
      .set('content-type', 'application/json')
      .send({
        Type: 'SubscriptionConfirmation',
        MessageId: 'abc',
        TopicArn: 'arn:aws:sns:us-east-1:123:fanoni-scribe-ses-events',
        Subject: '',
        Message: 'subscribe me',
        SubscribeURL: 'https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=xyz',
        Timestamp: new Date().toISOString(),
        Signature: 'fake',
        SignatureVersion: '1',
        SigningCertURL: 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-xyz.pem',
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, confirmed: true });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=xyz',
      { method: 'GET' },
    );

    vi.unstubAllGlobals();
  });

  it('records a permanent bounce in email_suppressions', async () => {
    const sesMessage = JSON.stringify({
      notificationType: 'Bounce',
      mail: { messageId: 'msg-1', timestamp: '...', destination: ['bad@nowhere.com'], source: 'noreply@fanoni.ai' },
      bounce: {
        bounceType: 'Permanent',
        bounceSubType: 'General',
        feedbackId: 'fb-1',
        timestamp: '...',
        bouncedRecipients: [{ emailAddress: 'bad@nowhere.com' }],
      },
    });

    const res = await request(buildApp())
      .post('/api/webhooks/ses')
      .set('content-type', 'application/json')
      .send({
        Type: 'Notification',
        MessageId: 'sns-msg-1',
        TopicArn: 'arn:aws:sns:us-east-1:123:fanoni-scribe-ses-events',
        Message: sesMessage,
        Timestamp: new Date().toISOString(),
        Signature: 'fake',
        SignatureVersion: '1',
        SigningCertURL: 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-xyz.pem',
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, suppressed: 1 });
    expect(recordSuppression).toHaveBeenCalledOnce();
    expect(recordSuppression.mock.calls[0][0]).toMatchObject({
      email: 'bad@nowhere.com',
      reason: 'bounce',
      bounceType: 'Permanent',
      feedbackId: 'fb-1',
    });
  });

  it('IGNORES transient bounces (SES retries those itself)', async () => {
    const sesMessage = JSON.stringify({
      notificationType: 'Bounce',
      mail: { messageId: 'msg-2', timestamp: '...', destination: ['busy@nowhere.com'], source: 'noreply@fanoni.ai' },
      bounce: {
        bounceType: 'Transient',
        bounceSubType: 'MailboxFull',
        feedbackId: 'fb-2',
        timestamp: '...',
        bouncedRecipients: [{ emailAddress: 'busy@nowhere.com' }],
      },
    });

    const res = await request(buildApp())
      .post('/api/webhooks/ses')
      .set('content-type', 'application/json')
      .send({
        Type: 'Notification',
        MessageId: 'sns-msg-2',
        TopicArn: 'arn:aws:sns:us-east-1:123:fanoni-scribe-ses-events',
        Message: sesMessage,
        Timestamp: new Date().toISOString(),
        Signature: 'fake',
        SignatureVersion: '1',
        SigningCertURL: 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-xyz.pem',
      });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ignored: 'transient' });
    expect(recordSuppression).not.toHaveBeenCalled();
  });

  it('records complaints', async () => {
    const sesMessage = JSON.stringify({
      notificationType: 'Complaint',
      mail: { messageId: 'msg-3', timestamp: '...', destination: ['unhappy@nowhere.com'], source: 'noreply@fanoni.ai' },
      complaint: {
        feedbackId: 'fb-3',
        timestamp: '...',
        complainedRecipients: [{ emailAddress: 'unhappy@nowhere.com' }],
        complaintFeedbackType: 'abuse',
      },
    });

    const res = await request(buildApp())
      .post('/api/webhooks/ses')
      .set('content-type', 'application/json')
      .send({
        Type: 'Notification',
        MessageId: 'sns-msg-3',
        TopicArn: 'arn:aws:sns:us-east-1:123:fanoni-scribe-ses-events',
        Message: sesMessage,
        Timestamp: new Date().toISOString(),
        Signature: 'fake',
        SignatureVersion: '1',
        SigningCertURL: 'https://sns.us-east-1.amazonaws.com/SimpleNotificationService-xyz.pem',
      });

    expect(res.status).toBe(200);
    expect(recordSuppression).toHaveBeenCalledWith(expect.objectContaining({
      email: 'unhappy@nowhere.com',
      reason: 'complaint',
    }));
  });

  it('rejects 403 when TopicArn does not match the configured one (spoof attempt)', async () => {
    const res = await request(buildApp())
      .post('/api/webhooks/ses')
      .set('content-type', 'application/json')
      .send({
        Type: 'Notification',
        MessageId: 'fake',
        TopicArn: 'arn:aws:sns:us-east-1:999:attacker-topic',
        Message: '{}',
        Timestamp: new Date().toISOString(),
        Signature: 'fake',
        SignatureVersion: '1',
        SigningCertURL: 'https://sns.us-east-1.amazonaws.com/cert.pem',
      });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'topic-mismatch' });
    expect(recordSuppression).not.toHaveBeenCalled();
  });

  it('rejects 403 on invalid SNS signature', async () => {
    validateFn.mockImplementationOnce((_msg, cb) => cb(new Error('Invalid signature')));

    const res = await request(buildApp())
      .post('/api/webhooks/ses')
      .set('content-type', 'application/json')
      .send({
        Type: 'Notification',
        MessageId: 'fake',
        TopicArn: 'arn:aws:sns:us-east-1:123:fanoni-scribe-ses-events',
        Message: '{}',
        Timestamp: new Date().toISOString(),
        Signature: 'bad',
        SignatureVersion: '1',
        SigningCertURL: 'https://sns.us-east-1.amazonaws.com/cert.pem',
      });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: 'invalid-signature' });
  });
});
