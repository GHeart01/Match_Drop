/**
 * Deterministic classification. Runs before the AI model: URLs, emails, and
 * phone numbers are near-perfectly detectable with pattern matching, so the
 * model is never consulted for them.
 */

export const REGEX_CATEGORIES = ['url', 'email', 'phone'] as const;
export const AI_CATEGORIES = ['code', 'todo', 'quote', 'question', 'note'] as const;

export type RegexCategory = (typeof REGEX_CATEGORIES)[number];
export type AiCategory = (typeof AI_CATEGORIES)[number];
export type Category = RegexCategory | AiCategory;

export const ALL_CATEGORIES: readonly Category[] = [
  ...REGEX_CATEGORIES,
  ...AI_CATEGORIES,
];

// Whole-input matchers: the pasted text must *be* a URL/email/phone,
// not merely contain one, so a sentence mentioning a URL still classifies
// by its overall meaning.
const URL_RE = /^(https?:\/\/)[^\s<>"]+\.[^\s<>"]{2,}$/i;
const BARE_URL_RE =
  /^(www\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(\/[^\s<>"]*)?$/i;
const KNOWN_TLD_RE =
  /\.(com|org|net|edu|gov|io|dev|app|co|ai|me|info|biz|xyz|tv|uk|de|fr|jp|ca|au|nl|se|no|ch|it|es|br|in|ru|pl|eu)([/?#]|$)/i;
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
// Optional country code, then 7-15 digits with common separators.
const PHONE_RE = /^\+?[\d(][\d\s().-]{5,18}\d$/;
// Digit-and-separator strings that are dates, not phone numbers.
const DATE_RE = /^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})$/;

function digitCount(s: string): number {
  return (s.match(/\d/g) ?? []).length;
}

export function isUrl(text: string): boolean {
  const t = text.trim();
  if (URL_RE.test(t)) return true;
  // Bare domains ("example.com/path") only count with a recognizable TLD,
  // so "todo.txt" or "v1.2.3" don't false-positive.
  return BARE_URL_RE.test(t) && KNOWN_TLD_RE.test(t);
}

export function isEmail(text: string): boolean {
  return EMAIL_RE.test(text.trim());
}

export function isPhone(text: string): boolean {
  const t = text.trim();
  if (DATE_RE.test(t)) return false;
  if (!PHONE_RE.test(t)) return false;
  const digits = digitCount(t);
  return digits >= 7 && digits <= 15;
}

/**
 * Returns a category when the text is unambiguously matchable, or null when
 * it should fall through to the AI classifier.
 */
export function classifyWithRegex(text: string): RegexCategory | null {
  const t = text.trim();
  if (!t) return null;
  if (isEmail(t)) return 'email';
  if (isUrl(t)) return 'url';
  if (isPhone(t)) return 'phone';
  return null;
}
