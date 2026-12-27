<script lang="ts">
  import { onMount } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { createDockview, themeAbyssSpaced, type DockviewApi, type SerializedDockview } from 'dockview-core';
  // dockview-core 8.11.1 ships no stylesheet; the same-version `dockview` package does.
  // Keep both pinned to one version.
  import 'dockview/dist/styles/dockview.css';
  import type { Api } from '#lib/api/client.ts';
  import { ChartStore, type Security } from '#lib/charts/store.svelte.ts';
  import { CompareStore } from '#lib/compare/store.svelte.ts';
  import { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { createPanel, PANELS, type PanelName } from './panels';

  // Bump when the saved layout shape changes; the backend refuses other versions.
  const LAYOUT_VERSION = 1;
  const WORKSPACE_ID = 'default';

  let { api, onstatus }: { api: Api; onstatus: (s: string) => void } = $props();
  let host: HTMLDivElement;
  let show = $state<(name: PanelName) => void>();
  let visible = $state.raw<string[]>([]); // panels not behind another tab
  let active = $state<string>();
  const phone = new MediaQuery('(width < 40rem)');
  const NAMES = Object.keys(PANELS) as PanelName[];

  function defaultLayout(dv: DockviewApi) {
    dv.clear();
    dv.addPanel({ id: 'watchlist', component: 'watchlist', title: PANELS.watchlist.title });
    dv.addPanel({ id: 'chart', component: 'chart', title: PANELS.chart.title, position: { referencePanel: 'watchlist', direction: 'right' } });
    dv.getPanel('watchlist')?.api.setSize({ width: Math.max(phone.current ? 0 : 280, Math.min(340, host.clientWidth * 0.26)) });
    dv.addPanel({ id: 'compare', component: 'compare', title: PANELS.compare.title, position: { referencePanel: 'chart', direction: 'within' } });
    dv.addPanel({ id: 'holdings', component: 'holdings', title: PANELS.holdings.title, position: { referencePanel: 'chart', direction: 'within' } });
    dv.addPanel({ id: 'classification', component: 'classification', title: PANELS.classification.title, position: { referencePanel: 'holdings', direction: 'within' } });
    dv.getPanel('chart')?.api.setActive();
  }

  onMount(() => {
    const store = new PortfolioStore(api);
    const chart = new ChartStore(api);
    const compare = new CompareStore(api);
    // Layouts saved before a panel existed do not contain it, so opening adds it when missing.
    const open = (name: PanelName) => {
      // It joins the wide panels as a tab; the watchlist is a column of its own.
      const beside = NAMES.find((n) => n !== 'watchlist' && dv.getPanel(n));
      const place =
        name === 'watchlist'
          ? { position: { direction: 'left' as const }, initialWidth: 340 }
          : { position: beside ? { referencePanel: beside, direction: 'within' as const } : { direction: 'right' as const } };
      const panel = dv.getPanel(name) ?? dv.addPanel({ id: name, component: name, title: PANELS[name].title, ...place });
      panel.api.setActive();
      return panel;
    };
    const showChart = (s: Security) => {
      const panel = open('chart');
      chart.width = phone.current ? host.clientWidth : panel.api.width || chart.width;
      chart.select(s);
      remember();
    };
    // What is on the chart, and how, is saved with the layout.
    const remember = () => {
      dv.getPanel('chart')?.api.updateParameters({ ...chart.security, settings: chart.settings });
      scheduleSave();
    };
    chart.onsettings = remember;
    compare.onchange = () => {
      dv.getPanel('compare')?.api.updateParameters({ ...compare.choice });
      scheduleSave();
    };
    const toggleMaximized = () => {
      const panel = dv.getPanel('chart');
      if (panel?.api.isMaximized()) panel.api.exitMaximized();
      else panel?.api.maximize();
    };
    // The space between groups is CSS (app.css): with dockview's own `gap`, every restore narrows a group by a few pixels.
    const dv: DockviewApi = createDockview(host, { theme: { ...themeAbyssSpaced, gap: 0 }, createComponent: (o) => createPanel(o.name, { api, store, chart, compare, open, showChart, toggleMaximized }) });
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
    const look = () => {
      active = dv.activePanel?.id;
      visible = dv.panels.filter((p) => p.api.isVisible).map((p) => p.id);
    };
    const subs = [
      dv.onDidMaximizedGroupChange(() => (chart.maximized = !!dv.getPanel('chart')?.api.isMaximized())),
      dv.onDidLayoutChange(scheduleSave), dv.onDidLayoutChange(look), dv.onDidActivePanelChange(look)];
    show = open;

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
      for (const s of subs) s.dispose();
      dv.dispose();
    };
  });
</script>

<div class="flex h-full max-sm:flex-col-reverse">
  <!-- Opens a panel or brings it forward; the only way back to one whose tab was closed. -->
  <nav aria-label="패널 열기" class="flex w-[72px] shrink-0 flex-col gap-1 overflow-y-auto px-2 pt-1 max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto max-sm:py-1">
    {#each NAMES as name (name)}
      {const on = $derived(phone.current ? name === active : visible.includes(name))}
      <button
        class="relative flex min-h-14 shrink-0 flex-col items-center justify-center gap-1 rounded-[10px] text-[11px] font-medium transition-colors duration-[120ms] max-sm:min-w-13 max-sm:flex-1 {on
          ? 'bg-accent/10 text-accent ring-1 ring-accent/15 ring-inset'
          : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'}"
        aria-current={on ? 'true' : undefined}
        onclick={() => show?.(name)}><Icon name={name} size={20} />{PANELS[name].title.split(' ')[0]}</button
      >
    {/each}
  </nav>
  <div bind:this={host} class="dock min-h-0 min-w-0 flex-1 pb-1 sm:pr-1" data-testid="workspace"></div>
</div>
