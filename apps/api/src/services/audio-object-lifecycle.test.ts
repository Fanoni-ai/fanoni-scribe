import { describe, expect, it, vi } from 'vitest';
import { findOrphanedAudioObjects, replaceAudioObject } from './audio-object-lifecycle.js';

const stored = { path: 'tenant/visit/new.bin', bytes: 12, sha256: 'abc' };

describe('replaceAudioObject', () => {
  it('removes the new object when SQL or COMMIT fails', async () => {
    const removeObject = vi.fn().mockResolvedValue(undefined);
    await expect(replaceAudioObject({
      runTransaction: async (work) => { await work({}); throw new Error('commit failed'); },
      lockCurrent: vi.fn().mockResolvedValue(null),
      writeObject: vi.fn().mockResolvedValue(stored),
      persistPointer: vi.fn().mockResolvedValue(undefined),
      removeObject,
    })).rejects.toThrow('commit failed');
    expect(removeObject).toHaveBeenCalledTimes(1);
    expect(removeObject).toHaveBeenCalledWith(stored.path);
  });

  it('deletes the previous object only after the transaction commits', async () => {
    const order: string[] = [];
    const removeObject = vi.fn(async () => { order.push('remove-old'); });
    const result = await replaceAudioObject({
      runTransaction: async (work) => { await work({}); order.push('commit'); },
      lockCurrent: vi.fn().mockResolvedValue('tenant/visit/old.bin'),
      writeObject: vi.fn().mockResolvedValue(stored),
      persistPointer: vi.fn().mockResolvedValue(undefined),
      removeObject,
    });
    expect(result).toEqual(stored);
    expect(order).toEqual(['commit', 'remove-old']);
    expect(removeObject).toHaveBeenCalledWith('tenant/visit/old.bin');
  });
});

describe('findOrphanedAudioObjects', () => {
  it('returns only unreferenced objects older than the safety window', () => {
    const objects = [
      { path: 'referenced.bin', createdAt: new Date('2026-01-01') },
      { path: 'orphan.bin', createdAt: new Date('2026-01-01') },
      { path: 'in-flight.bin', createdAt: new Date('2026-06-23T11:59:00Z') },
    ];
    expect(findOrphanedAudioObjects(
      objects,
      new Set(['referenced.bin']),
      new Date('2026-06-23T11:00:00Z'),
    ).map((x) => x.path)).toEqual(['orphan.bin']);
  });
});
