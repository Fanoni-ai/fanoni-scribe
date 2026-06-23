import type { PutResult } from './storage.js';

export interface ReplaceAudioDeps<TTx> {
  runTransaction<T>(work: (tx: TTx) => Promise<T>): Promise<T>;
  lockCurrent(tx: TTx): Promise<string | null>;
  writeObject(): Promise<PutResult>;
  persistPointer(tx: TTx, stored: PutResult): Promise<void>;
  removeObject(path: string): Promise<void>;
  onCleanupError?(phase: 'rollback' | 'replacement', error: unknown): void;
}

/**
 * Coordinates non-transactional object storage with a transactional DB pointer.
 * A failed transaction removes the new object; a successful replacement removes
 * the old object only after COMMIT has completed.
 */
export async function replaceAudioObject<TTx>(deps: ReplaceAudioDeps<TTx>): Promise<PutResult> {
  let stored: PutResult | null = null;
  let previousPath: string | null = null;

  try {
    await deps.runTransaction(async (tx) => {
      previousPath = await deps.lockCurrent(tx);
      stored = await deps.writeObject();
      await deps.persistPointer(tx, stored);
    });
  } catch (error) {
    const cleanupCandidate = stored as PutResult | null;
    if (cleanupCandidate) {
      await deps.removeObject(cleanupCandidate.path).catch((cleanupError) => {
        deps.onCleanupError?.('rollback', cleanupError);
      });
    }
    throw error;
  }

  if (!stored) throw new Error('Audio object write completed without a storage result');
  const committed = stored as PutResult;
  if (previousPath && previousPath !== committed.path) {
    await deps.removeObject(previousPath).catch((cleanupError) => {
      deps.onCleanupError?.('replacement', cleanupError);
    });
  }
  return committed;
}

export interface StoredObjectInfo {
  path: string;
  createdAt: Date;
}

export function findOrphanedAudioObjects(
  objects: StoredObjectInfo[],
  referencedPaths: ReadonlySet<string>,
  olderThan: Date,
): StoredObjectInfo[] {
  return objects.filter((object) =>
    object.createdAt.getTime() < olderThan.getTime() && !referencedPaths.has(object.path));
}
