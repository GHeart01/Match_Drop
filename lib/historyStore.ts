import { browser } from 'wxt/browser';
import { purgeExpired, type HistoryEntry } from './history';

/** browser.storage.local wrapper; expired entries never survive a load. */

const KEY = 'history';

export async function loadHistory(): Promise<HistoryEntry[]> {
  const stored = await browser.storage.local.get(KEY);
  const entries = (stored[KEY] ?? []) as HistoryEntry[];
  return purgeExpired(entries);
}

export async function saveHistory(entries: HistoryEntry[]): Promise<void> {
  await browser.storage.local.set({ [KEY]: entries });
}
