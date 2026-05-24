import { describe, expect, it, vi } from 'vitest';
import { LogDevAdapter } from './log-dev.js';

describe('LogDevAdapter', () => {
  it('extracts the verify link from plain-text body for devLink', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const adapter = new LogDevAdapter();
    const result = await adapter.send({
      to: 'jane@mercyhealth.com',
      subject: 'Verify your Fanoni Scribe account',
      preview: 'Click to verify',
      text: [
        'Welcome to Fanoni Scribe.',
        '',
        'Verify your email:',
        'https://scribe.fanoni.ai/api/auth/verify-email?token=abc123XYZ-def',
        '',
        'Expires in 7 days.',
      ].join('\n'),
      template: 'welcome',
    });
    log.mockRestore();

    expect(result.ok).toBe(true);
    expect(result.devLink).toBe('https://scribe.fanoni.ai/api/auth/verify-email?token=abc123XYZ-def');
    expect(result.messageId).toMatch(/^dev-\d+-[a-z0-9]+$/);
  });

  it('returns ok=true even when there is no link to extract', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const adapter = new LogDevAdapter();
    const result = await adapter.send({
      to: 'someone@example.com',
      subject: 'Plain notification',
      preview: 'No link in body',
      text: 'Your password was changed at 2026-05-30 14:32 UTC.',
      template: 'password-changed',
    });
    log.mockRestore();

    expect(result.ok).toBe(true);
    expect(result.devLink).toBeUndefined();
  });

  it('grabs only the FIRST link when multiple are in the body', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const adapter = new LogDevAdapter();
    const result = await adapter.send({
      to: 'doctor@clinic.com',
      subject: 'Invite',
      preview: 'Multiple links',
      text: [
        'https://scribe.fanoni.ai/accept-invite?token=FIRST_TOKEN',
        'https://scribe.fanoni.ai/help?token=second',
      ].join('\n'),
      template: 'invite',
    });
    log.mockRestore();

    expect(result.devLink).toBe('https://scribe.fanoni.ai/accept-invite?token=FIRST_TOKEN');
  });
});
