import { describe, expect, it, vi, beforeEach } from 'vitest';

// Mock the SES SDK BEFORE importing the adapter so the constructor uses the mock.
const sendMock = vi.fn();
vi.mock('@aws-sdk/client-sesv2', async () => {
  const actual = await vi.importActual<typeof import('@aws-sdk/client-sesv2')>('@aws-sdk/client-sesv2');
  return {
    ...actual,
    // Regular functions (not arrows) so `new SESv2Client()` / `new SendEmailCommand()`
    // are constructable — vitest 4 forwards `new` to the mock implementation.
    SESv2Client: vi.fn().mockImplementation(function () {
      return { send: sendMock };
    }),
    SendEmailCommand: vi.fn().mockImplementation(function (input: unknown) {
      return { __cmd: 'SendEmail', input };
    }),
  };
});

import { SesAdapter } from './ses.js';

describe('SesAdapter', () => {
  beforeEach(() => {
    sendMock.mockReset();
  });

  it('sends a multipart text+html email with the configured From + ConfigSet', async () => {
    sendMock.mockResolvedValueOnce({ MessageId: '0100018e-abc-def' });
    const adapter = new SesAdapter({
      region: 'us-east-1',
      fromAddress: 'Fanoni Scribe <noreply@fanoni.ai>',
      configurationSet: 'fanoni-scribe-events',
      accessKeyId: 'AKIA-test',
      secretAccessKey: 'shh',
    });
    const result = await adapter.send({
      to: 'jane@clinic.com',
      subject: 'Test',
      preview: 'short preview',
      text: 'plain body',
      html: '<p>html body</p>',
      template: 'welcome',
      tenantId: 'tenant-uuid',
    });
    expect(result.ok).toBe(true);
    expect(result.messageId).toBe('0100018e-abc-def');

    expect(sendMock).toHaveBeenCalledOnce();
    const cmd = sendMock.mock.calls[0][0] as { input: Record<string, unknown> };
    expect(cmd.input.FromEmailAddress).toBe('Fanoni Scribe <noreply@fanoni.ai>');
    expect(cmd.input.ConfigurationSetName).toBe('fanoni-scribe-events');
    expect((cmd.input.Destination as { ToAddresses: string[] }).ToAddresses).toEqual(['jane@clinic.com']);

    const body = (cmd.input.Content as { Simple: { Body: { Text: { Data: string }; Html?: { Data: string } } } })
      .Simple.Body;
    expect(body.Text.Data).toBe('plain body');
    expect(body.Html?.Data).toBe('<p>html body</p>');

    // Tags include template + tenant
    const tags = cmd.input.EmailTags as { Name: string; Value: string }[];
    expect(tags).toEqual(expect.arrayContaining([
      { Name: 'template', Value: 'welcome' },
      { Name: 'tenant',   Value: 'tenant-uuid' },
    ]));
  });

  it('returns ok=false (not throws) when SES rejects the message', async () => {
    const { MessageRejected } = await import('@aws-sdk/client-sesv2');
    sendMock.mockRejectedValueOnce(
      new MessageRejected({ message: 'Email address is not verified', $metadata: {} }),
    );
    const adapter = new SesAdapter({
      region: 'us-east-1',
      fromAddress: 'Fanoni Scribe <noreply@fanoni.ai>',
    });
    const result = await adapter.send({
      to: 'unverified@example.com',
      subject: 'x', preview: 'y', text: 'z', template: 'invite',
    });
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/message-rejected/);
  });

  it('omits ConfigurationSetName when not configured', async () => {
    sendMock.mockResolvedValueOnce({ MessageId: 'no-cs-id' });
    const adapter = new SesAdapter({
      region: 'us-east-1',
      fromAddress: 'noreply@fanoni.ai',
    });
    await adapter.send({
      to: 'a@b.com', subject: 'x', preview: 'y', text: 'z', template: 'welcome',
    });
    const cmd = sendMock.mock.calls[0][0] as { input: Record<string, unknown> };
    expect(cmd.input.ConfigurationSetName).toBeUndefined();
  });
});
