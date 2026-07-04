# Match Drop — Build Plan
### Firefox-focused for now


**Author:** Geralt Heart

A browser extension that classifies whatever you paste (URL, email, phone number, code, todo, quote, question) and offers a one-click relevant action. Classification runs entirely client-side: fast deterministic rules handle the obvious cases, and a small local AI model (Qwen2.5-0.5B-Instruct, via WebGPU) handles the ambiguous ones. No backend, no data leaving the device.

---

## 1. Why this approach

- **Regex first, AI second.** URLs, emails, and phone numbers are almost perfectly detectable with plain pattern matching — instantly, with zero hallucination risk. The AI model only gets invoked for genuinely ambiguous text (is this a todo, a quote, a code snippet, a general note?).
- **Qwen2.5-0.5B-Instruct via WebLLM.** A ready-made WebLLM model (`Qwen2.5-0.5B-Instruct-q4f16_1-MLC`, ~945MB VRAM, "low resource"). Classification into a small fixed label set is exactly what a model this size is good at.
- **Firefox first, and simpler than Chrome for this specific project.** Firefox's Manifest V3 background context is a non-persistent **event page**, not a Chrome-style service worker — and event pages retain DOM access. That means WebGPU should be usable directly in the background script, with no offscreen-document workaround needed (the kind Chrome requires). This is an assumption to verify before building on top of it — see Step 0.
- **WXT** (Vite + TypeScript, built for cross-browser extensions) is still the recommended foundation even though we're Firefox-only for now — it costs nothing today and keeps a Safari/Chrome port cheap whenever you're ready for that, without a rewrite.
- Safari and Chrome are intentionally out of scope for this document. When you're ready to pick either back up, the core logic below (regex classifiers, action mapping, prompt template) carries over unchanged — only the background-context wiring and packaging differ per browser, and that's a smaller follow-up plan, not a restart.

---

## 2. Step 0 — Verify the core assumption (before writing any real feature code)

Everything above hinges on WebGPU actually being reachable from Firefox's background script. Confirm it first:

1. `npx wxt@latest init` → minimal vanilla template.
2. In the background entrypoint, log capability:
   ```ts
   console.log('WebGPU available:', 'gpu' in navigator);
   ```
3. `wxt build -b firefox`, load via `about:debugging` → "This Firefox" → "Load Temporary Add-on," or use `web-ext run`.
4. Check the background script's console output (accessible via the same `about:debugging` page).

If this comes back true, proceed exactly as planned below. If it doesn't, the fallback is to run WebGPU from a dedicated hidden extension page instead of the background script directly, and adjust Phase 3 accordingly. Don't skip this step.

---

## 3. Phased build plan

### Phase 1 — Scaffolding
- `npx wxt@latest init match-drop` with your preferred UI framework (or vanilla TS).
- Shared, browser-agnostic logic lives in its own folder from day one — `lib/classifiers.ts` (regex), `lib/actions.ts` (action mapping), `lib/prompt.ts` (classification prompt template) — so it's ready to reuse unchanged whenever a Safari or Chrome port happens later.
- `wxt.config.ts` — set the extension name and description:
  ```ts
  export default defineConfig({
    manifest: {
      name: 'Match Drop',
      description: 'Classifies pasted text and offers a one-click action, using local WebGPU AI as a fallback.',
    },
  });
  ```

### Phase 2 — Deterministic core (zero AI)
- Build and fully test the regex-classification path end to end: paste box → URL/email/phone/etc. detection → matching action button.
- Ship this as a working standalone tool before touching the model — validates the UX independent of anything AI-related.

### Phase 3 — WebLLM engine, directly in the background script
Since Firefox's background context has DOM access (confirmed in Step 0), there's no offscreen document needed — the engine just lives in the background entrypoint:

```ts
// entrypoints/background.ts
import { CreateMLCEngine, type MLCEngine } from '@mlc-ai/web-llm';

let engineReady: Promise<MLCEngine> | null = null;

function getEngine() {
  if (!engineReady) {
    engineReady = CreateMLCEngine('Qwen2.5-0.5B-Instruct-q4f16_1-MLC', {
      initProgressCallback: (p) =>
        console.log(`Loading model: ${(p.progress * 100).toFixed(0)}%`)
    });
  }
  return engineReady;
}

// Warm it as soon as the browser starts, not on first request
browser.runtime.onStartup.addListener(() => { getEngine(); });
browser.runtime.onInstalled.addListener(() => { getEngine(); });
```

### Phase 4 — Classification prompt + validation
Regex runs first; only ambiguous text reaches the model. Constrain output to a fixed label set via JSON mode, and validate before trusting it:

```ts
browser.runtime.onMessage.addListener(async (msg) => {
  if (msg.type !== 'CLASSIFY_TEXT') return;

  const regexResult = classifyWithRegex(msg.text);
  if (regexResult) return { category: regexResult, source: 'regex' };

  const eng = await getEngine();
  const result = await eng.chat.completions.create({
    messages: [
      {
        role: 'system',
        content:
          'Classify the text into exactly one category: code, todo, quote, question, note. ' +
          'Respond with JSON only: {"category": "..."}'
      },
      // add 2-3 few-shot examples here for reliability
      { role: 'user', content: msg.text }
    ],
    response_format: { type: 'json_object' }
  });

  const parsed = JSON.parse(result.choices[0].message.content ?? '{}');
  const valid = ['code', 'todo', 'quote', 'question', 'note'];
  return { category: valid.includes(parsed.category) ? parsed.category : 'note', source: 'ai' };
});
```

### Phase 5 — Manual override + polish
- One-tap recategorize control in the UI — absorbs any misclassification without it feeling like a bug.
- Icons, extension metadata, and a graceful message if Step 0's capability check ever comes back negative on a given machine (regex-only mode).

### Phase 6 — Firefox packaging
- `wxt zip -b firefox` — WXT also generates the `sources.zip` Mozilla requires for review alongside the built extension.
- Submit to Firefox Add-ons (AMO) when ready, or just `web-ext run` locally for personal use.

---

## 4. Later (not in scope right now)

Once Firefox is shipped and working, Safari and Chrome are follow-on ports, not rewrites:

- **Safari**: `wxt build -b safari` → `xcrun safari-web-extension-converter` → Xcode signing/distribution. Needs an Apple Developer account for TestFlight/App Store.
- **Chrome**: the one platform needing the offscreen-document workaround, since its background context is a true service worker with no DOM access — the `getEngine()` code from Phase 3 moves into a separate `offscreen.ts`, and the background script becomes a router that creates/messages it.

Worth revisiting this section when you're ready to pick either up — happy to expand it back out into full phased plans at that point.