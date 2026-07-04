import { describe, expect, it } from 'vitest';
import { classifyWithRegex } from './classifiers';

describe('classifyWithRegex', () => {
  it.each([
    'https://example.com',
    'http://example.com/path?q=1#frag',
    'www.mozilla.org',
    'example.com',
    'sub.domain.co.uk/deep/path',
    '  https://spaced.example.com  ',
  ])('classifies %s as url', (text) => {
    expect(classifyWithRegex(text)).toBe('url');
  });

  it.each([
    'user@example.com',
    'first.last+tag@sub.domain.org',
    'UPPER@EXAMPLE.COM',
  ])('classifies %s as email', (text) => {
    expect(classifyWithRegex(text)).toBe('email');
  });

  it.each([
    '+1 (555) 123-4567',
    '555-123-4567',
    '(020) 7946 0958',
    '+49 30 123456',
    '5551234567',
  ])('classifies %s as phone', (text) => {
    expect(classifyWithRegex(text)).toBe('phone');
  });

  it.each([
    ['empty string', ''],
    ['whitespace', '   '],
    ['plain sentence', 'the meeting went well today'],
    ['todo-like text', 'remember to buy milk'],
    ['question', 'what time is it in Tokyo?'],
    ['code snippet', 'const x = fetch(url);'],
    ['filename, not a domain', 'todo.txt'],
    ['version string', 'v1.2.3'],
    ['sentence containing a url', 'check out https://example.com for details'],
    ['sentence containing an email', 'email me at user@example.com tomorrow'],
    ['too few digits for phone', '12-34'],
    ['too many digits for phone', '12345678901234567890'],
    ['date, not phone', '2026-07-03'],
  ])('does not match %s (falls through to AI)', (_label, text) => {
    expect(classifyWithRegex(text)).toBeNull();
  });

  it('prefers email over url for user@domain.com-like text', () => {
    expect(classifyWithRegex('user@domain.com')).toBe('email');
  });
});
