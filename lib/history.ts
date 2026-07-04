import type { Category } from './classifiers';

/**
 * Pre-categorized clipboard history. Entries live for 30 minutes from when
 * they were stored (re-copying the same text refreshes the timer), then
 * auto-delete. Pure logic only — storage I/O lives in historyStore.ts.
 */

export const HISTORY_TTL_MS = 30 * 60 * 1000;
export const HISTORY_MAX = 50;
/** Storage sanity cap; clipboard payloads can be arbitrarily large. */
export const ENTRY_TEXT_MAX = 10_000;

export interface HistoryEntry {
  id: string;
  text: string;
  category: Category;
  source: 'regex' | 'ai' | 'fallback' | 'manual';
  storedAt: number; // epoch ms
}

export function purgeExpired(entries: HistoryEntry[], now = Date.now()): HistoryEntry[] {
  return entries.filter((e) => now - e.storedAt < HISTORY_TTL_MS);
}

/**
 * Inserts a new entry at the front. If an entry with the same text already
 * exists, it is replaced (category updated, 30-minute timer restarted).
 * The list is purged and capped in the same pass.
 */
export function upsertEntry(
  entries: HistoryEntry[],
  entry: Omit<HistoryEntry, 'id' | 'storedAt'> & { storedAt?: number },
  now = Date.now(),
): HistoryEntry[] {
  const text = entry.text.slice(0, ENTRY_TEXT_MAX);
  const kept = purgeExpired(entries, now).filter((e) => e.text !== text);
  const fresh: HistoryEntry = {
    id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    text,
    category: entry.category,
    source: entry.source,
    storedAt: entry.storedAt ?? now,
  };
  return [fresh, ...kept].slice(0, HISTORY_MAX);
}

/** Updates the category of one entry (manual recategorize). */
export function recategorizeEntry(
  entries: HistoryEntry[],
  id: string,
  category: Category,
): HistoryEntry[] {
  return entries.map((e) => (e.id === id ? { ...e, category, source: 'manual' } : e));
}

/** Human label for time remaining before an entry expires. */
export function expiresInLabel(entry: HistoryEntry, now = Date.now()): string {
  const msLeft = entry.storedAt + HISTORY_TTL_MS - now;
  const minutes = Math.max(1, Math.ceil(msLeft / 60_000));
  return `${minutes}m left`;
}
