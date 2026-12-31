import createClient from 'openapi-fetch';
import type { components, paths } from './schema';
import type { Connection } from './connection';

export type Api = ReturnType<typeof createApi>;
export type InvestmentNote = components['schemas']['InvestmentNote'];
export type Health = components['schemas']['HealthOutputBody'];
export type Portfolio = components['schemas']['PortfolioView'];
export type ChangeView = components['schemas']['ChangeView'];
export type DailyCapture = components['schemas']['DailyCaptureStatus'];
export type History = components['schemas']['HistoryView'];
export type ProfileView = components['schemas']['ProfileView'];
export type TargetsView = components['schemas']['TargetsView'];
export type Targets = components['schemas']['Targets'];
export type ScreenRow = components['schemas']['ScreenRow'];
export type RebalanceScenario = components['schemas']['RebalanceScenario'];
export type RebalanceView = components['schemas']['RebalanceView'];
export type ContributionView = components['schemas']['ContributionView'];
export type ReturnsView = components['schemas']['ReturnsView'];
export type RestView = components['schemas']['RestView'];
export type RiskView = components['schemas']['RiskView'];
export type AlertsView = components['schemas']['AlertsView'];
export type Alert = components['schemas']['Alert'];
export type BacktestData = components['schemas']['BacktestDataView'];
export type BacktestSpec = components['schemas']['BacktestSpec'];
export type Backtests = components['schemas']['BacktestsView'];
export type Backtest = components['schemas']['BacktestView'];
export type StrategiesView = components['schemas']['StrategiesView'];
export type StrategyView = components['schemas']['StrategyView'];
export type StrategyCard = components['schemas']['StrategyCard'];
export type Research = components['schemas']['ResearchView'];
export type Candidate = components['schemas']['CandidateView'];
export type AgentStatus = components['schemas']['StatusView'];
export type AgentRun = components['schemas']['RunView'];
export type AskInput = components['schemas']['AskInput'];
export type LearningView = components['schemas']['LearningView'];
export type LessonView = components['schemas']['LessonView'];
export type LedgerView = components['schemas']['LedgerView'];
export type Chart = components['schemas']['ChartView'];
export type ChartLine = components['schemas']['ChartLineBody'];
export type Comparison = components['schemas']['CompareView'];
export type Indicator = components['schemas']['Definition'];
export type SearchResult = components['schemas']['SearchResult'];
export type Quote = components['schemas']['QuoteView'];
export type Recent = components['schemas']['RecentView'];
export type WatchItem = components['schemas']['WatchItemBody'];
export type PrinciplesView = components['schemas']['PrinciplesView'];
export type Principles = components['schemas']['Principles'];
export type PrinciplesRevision = components['schemas']['PrinciplesRevision'];
export type Assessment = components['schemas']['Assessment'];
export type Assigned = components['schemas']['AssignedClassification'];

/** A typed client for the backend contract in contracts/openapi.json. */
export function createApi(c: Connection) {
  const api = createClient<paths>({ baseUrl: c.baseUrl });
  api.use({
    onRequest({ request }) {
      request.headers.set('Authorization', `Bearer ${c.token}`);
      return request;
    }
  });
  return Object.assign(api, { openTrades: (market: Chart['market'], code: string) => openTrades(c,market,code) });
}

function openTrades(c: Connection, market: Chart['market'], code: string) {
  const url = new URL('/api/v1/stream/trades', c.baseUrl || location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(url);
  socket.onopen = () => socket.send(JSON.stringify({ token: c.token, market, code }));
  return socket;
}
