/**
 * Dry-run-first reconciliation for audio objects not referenced by visits or
 * document_references. Set RECONCILE_DELETE=true to delete objects older than
 * RECONCILE_GRACE_HOURS (default 24). Paths are never printed because they
 * contain tenant/visit identifiers.
 */
import { adminPool, pool } from '../db.js';
import { storage } from '../services/storage.js';
import { findOrphanedAudioObjects } from '../services/audio-object-lifecycle.js';

const deleteMode = process.env.RECONCILE_DELETE === 'true';
const graceHours = Number(process.env.RECONCILE_GRACE_HOURS ?? 24);
if (!Number.isFinite(graceHours) || graceHours < 1) {
  throw new Error('RECONCILE_GRACE_HOURS must be a number >= 1');
}

try {
  const [objects, references] = await Promise.all([
    storage.list(),
    adminPool.query<{ path: string }>(
      `SELECT audio_path AS path FROM visits WHERE audio_path IS NOT NULL
       UNION
       SELECT storage_path AS path FROM document_references WHERE storage_path IS NOT NULL`,
    ),
  ]);
  const referenced = new Set(references.rows.map((row) => row.path));
  const olderThan = new Date(Date.now() - graceHours * 60 * 60 * 1000);
  const orphaned = findOrphanedAudioObjects(objects, referenced, olderThan);

  let deleted = 0;
  if (deleteMode) {
    for (const object of orphaned) {
      await storage.remove(object.path);
      deleted++;
    }
  }
  console.log(JSON.stringify({
    mode: deleteMode ? 'delete' : 'dry-run',
    objects: objects.length,
    references: referenced.size,
    orphaned: orphaned.length,
    deleted,
    graceHours,
  }));
} finally {
  await Promise.allSettled([adminPool.end(), pool.end()]);
}
