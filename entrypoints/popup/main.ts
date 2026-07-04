import { browser } from 'wxt/browser';
import { ALL_CATEGORIES, type Category } from '@/lib/classifiers';
import { ACTIONS } from '@/lib/actions';
import {
  expiresInLabel,
  recategorizeEntry,
  upsertEntry,
  type HistoryEntry,
} from '@/lib/history';
import { loadHistory, saveHistory } from '@/lib/historyStore';
import type { ClassifyResponse, StatusResponse } from '../background';

const clipText = document.getElementById('clip-text') as HTMLElement;
const clipHint = document.getElementById('clip-hint') as HTMLElement;
const result = document.getElementById('result') as HTMLElement;
const categoryChip = document.getElementById('category-chip') as HTMLElement;
const sourceBadge = document.getElementById('source-badge') as HTMLElement;
const actionBtn = document.getElementById('action-btn') as HTMLButtonElement;
const overrideChips = document.getElementById('override-chips') as HTMLElement;
const modelStatus = document.getElementById('model-status') as HTMLElement;
const notice = document.getElementById('notice') as HTMLElement;
const historySection = document.getElementById('history') as HTMLElement;
const historyList = document.getElementById('history-list') as HTMLElement;

let currentText = '';
let currentCategory: Category | null = null;
let currentEntryId: string | null = null;
let history: HistoryEntry[] = [];
let requestId = 0;

const SOURCE_LABELS: Record<HistoryEntry['source'], string> = {
  regex: 'pattern match',
  ai: 'local AI',
  fallback: 'default',
  manual: 'your pick',
};

function render(category: Category, source: HistoryEntry['source']) {
  currentCategory = category;
  categoryChip.textContent = category;
  sourceBadge.textContent = `via ${SOURCE_LABELS[source]}`;
  actionBtn.textContent = ACTIONS[category].label;
  for (const btn of overrideChips.querySelectorAll('button')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.category === category));
  }
  result.hidden = false;
}

function renderHistory() {
  historyList.replaceChildren(
    ...history.map((entry) => {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'history-item';
      btn.setAttribute('aria-current', String(entry.id === currentEntryId));
      const cat = document.createElement('span');
      cat.className = 'cat';
      cat.textContent = entry.category;
      const txt = document.createElement('span');
      txt.className = 'txt';
      txt.textContent = entry.text.replace(/\s+/g, ' ').slice(0, 120);
      const ttl = document.createElement('span');
      ttl.className = 'ttl';
      ttl.textContent = expiresInLabel(entry);
      btn.append(cat, txt, ttl);
      btn.addEventListener('click', () => selectEntry(entry));
      li.appendChild(btn);
      return li;
    }),
  );
  historySection.hidden = history.length === 0;
}

/** Shows a stored entry without reclassifying — it's already categorized. */
function selectEntry(entry: HistoryEntry) {
  requestId++; // cancel any in-flight classification
  currentText = entry.text;
  currentEntryId = entry.id;
  clipText.textContent = entry.text;
  clipText.classList.remove('empty');
  render(entry.category, entry.source);
  renderHistory();
}

async function classify(text: string) {
  const id = ++requestId;
  if (!text.trim()) {
    result.hidden = true;
    currentCategory = null;
    currentEntryId = null;
    return;
  }
  sourceBadge.textContent = 'classifying…';
  const res = (await browser.runtime.sendMessage({
    type: 'CLASSIFY_TEXT',
    text,
  })) as ClassifyResponse;
  if (id !== requestId) return; // stale response; content changed since
  render(res.category, res.source);

  // Store into the 30-minute history, pre-categorized.
  history = upsertEntry(history, { text, category: res.category, source: res.source });
  currentEntryId = history[0].id;
  renderHistory();
  await saveHistory(history);
}

function setContent(text: string) {
  currentText = text;
  currentEntryId = null;
  if (text.trim()) {
    clipText.textContent = text;
    clipText.classList.remove('empty');
  } else {
    clipText.textContent = 'Clipboard is empty';
    clipText.classList.add('empty');
  }
  classify(text);
}

async function refreshFromClipboard() {
  try {
    setContent(await navigator.clipboard.readText());
  } catch (err) {
    console.warn('[Match Drop] Clipboard read failed:', err);
    clipText.textContent = 'Could not read the clipboard';
    clipText.classList.add('empty');
    clipHint.textContent = 'Press Ctrl+V (or Cmd+V) to hand your clipboard to Match Drop';
  }
}

// Re-read the clipboard on demand — double-click the field, or Ctrl/Cmd+V
// anywhere in the popup (for when the auto-read isn't the copy you meant).
clipText.addEventListener('dblclick', refreshFromClipboard);
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
    e.preventDefault();
    refreshFromClipboard();
  }
});
// A real paste event (e.g. menu-driven) carries the text directly — no
// clipboard permission needed on this path.
document.addEventListener('paste', (e) => {
  const text = e.clipboardData?.getData('text');
  if (text != null) {
    e.preventDefault();
    setContent(text);
  }
});

actionBtn.addEventListener('click', async () => {
  if (!currentCategory) return;
  const action = ACTIONS[currentCategory];
  const payload = action.payload(currentText);
  if (action.kind === 'open') {
    try {
      await browser.tabs.create({ url: payload });
      window.close();
    } catch {
      // Some URI schemes (e.g. tel:) can be blocked — fall back to copying.
      await navigator.clipboard.writeText(payload);
      flash(actionBtn, 'Copied instead');
    }
  } else {
    await navigator.clipboard.writeText(payload);
    flash(actionBtn, 'Copied!');
  }
});

function flash(btn: HTMLButtonElement, message: string) {
  const original = btn.textContent;
  btn.textContent = message;
  setTimeout(() => {
    btn.textContent = original;
  }, 1200);
}

// Manual override: one tap to recategorize, persisted to the history entry.
for (const category of ALL_CATEGORIES) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = category;
  btn.dataset.category = category;
  btn.addEventListener('click', async () => {
    render(category, 'manual');
    if (currentEntryId) {
      history = recategorizeEntry(history, currentEntryId, category);
      renderHistory();
      await saveHistory(history);
    }
  });
  overrideChips.appendChild(btn);
}

// Model status indicator, polled while the engine loads.
async function refreshStatus() {
  try {
    const status = (await browser.runtime.sendMessage({
      type: 'GET_STATUS',
    })) as StatusResponse;
    if (!status.webgpu) {
      modelStatus.textContent = 'pattern matching only';
      notice.textContent =
        'WebGPU is unavailable on this machine, so ambiguous text defaults to “note.” Links, emails, and phone numbers still work.';
      notice.hidden = false;
      return; // no point polling further
    }
    notice.hidden = true;
    switch (status.engine) {
      case 'idle':
        modelStatus.textContent = 'AI ready to load';
        break;
      case 'loading':
        modelStatus.textContent = `loading AI… ${(status.progress * 100).toFixed(0)}%`;
        break;
      case 'ready':
        modelStatus.textContent = 'AI ready';
        break;
      case 'error':
        modelStatus.textContent = 'AI unavailable';
        notice.textContent =
          'The local AI model could not start on this machine' +
          (status.error ? ` (${status.error})` : '') +
          '. Links, emails, and phone numbers still classify instantly; use “Recategorize” for anything else.';
        notice.hidden = false;
        break;
    }
    if (status.engine === 'loading' || status.engine === 'idle') {
      setTimeout(refreshStatus, 1000);
    }
  } catch {
    modelStatus.textContent = '';
  }
}

async function init() {
  history = await loadHistory();
  renderHistory();
  await saveHistory(history); // persist the purge that loadHistory applied
  refreshFromClipboard();
  refreshStatus();
}

init();
