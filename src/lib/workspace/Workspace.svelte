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
  import { WatchlistStore } from '#lib/watchlist/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { createPanel, PANELS, type PanelName } from './panels';

  // Bump when the saved layout shape changes; the backend refuses other versions.
  const LAYOUT_VERSION = 1;
  const WORKSPACE_ID = 'default';

  let { api, tabHost, onstatus }: { api: Api; tabHost?: HTMLDivElement; onstatus: (s: string) => void } = $props();
  let host: HTMLDivElement;
  let dock = $state.raw<DockviewApi>();
  let toggle = $state<(name: PanelName, on: boolean) => void>();
  let visible = $state.raw<string[]>([]); // panels not behind another tab
  let active = $state<string>();
  const phone = new MediaQuery('(width < 40rem)');
  const NAMES = Object.keys(PANELS) as PanelName[];

  let hint = $state.raw<{ name: PanelName; x: number; y: number } | null>(null);

  // Keep the label outside the scrolling rail, including when it runs along the bottom.
  function label(name: PanelName, button: HTMLButtonElement) {
    const { left, top, width, height } = button.getBoundingClientRect();
    hint = phone.current
      ? { name, x: Math.max(52, Math.min(innerWidth - 52, left + width / 2)), y: top - 8 }
      : { name, x: left + width + 8, y: top + height / 2 };
  }

  function defaultLayout(dv: DockviewApi) {
    dv.clear();
    dv.addPanel({ id: 'watchlist', component: 'watchlist', title: PANELS.watchlist.title });
    dv.addPanel({ id: 'chart', component: 'chart', title: PANELS.chart.title, position: { referencePanel: 'watchlist', direction: 'right' } });
    dv.getPanel('watchlist')?.api.setSize({ width: Math.max(phone.current ? 0 : 280, Math.min(340, host.clientWidth * 0.26)) });
    dv.addPanel({ id: 'compare', component: 'compare', title: PANELS.compare.title, position: { referencePanel: 'chart', direction: 'within' } });
    dv.addPanel({ id: 'holdings', component: 'holdings', title: PANELS.holdings.title, position: { referencePanel: 'chart', direction: 'within' } });
    dv.addPanel({ id: 'classification', component: 'classification', title: PANELS.classification.title, position: { referencePanel: 'holdings', direction: 'within' } });
    dv.addPanel({ id: 'today', component: 'today', title: PANELS.today.title, position: { referencePanel: 'chart', direction: 'within', index: 0 } });
    dv.getPanel('today')?.api.setActive();
  }

  // Keep Dockview's tab nodes, including their focus, drag and close handlers.
  // Only docked groups share the top bar. Floating windows keep their own title bars.
  $effect(() => {
    const dv = dock;
    const target = tabHost;
    if (!dv || !target || phone.current) return;
    const strips = new Map<HTMLElement, { home: HTMLElement; slot: HTMLElement; list: HTMLElement }>();
    const reveal = (list: Element) => {
      const tab = list.querySelector<HTMLElement>('.dv-active-tab');
      if (tab && list.clientWidth && list.scrollWidth > list.clientWidth) {
        tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    const resize = new ResizeObserver((entries) => entries.forEach(({ target }) => reveal(target)));
    function restore(strip: HTMLElement) {
      const entry = strips.get(strip)!;
      resize.unobserve(entry.list);
      entry.home.prepend(strip);
      entry.slot.remove();
      strips.delete(strip);
    }
    const sync = () => {
      const current = new Set<HTMLElement>();
      // Match the visual order, including when a new column opens on the left.
      const groups = dv.groups.filter((g) => g.api.location.type === 'grid' && !g.header.hidden);
      groups.sort((a, b) => a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
      for (const group of groups) {
        const list = group.model.tabsListElement;
        const strip = list.closest<HTMLElement>('.dv-tabs-and-actions-container');
        if (!strip?.parentElement) continue;
        current.add(strip);
        if (!strips.has(strip)) {
          const slot = document.createElement('div');
          slot.className = 'workspace-tabset';
          strips.set(strip, { home: strip.parentElement, slot, list });
          slot.append(strip);
          resize.observe(list);
        }
        const { slot } = strips.get(strip)!;
        const next = target.children.item(current.size - 1);
        if (slot !== next) target.insertBefore(slot, next);
        slot.classList.toggle('is-current', group === dv.activeGroup);
      }
      for (const strip of strips.keys()) if (!current.has(strip)) restore(strip);
    };
    sync();
    const layout = dv.onDidLayoutChange(sync);
    const activeGroup = dv.onDidActiveGroupChange(sync);
    const panel = dv.onDidActivePanelChange(() => {
      if (dv.activeGroup) reveal(dv.activeGroup.model.tabsListElement);
    });
    return () => {
      layout.dispose();
      activeGroup.dispose();
      panel.dispose();
      resize.disconnect();
      for (const strip of strips.keys()) restore(strip);
    };
  });

  onMount(() => {
    const store = new PortfolioStore(api);
    const chart = new ChartStore(api);
    const watchlist = new WatchlistStore(api);
    const compare = new CompareStore(api);
    let watchWidth = 340;
    // Layouts saved before a panel existed do not contain it, so opening adds it when missing.
    const open = (name: PanelName) => {
      // It joins the wide panels as a tab; the watchlist is a column of its own.
      const beside = NAMES.find((n) => n !== 'watchlist' && dv.getPanel(n));
      const place =
        name === 'watchlist'
          ? { position: { direction: 'left' as const }, initialWidth: watchWidth }
          : { position: beside ? { referencePanel: beside, direction: 'within' as const } : { direction: 'right' as const } };
      const params = name === 'chart' ? { ...chart.security, settings: chart.settings } : name === 'compare' ? { ...compare.choice } : undefined;
      const panel = dv.getPanel(name) ?? dv.addPanel({ id: name, component: name, title: PANELS[name].title, params, ...place });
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
    const dv: DockviewApi = createDockview(host, { theme: { ...themeAbyssSpaced, gap: 0 }, createComponent: (o) => createPanel(o.name, { api, store, chart, watchlist, compare, open, showChart, toggleMaximized }) });
    dock = dv;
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
    // Only the navigation buttons toggle. Opening a chart from a security always shows it.
    toggle = (name, on) => {
      const panel = dv.getPanel(name);
      if (on && panel) {
        if (name === 'watchlist' && !phone.current && dv.groups.length > 1) watchWidth = panel.api.group.api.width;
        panel.api.close();
      } else open(name);
    };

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

<svelte:window onresize={() => (hint = null)} onkeydown={(e) => { if (e.key === 'Escape') hint = null; }} />

<div class="flex h-full max-sm:flex-col-reverse">
  <!-- Toggles each visible panel; the only way back to one whose tab was closed. -->
  <nav aria-label="패널 열기" class="flex w-12 shrink-0 flex-col gap-1 overflow-y-auto rounded-xl bg-surface p-1 [scrollbar-width:none] sm:my-1 sm:bg-background max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto max-sm:gap-0" onscroll={() => (hint = null)}>
    {#each NAMES as name (name)}
      {#if name === 'holdings' || name === 'agent'}
        <span class="mx-2 my-1 h-px shrink-0 bg-border max-sm:hidden" aria-hidden="true"></span>
      {/if}
      {const on = $derived(phone.current ? name === active : visible.includes(name))}
      <button
        class="flex h-10 shrink-0 items-center justify-center rounded-[11px] transition-colors duration-[120ms] max-sm:min-w-10 max-sm:flex-1 {on
          ? 'bg-selected text-accent'
          : 'text-muted-foreground/85 hover:bg-muted sm:hover:bg-selected/60 hover:text-foreground'}"
        aria-label={PANELS[name].title}
        aria-current={on ? 'true' : undefined}
        onpointerenter={(e) => e.pointerType !== 'touch' && label(name, e.currentTarget)}
        onpointerleave={() => (hint = null)}
        onfocus={(e) => e.currentTarget.matches(':focus-visible') && label(name, e.currentTarget)}
        onblur={() => (hint = null)}
        onclick={() => { hint = null; toggle?.(name, on); }}><Icon name={name} size={19} class={name === 'watchlist' && on ? 'fill-current' : ''} /></button
      >
    {/each}
  </nav>
  {#if hint}
    <span role="tooltip" class="pointer-events-none fixed z-50 -translate-y-1/2 rounded-md bg-foreground px-2 py-1 text-xs whitespace-nowrap text-surface shadow-sm max-sm:-translate-x-1/2 max-sm:-translate-y-full"
      style:left="{hint.x}px" style:top="{hint.y}px">{PANELS[hint.name].title}</span>
  {/if}
  <div bind:this={host} class="dock min-h-0 min-w-0 flex-1 pb-1 sm:pr-1" data-testid="workspace"></div>
</div>
