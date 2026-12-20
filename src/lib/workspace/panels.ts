import { mount, unmount } from 'svelte';
import type { IContentRenderer } from 'dockview-core';
import type { Api } from '#lib/api/client.ts';
import Holdings from '#lib/portfolio/Holdings.svelte';
import Placeholder from './Placeholder.svelte';

// Panel registry: dockview stores only the panel name in a layout, and this
// table turns a name back into a Svelte component.
export const PANELS = {
  watchlist: { title: '관심종목', note: '다음 단계에서 채운다' },
  chart: { title: '차트', note: 'lightweight-charts 자리' },
  holdings: { title: '보유', note: '' }
} as const;

export type PanelName = keyof typeof PANELS;

export function createPanel(name: string, api: Api): IContentRenderer {
  const element = document.createElement('div');
  element.style.height = '100%';
  let instance: ReturnType<typeof mount> | undefined;
  return {
    element,
    init() {
      if (name === 'holdings') {
        instance = mount(Holdings, { target: element, props: { api } });
        return;
      }
      // A layout saved by a newer build may name a panel this build lacks.
      const panel = PANELS[name as PanelName] ?? { title: name, note: '이 버전에 없는 패널' };
      instance = mount(Placeholder, { target: element, props: { title: panel.title, note: panel.note } });
    },
    dispose() {
      if (instance) unmount(instance);
    }
  };
}
