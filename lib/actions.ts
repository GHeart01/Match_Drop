import type { Category } from './classifiers';

/**
 * Maps each category to the one-click action offered in the popup.
 * `href` actions open a URL/URI in a new tab; `copy` actions put a
 * (possibly transformed) string on the clipboard.
 */

export interface Action {
  label: string;
  kind: 'open' | 'copy';
  /** For `open`: the URL to open. For `copy`: the text to copy. */
  payload: (text: string) => string;
}

function normalizeUrl(text: string): string {
  const t = text.trim();
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
}

export const ACTIONS: Record<Category, Action> = {
  url: {
    label: 'Open link',
    kind: 'open',
    payload: normalizeUrl,
  },
  email: {
    label: 'Compose email',
    kind: 'open',
    payload: (t) => `mailto:${t.trim()}`,
  },
  phone: {
    label: 'Call number',
    kind: 'open',
    payload: (t) => `tel:${t.trim().replace(/[\s().-]/g, '')}`,
  },
  code: {
    label: 'Copy as code block',
    kind: 'copy',
    payload: (t) => '```\n' + t.replace(/\n?$/, '\n') + '```',
  },
  todo: {
    label: 'Copy as todo item',
    kind: 'copy',
    payload: (t) =>
      t
        .split('\n')
        .filter((line) => line.trim())
        .map((line) => `- [ ] ${line.trim()}`)
        .join('\n'),
  },
  quote: {
    label: 'Copy as blockquote',
    kind: 'copy',
    payload: (t) =>
      t
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n'),
  },
  question: {
    label: 'Search the web',
    kind: 'open',
    payload: (t) => `https://duckduckgo.com/?q=${encodeURIComponent(t.trim())}`,
  },
  note: {
    label: 'Copy note',
    kind: 'copy',
    payload: (t) => t.trim(),
  },
};
