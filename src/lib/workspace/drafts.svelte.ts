import type { Draft } from '#lib/backtest/draft.ts';
import type { CardDraft } from '#lib/strategies/draft.ts';

/** What is typed but not saved, so that closing a panel does not lose it. */
export class Drafts {
  backtest = $state<Draft | null>(null);
  /** null while no strategy is being written. */
  strategy = $state<CardDraft | null>(null);
}
