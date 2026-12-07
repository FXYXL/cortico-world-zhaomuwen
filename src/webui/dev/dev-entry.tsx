/**
 * 本地开发预览壳：直接代理 127.0.0.1:17789 的猫猫实例接口，实现热更新调试。
 */
import bundle from '../entry';
import type { Disposable, WebUiPanelContext } from '../api/types';

const slot = document.getElementById('dev-slot')!;
const btnLife = document.getElementById('btn-life')!;
const btnSettings = document.getElementById('btn-settings')!;

let currentCleanup: (() => void) | null = null;

function createDevContext(panelId: 'life' | 'settings'): { ctx: WebUiPanelContext; cleanup: () => void } {
  const controller = new AbortController();
  const owned: Disposable[] = [];

  const ctx: WebUiPanelContext = {
    pageId: 'world:chaomuwen-xishuwen',
    panelId,
    language: 'zh-CN',
    root: slot,
    signal: controller.signal,
    async invoke<T>(method: string, args: unknown[] = []): Promise<T> {
      const resp = await fetch(
        `/api/webui/providers/world%3Achaomuwen-xishuwen/panels/${panelId}/${method}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ args }),
          signal: controller.signal,
        },
      );
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(text || `HTTP ${resp.status}`);
      }
      return resp.json() as Promise<T>;
    },
    own<T extends Disposable>(d: T): T {
      owned.push(d);
      return d;
    },
    memo: {
      get<T>(key: string, fallback: T): T {
        try {
          const raw = window.localStorage.getItem(`dev:${panelId}:${key}`);
          return raw === null ? fallback : (JSON.parse(raw) as T);
        } catch {
          return fallback;
        }
      },
      set(key: string, value: unknown) {
        try {
          window.localStorage.setItem(`dev:${panelId}:${key}`, JSON.stringify(value));
        } catch {
          // 忽略
        }
      },
    },
    ui: {
      toast(text) {
        console.info('[dev toast]', text);
        return { dispose: () => {} };
      },
      async confirm(opts) {
        return window.confirm(`${opts.title}\n${opts.body || ''}`);
      },
    },
    async refresh() {},
  };

  return {
    ctx,
    cleanup: () => {
      controller.abort();
      for (const item of owned) item.dispose();
      slot.replaceChildren();
    },
  };
}

async function mountPanel(panelId: 'life' | 'settings') {
  currentCleanup?.();
  btnLife.classList.toggle('active', panelId === 'life');
  btnSettings.classList.toggle('active', panelId === 'settings');
  const { ctx, cleanup } = createDevContext(panelId);
  currentCleanup = cleanup;
  await bundle.panels[panelId].mount(ctx);
}

btnLife.addEventListener('click', () => void mountPanel('life'));
btnSettings.addEventListener('click', () => void mountPanel('settings'));

void mountPanel('life');
