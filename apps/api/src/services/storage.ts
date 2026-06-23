/* Audio storage abstraction.
 *
 * Two drivers behind one interface:
 *   • 'local' — Docker volume (dev default)
 *   • 'gcs'   — Google Cloud Storage with ADC auth (BAA-eligible, production)
 *
 * The driver is picked at boot from env.STORAGE_DRIVER. The Storage interface
 * is the same either way so the audio.ts route never has to care.
 *
 * GCS object naming: `{tenantId}/{visitId}/{filename}`. We use an explicit
 * tenant prefix so future IAM policies can grant per-tenant access without
 * inspecting object metadata.
 */
import { mkdir, writeFile, stat, readFile, unlink, readdir } from 'node:fs/promises';
import { createReadStream, type ReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { Storage as GcsStorage } from '@google-cloud/storage';
import { env } from '../env.js';
import { newId } from '../lib/id.js';
import { log } from '../log.js';

export interface PutResult {
  path: string;
  bytes: number;
  sha256: string;
}

export interface Storage {
  put(tenantId: string, visitId: string, buf: Buffer, mime: string): Promise<PutResult>;
  /** Stream the object, optionally a byte range [start, end] (inclusive) for HTTP Range requests. */
  stream(path: string, range?: { start: number; end: number }): NodeJS.ReadableStream;
  size(path: string): Promise<number>;
  read(path: string): Promise<Buffer>;
  remove(path: string): Promise<void>;
  list(): Promise<{ path: string; createdAt: Date }[]>;
  /** Optional: return a time-limited signed URL for direct browser access. */
  signedUrl?(path: string, expiresInMs?: number): Promise<string>;
}

// ── local disk driver ───────────────────────────────────────────────────────

class LocalStorageDriver implements Storage {
  async put(tenantId: string, visitId: string, buf: Buffer): Promise<PutResult> {
    const dir = join(env.STORAGE_PATH, tenantId);
    await mkdir(dir, { recursive: true });
    const filename = `${visitId}_${newId('a')}.bin`;
    const full = join(dir, filename);
    await writeFile(full, buf);
    return {
      path: join(tenantId, filename),
      bytes: buf.byteLength,
      sha256: createHash('sha256').update(buf).digest('hex'),
    };
  }

  stream(path: string, range?: { start: number; end: number }): ReadStream {
    return createReadStream(join(env.STORAGE_PATH, path), range);
  }

  async size(path: string): Promise<number> {
    const s = await stat(join(env.STORAGE_PATH, path));
    return s.size;
  }

  async read(path: string): Promise<Buffer> {
    return readFile(join(env.STORAGE_PATH, path));
  }

  async remove(path: string): Promise<void> {
    await unlink(join(env.STORAGE_PATH, path)).catch(() => {});
  }

  async list(): Promise<{ path: string; createdAt: Date }[]> {
    const out: { path: string; createdAt: Date }[] = [];
    const walk = async (dir: string, prefix = ''): Promise<void> => {
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
      for (const entry of entries) {
        const relative = prefix ? join(prefix, entry.name) : entry.name;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) await walk(full, relative);
        else if (entry.isFile()) {
          const fileStat = await stat(full);
          out.push({
            path: relative,
            createdAt: fileStat.birthtimeMs > 0 ? fileStat.birthtime : fileStat.mtime,
          });
        }
      }
    };
    await walk(env.STORAGE_PATH);
    return out;
  }
}

// ── GCS driver ──────────────────────────────────────────────────────────────

class GcsStorageDriver implements Storage {
  private client: GcsStorage;
  private bucketName: string;

  constructor() {
    if (!env.GCS_BUCKET) throw new Error('STORAGE_DRIVER=gcs requires GCS_BUCKET');
    if (!env.GOOGLE_CLOUD_PROJECT) throw new Error('STORAGE_DRIVER=gcs requires GOOGLE_CLOUD_PROJECT');
    this.client = new GcsStorage({ projectId: env.GOOGLE_CLOUD_PROJECT });
    this.bucketName = env.GCS_BUCKET;
    log.info('storage: gcs driver active', { bucket: this.bucketName });
  }

  private file(path: string) {
    return this.client.bucket(this.bucketName).file(path);
  }

  async put(tenantId: string, visitId: string, buf: Buffer, mime: string): Promise<PutResult> {
    const filename = `${tenantId}/${visitId}/${newId('a')}.bin`;
    const file = this.client.bucket(this.bucketName).file(filename);
    await file.save(buf, {
      contentType: mime,
      metadata: {
        // Stored alongside the object — visible via gsutil + Cloud Console.
        metadata: {
          tenantId,
          visitId,
          uploadedAt: new Date().toISOString(),
        },
      },
      resumable: false,  // small (<5 MB) uploads; single PUT is faster
    });
    return {
      path: filename,
      bytes: buf.byteLength,
      sha256: createHash('sha256').update(buf).digest('hex'),
    };
  }

  stream(path: string, range?: { start: number; end: number }): NodeJS.ReadableStream {
    return this.file(path).createReadStream(range);
  }

  async size(path: string): Promise<number> {
    const [meta] = await this.file(path).getMetadata();
    const sz = meta.size;
    return typeof sz === 'string' ? Number(sz) : (sz ?? 0);
  }

  async read(path: string): Promise<Buffer> {
    const [buf] = await this.file(path).download();
    return buf;
  }

  async remove(path: string): Promise<void> {
    await this.file(path).delete({ ignoreNotFound: true });
  }

  async list(): Promise<{ path: string; createdAt: Date }[]> {
    const [files] = await this.client.bucket(this.bucketName).getFiles();
    return files.map((file) => ({
      path: file.name,
      createdAt: new Date(file.metadata.timeCreated ?? file.metadata.updated ?? 0),
    }));
  }

  async signedUrl(path: string, expiresInMs = 15 * 60_000): Promise<string> {
    const [url] = await this.file(path).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + expiresInMs,
    });
    return url;
  }
}

// ── factory ─────────────────────────────────────────────────────────────────

function buildStorage(): Storage {
  if (env.STORAGE_DRIVER === 'gcs') return new GcsStorageDriver();
  return new LocalStorageDriver();
}

export const storage: Storage = buildStorage();

/* Used in tests that mock the driver. */
export function _setStorageForTests(s: Storage) {
  (storage as unknown as { put: Storage['put'] }).put = s.put.bind(s);
}

/* Helper for routes that want to suppress an unused import warning. */
export { Readable };
