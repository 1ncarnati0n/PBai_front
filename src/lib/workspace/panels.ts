import { mount, unmount } from 'svelte';
import type { IContentRenderer } from 'dockview-core';
import type { Alert, Api } from '#lib/api/client.ts';
import Today from '#lib/review/Today.svelte';
import Agent from '#lib/agent/Agent.svelte';
import type { Screen } from '#lib/agent/screen.ts';
import type { AgentStore } from '#lib/agent/store.svelte.ts';
import Backtest from '#lib/backtest/Backtest.svelte';
import Chart from '#lib/charts/Chart.svelte';
import { settingsFrom } from '#lib/charts/studies.ts';
import { securityFrom, type ChartStore, type Security } from '#lib/charts/store.svelte.ts';
import Screener from '#lib/compare/Screener.svelte';
import Compare from '#lib/compare/Compare.svelte';
import { choiceFrom, type CompareStore } from '#lib/compare/store.svelte.ts';
import Learning from '#lib/learning/Learning.svelte';
import Classification from '#lib/portfolio/Classification.svelte';
import Holdings from '#lib/portfolio/Holdings.svelte';
import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
import Strategies from '#lib/strategies/Strategies.svelte';
import { WatchlistStore } from '#lib/watchlist/store.svelte.ts';
import Lists from '#lib/watchlist/Lists.svelte';
import type { Drafts } from './drafts.svelte.ts';
import Placeholder from './Placeholder.svelte';

// Panel registry: dockview stores only the panel name in a layout, and this
// table turns a name back into a Svelte component.
export const PANELS = {
  today: { title: '오늘의 점검', note: '' },
  watchlist: { title: '관심종목', note: '' },
  chart: { title: '차트', note: '' },
  compare: { title: '비교', note: '' },
  screener: { title: '종목 스크리너', note: '' },
  holdings: { title: '보유', note: '' },
  classification: { title: '분류 · 가정', note: '' },
  backtest: { title: '백테스트', note: '' },
  strategies: { title: '전략', note: '' },
  agent: { title: '에이전트', note: '' },
  learning: { title: '배우기', note: '' }
} as const;

export type PanelName = keyof typeof PANELS;

export type PanelContext = {
  api: Api;
  store: PortfolioStore;
  chart: ChartStore;
  watchlist: WatchlistStore;
  compare: CompareStore;
  agent: AgentStore;
  drafts: Drafts;
  /** What is in view beside the agent. */
  screen: () => Screen | undefined;
  open: (name: PanelName) => void;
  /** Where what an alert is about can be looked into. */
  go: (kind: Alert['kind']) => void;
  showChart: (s: Security) => void;
  toggleMaximized: () => void;
};

export function createPanel(name: string, { api, store, chart, watchlist, compare, agent, drafts, screen, open, go, showChart, toggleMaximized }: PanelContext): IContentRenderer {
  const element = document.createElement('div');
  element.style.height = '100%';
  let instance: ReturnType<typeof mount> | undefined;
  return {
    element,
    init({ params }) {
      if (name === 'today') {
        instance = mount(Today, { target: element, props: { api, store, watchlist, open, go, showChart } });
        return;
      }
      if (name === 'holdings') {
        instance = mount(Holdings, { target: element, props: { store, onclassify: () => open('classification'), onchart: showChart } });
        return;
      }
      if (name === 'watchlist') {
        instance = mount(Lists, { target: element, props: { store: watchlist, portfolio: store, chart, onchart: showChart } });
        return;
      }
      if (name === 'chart') {
        const saved = securityFrom(params); // the layout remembers what was on the chart
        if (saved && !chart.security) {
          chart.settings = settingsFrom(params);
          chart.security = saved; // Load when the restored panel first has a visible width.
        }
        instance = mount(Chart, { target: element, props: { store: chart, portfolio: store, onpick: () => open('holdings'), compare, oncompare: () => open('compare'), onmaximize: toggleMaximized } });
        return;
      }
      if (name === 'screener') {
        instance = mount(Screener, { target: element, props: { api, watchlist, onchart: showChart } });
        return;
      }
      if (name === 'compare') {
        const saved = choiceFrom(params);
        if (saved.items.length && !compare.choice.items.length) {
          compare.choice = saved;
          compare.load();
        }
        instance = mount(Compare, { target: element, props: { store: compare, portfolio: store, lists: new WatchlistStore(api), onchart: showChart } });
        return;
      }
      if (name === 'classification') {
        instance = mount(Classification, { target: element, props: { api, store, onchart: showChart } });
        return;
      }
      if (name === 'backtest') {
        instance = mount(Backtest, { target: element, props: { api, drafts } });
        return;
      }
      if (name === 'strategies') {
        instance = mount(Strategies, { target: element, props: { api, drafts, onbacktest: () => open('backtest') } });
        return;
      }
      if (name === 'agent') {
        instance = mount(Agent, { target: element, props: { agent, portfolio: store, get screen() { return screen(); } } });
        return;
      }
      if (name === 'learning') {
        instance = mount(Learning, { target: element, props: { api, portfolio: store } });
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
