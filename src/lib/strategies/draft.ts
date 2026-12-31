import type { BacktestSpec, Candidate, StrategyCard } from '#lib/api/client.ts';
import { toDraft, type Draft } from '#lib/backtest/draft.ts';
import { sources } from './labels.ts';

/** A strategy as it is being written: every number is the text in its field. */
export type CardDraft = Omit<StrategyCard, 'spec' | 'candidateId'> & { spec: Draft; /** What it was started from. */ from?: Candidate; typed?: boolean };

/** An empty card, or one filled from what the research found. */
export const blankCard = (defaults: BacktestSpec, from?: Candidate): CardDraft => ({
  spec: toDraft(from?.spec ?? defaults),
  name: from?.name ?? '',
  hypothesis: from?.hypothesis ?? '',
  evidence: from ? sources(from) : '',
  dropWhen: from?.against ?? '',
  reason: from ? 'performance' : 'goal',
  maxDrawdownPct: '',
  maxLagPct: '0',
  from
});
