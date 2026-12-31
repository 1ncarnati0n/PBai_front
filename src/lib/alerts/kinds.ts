import type { Alert } from '#lib/api/client.ts';
import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
import type { PanelName } from '#lib/workspace/panels.ts';

/** What an alert is about, and where it can be looked into. Without a panel that is client management. */
export const KINDS: Record<Alert['kind'], { label: string; place: string; panel?: PanelName; view?: PortfolioStore['holdingsView'] }> = {
  drawdown: { label: '낙폭', place: '자산 추이', panel: 'holdings', view: 'trend' },
  risk_cap: { label: '위험 상한', place: '투자 원칙' },
  concentration: { label: '집중', place: '자산별 노출', panel: 'holdings', view: 'underlyings' },
  drift: { label: '목표에서 벗어남', place: '목표 비중', panel: 'holdings', view: 'targets' },
  capture: { label: '자동 기록', place: '오늘의 점검', panel: 'today' },
  strategy: { label: '전략', place: '전략', panel: 'strategies' }
};
