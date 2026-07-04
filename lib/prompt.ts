import { AI_CATEGORIES, type AiCategory } from './classifiers';

/**
 * Classification prompt for the local model. Output is constrained to a
 * fixed label set via JSON mode and validated before being trusted.
 */

export const SYSTEM_PROMPT =
  'Classify the text into exactly one category: code, todo, quote, question, note. ' +
  'code = programming source code or terminal commands. ' +
  'todo = a task or reminder the writer intends to do. ' +
  'quote = a quotation or excerpt attributed to someone. ' +
  'question = text asking something. ' +
  'note = anything else. ' +
  'Respond with JSON only: {"category": "..."}';

/** Few-shot examples to stabilize a 0.5B model's output. */
export const FEW_SHOT: { role: 'user' | 'assistant'; content: string }[] = [
  { role: 'user', content: 'const items = list.filter(x => x.active);' },
  { role: 'assistant', content: '{"category": "code"}' },
  { role: 'user', content: 'remember to renew the car insurance before Friday' },
  { role: 'assistant', content: '{"category": "todo"}' },
  {
    role: 'user',
    content:
      '"The only way to do great work is to love what you do." — Steve Jobs',
  },
  { role: 'assistant', content: '{"category": "quote"}' },
  { role: 'user', content: 'why does the sky look red at sunset' },
  { role: 'assistant', content: '{"category": "question"}' },
];

export function buildMessages(text: string) {
  return [
    { role: 'system' as const, content: SYSTEM_PROMPT },
    ...FEW_SHOT,
    { role: 'user' as const, content: text },
  ];
}

/** Parses model output, falling back to 'note' for anything invalid. */
export function parseModelResponse(raw: string | null | undefined): AiCategory {
  try {
    const parsed = JSON.parse(raw ?? '{}');
    if ((AI_CATEGORIES as readonly string[]).includes(parsed?.category)) {
      return parsed.category as AiCategory;
    }
  } catch {
    // fall through
  }
  return 'note';
}
