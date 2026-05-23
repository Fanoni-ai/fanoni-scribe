/* @fanoni/core shim — barrel re-export.
 *
 * The EHR repo re-exports @medplum/core through @fanoni/core so that products
 * built on the Fanoni FHIR server share one client surface. Scribe follows the
 * same pattern — but the medplum dependency lands in PR 2 alongside the audio
 * pipeline. For now this file just declares the surface we'll use.
 */

export interface FanoniClient {
  signIn(creds: { email: string; password: string }): Promise<{ accessToken: string }>;
  signOut(): Promise<void>;
  isAuthenticated(): boolean;
  getProfile(): { id: string; name: string; role: string } | null;
}

let _client: FanoniClient | null = null;

export function setClient(c: FanoniClient) { _client = c; }

export function getClient(): FanoniClient {
  if (!_client) throw new Error('Fanoni client not initialized — call setClient() first');
  return _client;
}
