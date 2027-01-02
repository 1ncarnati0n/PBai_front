<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { createDockview, themeAbyssSpaced, type AddPanelPositionOptions, type DockviewApi, type SerializedDockview } from 'dockview-core';
  // dockview-core 8.11.1 ships no stylesheet; the same-version `dockview` package does.
  // Keep both pinned to one version.
  import 'dockview/dist/styles/dockview.css';
  import Corner from '#lib/agent/Corner.svelte';
  import type { Screen } from '#lib/agent/screen.ts';
  import { AgentStore } from '#lib/agent/store.svelte.ts';
  import { KINDS } from '#lib/alerts/kinds.ts';
  import type { Alert, Api } from '#lib/api/client.ts';
  import { ChartStore, type Security } from '#lib/charts/store.svelte.ts';
  import { CompareStore } from '#lib/compare/store.svelte.ts';
  import { HOLDINGS_VIEWS, OFFLINE, PortfolioStore, problemText } from '#lib/portfolio/store.svelte.ts';
  import { WatchlistStore } from '#lib/watchlist/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { Drafts } from './drafts.svelte.ts';
  import { createPanel, PANELS, type PanelName } from './panels';

  // Bump when the saved layout shape changes; the backend refuses other versions.
  const LAYOUT_VERSION = 1;
  const WORKSPACE_ID = 'default';
  // These stand in a column at the right, one above the other. It is made where the widest one is wider than this; elsewhere they are tabs.
  const ASIDE: PanelName[] = ['agent', 'learning'];
  const BESIDE = 760;
  const ASIDE_WIDTH = 400;

  let { api, tabHost, onstatus, onprinciples }: { api: Api; tabHost?: HTMLDivElement; onstatus: (s: string) => void; onprinciples: () => void } = $props();
  let host: HTMLDivElement;
  let dock = $state.raw<DockviewApi>();
  let toggle = $state<(name: PanelName, on: boolean) => void>();
  let dockAgent = $state<() => void>();
  let show = $state<(name: PanelName) => void>();
  let visible = $state.raw<PanelName[]>([]); // panels not behind another tab
  let active = $state<PanelName>();
  let restored = $state(false); // the saved layout was read, or cannot be
  let recent = $state<PanelName>(); // the last one in use that is not beside the others
  const phone = new MediaQuery('(width < 40rem)');
  const NAMES = Object.keys(PANELS) as PanelName[];
  // What dockview says to a screen reader, which is English otherwise.
  const SPOKEN = {
    panelOpened: (t: string) => `${t} 열림`,
    panelClosed: (t: string) => `${t} 닫힘`,
    groupMaximized: (t: string) => `${t} 크게 보기`,
    groupRestored: (t: string) => `${t} 원래 크기`,
    groupFloated: (t: string) => `${t} 따로 띄움`,
    groupDocked: (t: string) => `${t} 자리에 붙임`,
    closeTab: (t: string) => `${t} 닫기`
  };
  const ASK = /Mac/.test(navigator.platform) ? '⌘J' : 'Ctrl+J';

  // svelte-ignore state_referenced_locally -- another connection mounts another workspace
  const [store, chart, watchlist, compare, agent] = [new PortfolioStore(api), new ChartStore(api), new WatchlistStore(api), new CompareStore(api), new AgentStore(api)];
  const drafts = new Drafts();
  /** Whether leaving the page would lose something written. */
  const unsaved = () => store.targetDraft?.typed || drafts.strategy?.typed || [...store.noteDrafts.values()].some((n) => Object.values(n).some((v) => v.trim()));

  const shown = $derived(!phone.current ? visible : active ? [active] : []); // a phone has room for one
  const docked = $derived(shown.includes('agent'));
  // What a question is about. The lists at the side count only where they fill the screen, and lessons where no other is in view.
  const screen = $derived.by((): Screen | undefined => {
    const seen = shown.filter((n) => n !== 'agent' && (n !== 'watchlist' || shown.length === 1));
    const main = seen.filter((n) => n !== 'learning' || seen.length === 1);
    const name = main.find((n) => n === recent) ?? main[0] ?? recent; // where the agent is a tab, it covers the one it is asked about
    const code = (s: Security) => `${s.market}:${s.code}`;
    if (!name || name === 'agent') return;
    const { title } = PANELS[name];
    if (name === 'holdings') return { on: { name: store.holdingsView }, label: `${title} · ${HOLDINGS_VIEWS.find((v) => v.id === store.holdingsView)!.label}` };
    if (name === 'chart' && chart.security) return { on: { name, securities: [code(chart.security)] }, label: `${title} · ${chart.security.name}` };
    const { items } = compare.choice;
    if (name === 'compare' && items.length) {
      const { from, to } = (!compare.busy && compare.data) || {};
      return { on: { name, securities: items.map(code), from: from || undefined, to: to || undefined }, label: `${title} · ${items.length}종목` };
    }
    return { on: { name }, label: title };
  });

  /** Shows where what an alert is about can be looked into. */
  export function go(kind: Alert['kind']) {
    const { panel, view } = KINDS[kind];
    if (!panel) return onprinciples();
    if (view) store.holdingsView = view;
    show?.(panel);
  }

  /** For when it was covered: what is saved there, such as the cap, is part of what the panels show. */
  export const refresh = () => void store.readLatest();

  let hint = $state.raw<{ name: PanelName; x: number; y: number } | null>(null);

  // Keep the label outside the scrolling rail, including when it runs along the bottom.
  function label(name: PanelName, button: HTMLButtonElement) {
    const { left, top, width, height } = button.getBoundingClientRect();
    hint = phone.current
      ? { name, x: Math.max(52, Math.min(innerWidth - 52, left + width / 2)), y: top - 8 }
      : { name, x: left + width + 8, y: top + height / 2 };
  }

  const listWidth = () => Math.max(phone.current ? 0 : 280, Math.min(340, host.clientWidth * 0.26));
  function defaultLayout(dv: DockviewApi) {
    dv.clear();
    dv.addPanel({ id: 'watchlist', component: 'watchlist', title: PANELS.watchlist.title });
    dv.addPanel({ id: 'chart', component: 'chart', title: PANELS.chart.title, position: { referencePanel: 'watchlist', direction: 'right' } });
    const beside = host.clientWidth - listWidth() - ASIDE_WIDTH > BESIDE; // open from the start only where the charts stay wide
    if (beside) dv.addPanel({ id: 'agent', component: 'agent', title: PANELS.agent.title, position: { direction: 'right' } });
    dv.getPanel('watchlist')?.api.setSize({ width: listWidth() });
    if (beside) dv.getPanel('agent')?.api.setSize({ width: ASIDE_WIDTH });
    dv.addPanel({ id: 'compare', component: 'compare', title: PANELS.compare.title, position: { referencePanel: 'chart', direction: 'within' } });
    dv.addPanel({ id: 'holdings', component: 'holdings', title: PANELS.holdings.title, position: { referencePanel: 'chart', direction: 'within' } });
    dv.addPanel({ id: 'classification', component: 'classification', title: PANELS.classification.title, position: { referencePanel: 'holdings', direction: 'within' } });
    dv.addPanel({ id: 'today', component: 'today', title: PANELS.today.title, position: { referencePanel: 'chart', direction: 'within', index: 0 } });
    dv.getPanel('today')?.api.setActive();
  }

  type Group = DockviewApi['groups'][number];
  // The visual order, including when a new column opens on the left.
  const byPlace = (a: Group, b: Group) => (a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
  /** The group, or the split that holds it and what is above and below. */
  const column = ({ element }: Group) => {
    const split = element.closest('.dv-split-view-container');
    return split?.classList.contains('dv-vertical') ? split : element;
  };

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
      const groups = dv.groups.filter((g) => g.api.location.type === 'grid' && !g.header.hidden).sort(byPlace);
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
    // The watchlist's share of the width beside others. In pixels, what fits a computer would fill a phone, and they share the layout.
    let share = listWidth() / host.clientWidth;
    /** The groups that are not floating windows. */
    const grid = () => dv.groups.filter((g) => g.api.location.type === 'grid');
    const inGrid = (name: PanelName) => grid().find((g) => g.panels.some((p) => p.id === name));
    /** Whether its column holds no other kind of panel than those. */
    const atSide = (group: Group) => grid().every((g) => !column(group).contains(g.element) || g.panels.every((p) => ASIDE.includes(p.id as PanelName)));
    const aside = (name: PanelName) => {
      const group = inGrid(name);
      return !!group && atSide(group);
    };
    /** Where a panel opens, and how wide if in a column of its own. `width` is that of the widest one. */
    function place(name: PanelName, width: number): { position: AddPanelPositionOptions; initialWidth?: number } {
      if (name === 'watchlist') return { position: { direction: 'left' }, initialWidth: share * host.clientWidth };
      const room = width > BESIDE;
      const wide = NAMES.find((n) => n !== 'watchlist' && !ASIDE.includes(n) && inGrid(n));
      const other = ASIDE.find((n) => n !== name && aside(n));
      if (ASIDE.includes(name)) {
        if (other && (wide || room)) return { position: { referencePanel: other, direction: name === 'agent' ? 'above' : 'below' } };
        if (room) return { position: { direction: 'right' }, initialWidth: ASIDE_WIDTH };
      } else if (!wide && other) {
        // What is at the side has filled the place of the wide ones, and gives it back.
        const initialWidth = Math.max(width - ASIDE_WIDTH, width / 2);
        const half = column(inGrid(other)!) !== inGrid(other)!.element; // a panel next to it would share its half
        if (half) return { position: inGrid('watchlist') ? { referencePanel: 'watchlist', direction: 'right' } : { direction: 'left' }, initialWidth };
        if (room) return { position: { referencePanel: other, direction: 'left' }, initialWidth };
      }
      const beside = wide ?? other; // as a tab
      return { position: beside ? { referencePanel: beside, direction: 'within' } : { direction: 'right' } };
    }
    // Layouts saved before a panel existed do not contain it, so opening adds it when missing.
    const open = (name: PanelName) => {
      const params = name === 'chart' ? { ...chart.security, settings: chart.settings } : name === 'compare' ? { ...compare.choice } : undefined;
      let panel = dv.getPanel(name);
      const giver = widest(grid());
      const to = place(name, widths.get(giver!) ?? 0);
      // From behind another tab these would come forward over the screen, so they are placed anew where there is room beside it.
      if (panel && panel.group.activePanel !== panel && ASIDE.includes(name) && inGrid(name) && !aside(name) && to.position.direction !== 'within') {
        panel.api.close();
        panel = undefined;
      }
      if (!panel) {
        const before = widths; // look() takes the new ones as soon as the panel is active
        panel = dv.addPanel({ id: name, component: name, title: PANELS[name].title, params, ...to });
        if (to.initialWidth) before.set(panel.group, to.initialWidth);
        keepWidths(before, giver);
      }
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
    const dv: DockviewApi = createDockview(host, { theme: { ...themeAbyssSpaced, gap: 0 }, messages: SPOKEN, createComponent: (o) => createPanel(o.name, { api, store, chart, watchlist, compare, agent, drafts, screen: () => screen, open, go, showChart, toggleMaximized }) });
    dock = dv;
    show = open;
    // Never save before the saved layout has been read: a failed load must not
    // overwrite the user's layout with the default one.
    let canSave = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function save() {
      onstatus('레이아웃 저장 중');
      let failed = '';
      try {
        const { error, response } = await api.PUT('/api/v1/workspaces/{id}', {
          params: { path: { id: WORKSPACE_ID } },
          body: { schemaVersion: LAYOUT_VERSION, layout: dv.toJSON() as unknown as Record<string, unknown> }
        });
        // Not by `error`: a proxy whose backend is gone sends an error without a body, which reads as none.
        if (!response.ok) failed = problemText(error, response);
      } catch {
        failed = OFFLINE;
      }
      onstatus(failed ? `레이아웃 저장 실패: ${failed}` : '레이아웃 저장됨');
    }

    function scheduleSave() {
      if (!canSave) return;
      clearTimeout(timer);
      timer = setTimeout(save, 500);
    }
    // Dockview shares the width out evenly when a column comes or goes. Here the widest makes room for a new one, and a wide panel
    // takes the room of one that is gone. The others keep their widths, and the watchlist always does.
    let widths = new Map<Group, number>();
    const widest = (of: Group[]) => of.filter((g) => widths.has(g) && g !== inGrid('watchlist')).sort((a, b) => widths.get(a)! - widths.get(b)!).at(-1);
    /** Set from the left, since what each gives up goes to the last one. */
    const keepWidths = (of: Map<Group, number>, but?: Group) => {
      for (const g of grid().sort(byPlace)) if (of.has(g) && !(but && column(but).contains(g.element))) g.api.setSize({ width: of.get(g) });
    };
    const look = () => {
      active = dv.activePanel?.id as PanelName | undefined;
      if (active !== 'agent' && active !== 'watchlist' && !(active && aside(active))) recent = active;
      if (recent && !dv.getPanel(recent)) recent = undefined; // closed
      visible = dv.panels.filter((p) => p.api.isVisible).map((p) => p.id as PanelName);
      if (dv.hasMaximizedGroup()) return; // the others have no width then
      widths = new Map(grid().map((g) => [g, g.api.width]));
      const list = inGrid('watchlist');
      if (!list) return;
      if (widths.size > 1) share = list.api.width / host.clientWidth;
      else widths.set(list, share * host.clientWidth); // alone it fills the screen
    };
    const subs = [
      dv.onDidMaximizedGroupChange(() => (chart.maximized = !!dv.getPanel('chart')?.api.isMaximized())),
      dv.onDidRemoveGroup(() => {
        keepWidths(widths, widest(grid().filter((g) => !atSide(g))) ?? widest(grid()));
        if (recent) dv.getPanel(recent)?.api.setActive(); // rather than the first column, the watchlist
      }),
      dv.onDidLayoutChange(scheduleSave), dv.onDidLayoutChange(look), dv.onDidActivePanelChange(look)];
    // To dockview a window's change of size is no change of layout, and it follows in the next frame.
    const resize = new ResizeObserver(() => requestAnimationFrame(look));
    resize.observe(host);
    // Only the navigation buttons toggle. Opening a chart from a security always shows it.
    toggle = (name, on) => {
      const panel = dv.getPanel(name);
      if (on && panel) panel.api.close();
      else open(name);
    };
    dockAgent = async () => {
      const panel = dv.getPanel('agent');
      if (panel?.view.content.element.contains(document.activeElement)) return panel.api.close(); // the same key again
      open('agent');
      if (!agent.status) await agent.refresh(); // what there is to type in comes with it
      await tick();
      host.querySelector<HTMLElement>('[data-agent] textarea')?.focus();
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
      } finally {
        restored = true;
      }
    })();

    return () => {
      clearTimeout(timer);
      agent.close();
      resize.disconnect();
      for (const s of subs) s.dispose();
      dv.dispose();
    };
  });
</script>

<svelte:window onbeforeunload={(e) => { if (unsaved()) e.preventDefault(); }} onresize={() => (hint = null)} onkeydown={(e) => { if (e.key === 'Escape') hint = null; }} />

<!-- Isolated: what floats in here stays under the client page, which covers the workspace. -->
<div class="relative isolate grid h-full grid-cols-[auto_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_auto] max-sm:grid-cols-[minmax(0,1fr)_auto]">
  <!-- Toggles each visible panel; the only way back to one whose tab was closed. -->
  <nav aria-label="패널 열기" class="row-span-2 flex w-12 flex-col gap-1 overflow-y-auto rounded-xl bg-surface p-1 [scrollbar-width:none] sm:my-1 sm:bg-background max-sm:order-2 max-sm:row-span-1 max-sm:w-full max-sm:flex-row max-sm:overflow-x-auto max-sm:gap-0" onscroll={() => (hint = null)}>
    <!-- On a phone the agent's own button stands at the end of this bar, until its panel fills the screen. -->
    {#each phone.current && !docked ? NAMES.filter((n) => n !== 'agent') : NAMES as name (name)}
      {#if name === 'holdings' || name === 'agent'}
        <span class="mx-2 my-1 h-px shrink-0 bg-border max-sm:hidden" aria-hidden="true"></span>
      {/if}
      {const on = $derived(shown.includes(name))}
      <button
        class="flex h-10 shrink-0 items-center justify-center rounded-[11px] transition-colors duration-[120ms] max-sm:min-w-6 max-sm:flex-1 {on
          ? 'bg-selected text-accent ring-1 ring-input ring-inset'
          : 'text-muted-foreground/85 hover:bg-muted sm:hover:bg-selected/60 hover:text-foreground'}"
        aria-label={PANELS[name].title}
        aria-current={on ? 'true' : undefined}
        aria-keyshortcuts={name === 'agent' ? 'Meta+J Control+J' : undefined}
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
      style:left="{hint.x}px" style:top="{hint.y}px">{PANELS[hint.name].title}{#if hint.name === 'agent' && !phone.current}<span class="ml-1.5 opacity-70">{ASK}</span>{/if}</span>
  {/if}
  <div bind:this={host} class="dock min-h-0 min-w-0 pb-1 max-sm:order-1 max-sm:col-span-2 sm:pr-1" data-testid="workspace"></div>
  {#if !restored}<p class="absolute inset-0 flex items-center justify-center text-[13px] text-muted-foreground" role="status">화면 배치를 불러오는 중…</p>{/if}
  <Corner {agent} portfolio={store} {screen} docked={docked || !phone.current} ondock={() => dockAgent?.()} />
</div>
