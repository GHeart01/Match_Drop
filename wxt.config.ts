import { defineConfig } from 'wxt';

export default defineConfig({
  manifestVersion: 3,
  vite: () => ({
    plugins: [
      {
        // WebLLM's TVM runtime hard-requires 10 storage buffers per shader
        // stage, but Firefox's adapter reports the WebGPU spec default of 8.
        // Request only what the adapter offers instead of failing outright —
        // if a kernel genuinely needs more than 8, pipeline creation will
        // still error and the extension falls back to regex-only mode.
        name: 'patch-webllm-storage-buffer-limit',
        transform(code: string, id: string) {
          if (!id.includes('@mlc-ai/web-llm')) return null;
          const original = 'const requiredMaxStorageBuffersPerShaderStage = 10;';
          if (!code.includes(original)) {
            throw new Error(
              '[patch-webllm] expected storage-buffer requirement not found — web-llm update may have changed the code; re-check the patch',
            );
          }
          return code.replace(
            original,
            'const requiredMaxStorageBuffersPerShaderStage = Math.min(10, adapter.limits.maxStorageBuffersPerShaderStage);',
          );
        },
      },
    ],
  }),
  manifest: {
    name: 'Match Drop',
    browser_specific_settings: {
      gecko: {
        id: 'match-drop@geraltheart',
        // Firefox requires a data-collection declaration for new extensions;
        // everything runs locally, nothing is collected.
        data_collection_permissions: { required: ['none'] },
      },
    },
    description:
      'Classifies pasted text and offers a one-click action, using local WebGPU AI as a fallback.',
    // clipboardRead: popup auto-reads the clipboard on open.
    // storage + alarms: 30-minute pre-categorized history with background expiry.
    permissions: ['clipboardRead', 'storage', 'alarms'],
    // WebLLM downloads model weights + wasm from these hosts at runtime.
    host_permissions: [
      'https://huggingface.co/*',
      'https://*.huggingface.co/*',
      'https://raw.githubusercontent.com/*',
    ],
    // 'wasm-unsafe-eval' is required for WebLLM's WebAssembly runtime.
    content_security_policy: {
      extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
    },
  },
});
