import { defineBackground } from '#imports';
import { browser } from 'wxt/browser';
import { CreateMLCEngine, type MLCEngine } from '@mlc-ai/web-llm';
import { classifyWithRegex, type Category } from '@/lib/classifiers';
import { buildMessages, parseModelResponse } from '@/lib/prompt';
import { loadHistory, saveHistory } from '@/lib/historyStore';

const MODEL_ID = 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC';

export interface ClassifyResponse {
  category: Category;
  source: 'regex' | 'ai' | 'fallback';
}

export interface StatusResponse {
  webgpu: boolean;
  engine: 'idle' | 'loading' | 'ready' | 'error';
  progress: number;
  error?: string;
}

export default defineBackground(() => {
  // Step 0: Firefox's MV3 background is an event page with DOM access, so
  // WebGPU should be reachable right here — no offscreen document needed.
  console.log('[Match Drop] WebGPU available:', 'gpu' in navigator);

  let webgpuOk: Promise<boolean> | null = null;
  let engineReady: Promise<MLCEngine> | null = null;
  let engineState: StatusResponse['engine'] = 'idle';
  let loadProgress = 0;
  let engineError: string | undefined;

  function checkWebGpu(): Promise<boolean> {
    if (!webgpuOk) {
      webgpuOk = (async () => {
        if (!('gpu' in navigator)) return false;
        try {
          const gpu = (navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
          const adapter = await gpu?.requestAdapter();
          console.log('[Match Drop] WebGPU adapter:', adapter != null);
          return adapter != null;
        } catch {
          return false;
        }
      })();
    }
    return webgpuOk;
  }

  // Firefox suspends idle MV3 event pages after ~30s, which would kill the
  // model download mid-flight. Pinging a trivial extension API resets the
  // idle timer while the engine loads.
  let keepAlive: ReturnType<typeof setInterval> | undefined;
  function startKeepAlive() {
    keepAlive ??= setInterval(() => {
      browser.runtime.getPlatformInfo().catch(() => {});
    }, 20_000);
  }
  function stopKeepAlive() {
    clearInterval(keepAlive);
    keepAlive = undefined;
  }

  function getEngine(): Promise<MLCEngine> {
    if (!engineReady) {
      engineState = 'loading';
      startKeepAlive();
      engineReady = CreateMLCEngine(MODEL_ID, {
        initProgressCallback: (p) => {
          loadProgress = p.progress;
          console.log(`[Match Drop] Loading model: ${(p.progress * 100).toFixed(0)}%`);
        },
      })
        .then(async (engine) => {
          // Smoke-test one tiny generation so GPU pipeline failures surface
          // here as 'error' instead of on the user's first classification.
          await engine.chat.completions.create({
            messages: [{ role: 'user', content: 'hi' }],
            max_tokens: 1,
          });
          console.log('[Match Drop] Engine ready (smoke test passed)');
          engineState = 'ready';
          loadProgress = 1;
          stopKeepAlive();
          return engine;
        })
        .catch((err) => {
          console.error('[Match Drop] Engine load failed:', err);
          engineState = 'error';
          engineError = err instanceof Error ? err.message : String(err);
          engineReady = null; // allow retry on next request
          stopKeepAlive();
          throw err;
        });
    }
    return engineReady;
  }

  // Warm the engine on every background start, not on first request. The
  // event page restarts whenever Firefox wakes it (alarms, messages), and
  // onStartup/onInstalled don't fire then — so warm at the top level.
  async function warmUp() {
    if (await checkWebGpu()) getEngine().catch(() => {});
  }
  warmUp();

  // History entries expire 30 minutes after storage. Expired entries are
  // filtered on every read, but this alarm also physically removes them
  // while the popup stays closed.
  browser.alarms.create('purge-history', { periodInMinutes: 5 });
  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name !== 'purge-history') return;
    await saveHistory(await loadHistory()); // loadHistory drops expired entries
  });

  async function classify(text: string): Promise<ClassifyResponse> {
    const regexResult = classifyWithRegex(text);
    if (regexResult) return { category: regexResult, source: 'regex' };

    // Ambiguous text: hand off to the local model, if this machine can run it.
    if (!(await checkWebGpu())) return { category: 'note', source: 'fallback' };

    try {
      const eng = await getEngine();
      const result = await eng.chat.completions.create({
        // Cap prompt size; huge clipboard payloads don't classify better.
        messages: buildMessages(text.slice(0, 2000)),
        response_format: { type: 'json_object' },
        temperature: 0,
        max_tokens: 24,
      });
      const category = parseModelResponse(result.choices[0]?.message?.content);
      return { category, source: 'ai' };
    } catch (err) {
      console.error('[Match Drop] Model classification failed:', err);
      return { category: 'note', source: 'fallback' };
    }
  }

  browser.runtime.onMessage.addListener((msg: unknown) => {
    const m = msg as { type?: string; text?: string };
    if (m?.type === 'CLASSIFY_TEXT' && typeof m.text === 'string') {
      return classify(m.text);
    }
    if (m?.type === 'GET_STATUS') {
      return (async (): Promise<StatusResponse> => ({
        webgpu: await checkWebGpu(),
        engine: engineState,
        progress: loadProgress,
        error: engineError,
      }))();
    }
  });
});
