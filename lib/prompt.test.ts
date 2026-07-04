import { describe, expect, it } from 'vitest';
import { buildMessages, parseModelResponse } from './prompt';

describe('parseModelResponse', () => {
  it.each(['code', 'todo', 'quote', 'question', 'note'])(
    'accepts valid category %s',
    (cat) => {
      expect(parseModelResponse(`{"category": "${cat}"}`)).toBe(cat);
    },
  );

  it.each([
    ['invalid category', '{"category": "poem"}'],
    ['regex-only category', '{"category": "url"}'],
    ['malformed JSON', '{category: code'],
    ['empty object', '{}'],
    ['plain text', 'this is a todo'],
    ['null', null],
    ['undefined', undefined],
  ])('falls back to note for %s', (_label, raw) => {
    expect(parseModelResponse(raw)).toBe('note');
  });
});

describe('buildMessages', () => {
  it('puts the system prompt first and user text last', () => {
    const messages = buildMessages('some ambiguous text');
    expect(messages[0].role).toBe('system');
    expect(messages.at(-1)).toEqual({ role: 'user', content: 'some ambiguous text' });
  });
});
