# Match Drop

A Firefox extension that classifies whatever is on your clipboard — URL,
email, phone number, code, todo, quote, question, note — and offers a
one-click relevant action. Open the popup and it reads the clipboard,
classifies it, and shows what it found; if that isn't the copy you meant,
double-click the field (or press Ctrl/Cmd+V) to re-read the clipboard. Everything runs client-side: deterministic rules handle the obvious
cases, and a small local AI model (Qwen2.5-0.5B-Instruct via WebGPU/WebLLM)
handles the ambiguous ones. No backend, no data leaving the device.

## How it works

1. **Regex first.** URLs, emails, and phone numbers are matched instantly with
   pattern rules (`lib/classifiers.ts`) — zero latency, zero hallucination.
2. **AI second.** Anything ambiguous goes to a Qwen2.5-0.5B model running in
   the background script via [WebLLM](https://github.com/mlc-ai/web-llm) on
   WebGPU. Output is constrained to JSON and validated against a fixed label
   set (`lib/prompt.ts`); anything invalid falls back to `note`.
3. **One-click action.** Each category maps to an action (`lib/actions.ts`):
   open link, compose email, call, copy as code block / todo / blockquote,
   search the web, copy note. A recategorize control absorbs any
   misclassification.
4. **30-minute history.** Every capture is stored pre-categorized
   (`lib/history.ts`, `browser.storage.local`) and shown in the popup;
   entries auto-delete 30 minutes after storage (re-copying restarts the
   timer). A background alarm purges expired entries every 5 minutes even
   while the popup is closed. Click a history row to bring it back —
   already categorized, no re-classification.

If WebGPU is unavailable, the extension degrades gracefully to
pattern-matching-only mode.

## Development

```sh
npm install
npm run dev        # launch Firefox with the extension via web-ext
npm test           # vitest suite for the deterministic core
npm run compile    # typecheck
npm run build      # production build → .output/firefox-mv3
npm run zip        # AMO-ready zip + sources.zip
```

The model (~350 MB download, ~945 MB VRAM) is fetched from Hugging Face on
first load and cached by the browser. The background script warms it on
browser startup.

### Firefox WebGPU limit workaround (July 2026)

WebGPU *is* reachable from the Firefox MV3 background event page (verified —
no offscreen-document workaround needed), and `requestAdapter()` succeeds.
However, Firefox currently caps the adapter's
`maxStorageBuffersPerShaderStage` at the spec-default **8**, while WebLLM's
TVM runtime hard-requires **10** and refuses to initialize:

> Cannot initialize runtime because of requested
> maxStorageBuffersPerShaderStage exceeds limit. requested=10, limit=8.

A build-time patch in `wxt.config.ts`
(`patch-webllm-storage-buffer-limit`) rewrites that requirement to
`Math.min(10, adapter limit)` so the device is requested within what Firefox
offers. **Confirmed working**: Qwen2.5-0.5B's kernels fit in 8 storage
buffers — the engine loads and generates on Firefox with this patch. The
event page is also kept alive (20s `getPlatformInfo` pings) while the model
downloads, since Firefox otherwise suspends idle background pages after ~30s
and kills the download; warm-up runs on every background start because
`onStartup`/`onInstalled` don't re-fire on event-page wakeups. A smoke-test generation runs right after engine load, so if a GPU
kernel ever genuinely needs more than 8 storage buffers the engine reports
'error' and the extension degrades to pattern-matching-only mode (the popup
explains, and Recategorize covers the AI categories). The patch asserts on
the exact upstream source line and fails the build loudly if a web-llm
update changes it. Upstream context:
[gpuweb#4235](https://github.com/gpuweb/gpuweb/issues/4235).

## Layout

- `entrypoints/background.ts` — WebLLM engine + classification message handler
- `entrypoints/popup/` — clipboard display + action UI
- `lib/` — browser-agnostic core (classifiers, actions, prompt) reused as-is
  for future Safari/Chrome ports
- `scripts/gen-icons.mjs` — regenerates `public/icon/*.png`
