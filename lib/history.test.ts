import { describe, expect, it } from 'vitest';
import {
  ENTRY_TEXT_MAX,
  HISTORY_MAX,
  HISTORY_TTL_MS,
  expiresInLabel,
  purgeExpired,
  recategorizeEntry,
  upsertEntry,
  type HistoryEntry,
} from './history';

const NOW = 1_000_000_000_000;

function entry(overrides: Partial<HistoryEntry> = {}): HistoryEntry {
  return {
    id: 'id-1',
    text: 'some text',
    category: 'note',
    source: 'ai',
    storedAt: NOW,
    ...overrides,
  };
}

describe('purgeExpired', () => {
  it('keeps entries younger than 30 minutes', () => {
    const fresh = entry({ storedAt: NOW - HISTORY_TTL_MS + 1000 });
    expect(purgeExpired([fresh], NOW)).toEqual([fresh]);
  });

  it('drops entries at or past 30 minutes', () => {
    const stale = entry({ storedAt: NOW - HISTORY_TTL_MS });
    expect(purgeExpired([stale], NOW)).toEqual([]);
  });
});

describe('upsertEntry', () => {
  it('prepends new entries', () => {
    const existing = entry({ id: 'old', text: 'earlier' });
    const result = upsertEntry([existing], { text: 'new', category: 'todo', source: 'ai' }, NOW);
    expect(result.map((e) => e.text)).toEqual(['new', 'earlier']);
    expect(result[0].storedAt).toBe(NOW);
  });

  it('replaces an entry with the same text, restarting its timer', () => {
    const old = entry({ text: 'dup', category: 'note', storedAt: NOW - 20 * 60_000 });
    const result = upsertEntry([old], { text: 'dup', category: 'todo', source: 'ai' }, NOW);
    expect(result).toHaveLength(1);
    expect(result[0].category).toBe('todo');
    expect(result[0].storedAt).toBe(NOW);
  });

  it('purges expired entries in the same pass', () => {
    const stale = entry({ text: 'stale', storedAt: NOW - HISTORY_TTL_MS - 1 });
    const result = upsertEntry([stale], { text: 'new', category: 'note', source: 'regex' }, NOW);
    expect(result.map((e) => e.text)).toEqual(['new']);
  });

  it('caps the list length', () => {
    const many = Array.from({ length: HISTORY_MAX }, (_, i) =>
      entry({ id: `id-${i}`, text: `text ${i}` }),
    );
    const result = upsertEntry(many, { text: 'newest', category: 'note', source: 'ai' }, NOW);
    expect(result).toHaveLength(HISTORY_MAX);
    expect(result[0].text).toBe('newest');
  });

  it('truncates oversized text', () => {
    const huge = 'x'.repeat(ENTRY_TEXT_MAX + 500);
    const result = upsertEntry([], { text: huge, category: 'note', source: 'ai' }, NOW);
    expect(result[0].text).toHaveLength(ENTRY_TEXT_MAX);
  });
});

describe('recategorizeEntry', () => {
  it('updates the matching entry and marks it manual', () => {
    const entries = [entry({ id: 'a' }), entry({ id: 'b', text: 'other' })];
    const result = recategorizeEntry(entries, 'a', 'quote');
    expect(result[0]).toMatchObject({ id: 'a', category: 'quote', source: 'manual' });
    expect(result[1].category).toBe('note');
  });
});

describe('expiresInLabel', () => {
  it('rounds up to whole minutes', () => {
    const e = entry({ storedAt: NOW - 10 * 60_000 - 30_000 }); // 19.5m left
    expect(expiresInLabel(e, NOW)).toBe('20m left');
  });

  it('never reports below one minute', () => {
    const e = entry({ storedAt: NOW - HISTORY_TTL_MS + 5_000 });
    expect(expiresInLabel(e, NOW)).toBe('1m left');
  });
});
