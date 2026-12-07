/**
 * Coopanion WebUI 浏览器端入口。
 * 导出 { panels: { life, settings } }，由宿主挂载并自动管理卸载与清理。
 */
import './theme/tokens.css';
import './theme/base.css';

import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PanelHostContext } from './api/client';
import type { WebUiClientBundle, WebUiPanelContext } from './api/types';
import { SettingsView } from './features/settings/SettingsView';
import { WorkspaceShell } from './shell/WorkspaceShell';

function mountReactPanel(
  ctx: WebUiPanelContext,
  Component: (props: { ctx: WebUiPanelContext }) => ReturnType<typeof createElement>,
) {
  const container = ctx.root.ownerDocument.createElement('div');
  container.className = 'cw-mount-host';
  ctx.root.replaceChildren(container);

  const root: Root = createRoot(container);
  root.render(
    createElement(
      PanelHostContext.Provider,
      { value: ctx },
      createElement(Component, { ctx }),
    ),
  );

  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    root.unmount();
  };

  ctx.own({ dispose });
  return { dispose };
}

const bundle: WebUiClientBundle = {
  panels: {
    life: {
      mount: (ctx) => mountReactPanel(ctx, WorkspaceShell),
    },
    settings: {
      mount: (ctx) => mountReactPanel(ctx, SettingsView),
    },
  },
};

export default bundle;
