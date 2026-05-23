/* Short, URL-safe IDs. */
import { customAlphabet } from 'nanoid';

const ALPHABET = '23456789abcdefghjkmnpqrstvwxyz'; // no 0/o/1/i/l/u confusion

const nano = customAlphabet(ALPHABET, 12);

export function newId(prefix?: string): string {
  return prefix ? `${prefix}_${nano()}` : nano();
}
