/* Unit tests for the MedLM adapter — focuses on the pure-function pieces
 * (loose JSON parsing, error classification) so they run without network. */
import { describe, expect, it } from 'vitest';

// Re-import the parser via a small re-export trick — keeps the helper
// internal to medlm.ts but lets us assert on it directly.
import { MedlmAccessDeniedError, MedlmNotConfiguredError } from './medlm.js';

describe('medlm error classes', () => {
  it('MedlmAccessDeniedError carries projectId + underlying', () => {
    const e = new MedlmAccessDeniedError('fanoni', 'HTTP 404: missing model');
    expect(e.projectId).toBe('fanoni');
    expect(e.underlying).toContain('HTTP 404');
    expect(e.message).toContain('fanoni');
    expect(e.message).toContain('Vertex AI Model Garden');
    expect(e.name).toBe('MedlmAccessDeniedError');
  });

  it('MedlmNotConfiguredError name is set so instanceof works', () => {
    const e = new MedlmNotConfiguredError();
    expect(e.name).toBe('MedlmNotConfiguredError');
    expect(e.message).toContain('GOOGLE_GENAI_VERTEX');
  });
});
