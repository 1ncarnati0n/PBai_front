<script lang="ts">
  import { onMount } from 'svelte';
  import { createDockview, themeDark, type DockviewApi, type SerializedDockview } from 'dockview-core';
  // dockview-core 8.11.1 ships no stylesheet; the same-version `dockview` package does.
  // Keep both pinned to one version.
  import 'dockview/dist/styles/dockview.css';
  import type { Api } from '#lib/api/client.ts';
  import { ChartStore, type Security } from '#lib/charts/store.svelte.ts';
  import { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import { createPanel, PANELS, type PanelName } from './panels';

  // Bump when the saved layout shape changes; the backend refuses other versions.
  const LAYOUT_VERSION = 1;
  const WORKSPACE_ID = 'default';

  let { api, onstatus }: { api: Api; onstatus: (s: string) => void } = $props();
  let host: HTMLDivElement;

  function defaultLayout(dv: DockviewApi) {
    dv.clear();
    dv.addPanel({ id: 'watchlist', component: 'watchlist', title: PANELS.watchlist.title });
    dv.addPanel({ id: 'chart', component: 'chart', title: PANELS.chart.title, position: { referencePanel: 'watchlist', direction: 'right' } });
    dv.addPanel({ id: 'holdings', component: 'holdings', title: PANELS.holdings.title, position: { referencePanel: 'chart', direction: 'within' } });
    dv.addPanel({ id: 'classification', component: 'classification', title: PANELS.classification.title, position: { referencePanel: 'holdings', direction: 'within' } });
    dv.getPanel('chart')?.api.setActive();
  }

  onMount(() => {
    const store = new PortfolioStore(api);
    const chart = new ChartStore(api);
    // Layouts saved before a panel existed do not contain it, so opening adds it when missing.
    const open = (name: PanelName) => {
      const panel = dv.getPanel(name) ?? dv.addPanel({ id: name, component: name, title: PANELS[name].title });
      panel.api.setActive();
      return panel;
    };
    const showChart = (s: Security) => {
      chart.select(s);
      open('chart').api.updateParameters(s); // saved with the layout
      scheduleSave();
    };
    const dv: DockviewApi = createDockview(host, { theme: themeDark, createComponent: (o) => createPanel(o.name, { api, store, chart, open, showChart }) });
    // Never save before the saved layout has been read: a failed load must not
    // overwrite the user's layout with the default one.
    let canSave = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function save() {
      onstatus('저장 중');
      const { error } = await api.PUT('/api/v1/workspaces/{id}', {
        params: { path: { id: WORKSPACE_ID } },
        body: { schemaVersion: LAYOUT_VERSION, layout: dv.toJSON() as unknown as Record<string, unknown> }
      });
      onstatus(error ? `저장 실패: ${error.detail ?? error.title}` : '저장됨');
    }

    function scheduleSave() {
      if (!canSave) return;
      clearTimeout(timer);
      timer = setTimeout(save, 500);
    }
    const sub = dv.onDidLayoutChange(scheduleSave);

    (async () => {
      try {
        const { data, response } = await api.GET('/api/v1/workspaces/{id}', { params: { path: { id: WORKSPACE_ID } } });
        if (data && data.schemaVersion === LAYOUT_VERSION) {
          dv.fromJSON(data.layout as unknown as SerializedDockview);
          onstatus('레이아웃 복원됨');
        } else if (response.status === 404 || data) {
          defaultLayout(dv); // nothing saved yet, or saved by an incompatible build
          onstatus('기본 레이아웃');
        } else {
          defaultLayout(dv);
          onstatus(`레이아웃을 읽지 못함 (${response.status}) · 저장 안 함`);
          return;
        }
        canSave = true;
      } catch {
        defaultLayout(dv);
        onstatus('레이아웃을 읽지 못함 · 저장 안 함');
      }
    })();

    return () => {
      clearTimeout(timer);
      sub.dispose();
      dv.dispose();
    };
  });
</script>

<div bind:this={host} class="h-full w-full" data-testid="workspace"></div>
