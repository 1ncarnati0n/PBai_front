import type { AskInput } from '#lib/api/client.ts';
import type { IconName } from '#lib/ui/Icon.svelte';

/** What the user is looking at. `on` goes along with a question, so that the agent knows what "this" is. */
export type Screen = { on: NonNullable<AskInput['screen']>; label: string };

type Starter = [IconName, string];
const account: Starter = ['holdings', '지금 내 계좌를 설명해 주세요'];
const drift: Starter = ['strategies', '목표에서 얼마나 벗어났나요?'];
const danger: Starter = ['bell', '지금 가장 크게 위험한 것은 무엇인가요?'];
const crowded: Starter = ['bell', '한곳에 너무 몰려 있지 않나요?'];
const dollar: Starter = ['compare', '달러에 따라 움직이는 돈은 얼마나 되나요?'];
const tests: Starter[] = [
  ['strategies', '등록한 전략은 지금 어떤 상태인가요?'],
  ['backtest', '백테스트 결과는 무엇부터 봐야 하나요?'],
  ['learning', '백테스트를 여러 번 돌리면 왜 조심해야 하나요?']
];

/** Questions to begin with, for any screen that has none of its own below. */
export const STARTERS: Starter[] = [account, drift, danger];
export const STARTERS_ON: Partial<Record<Screen['on']['name'], Starter[]>> = {
  today: [['check', '오늘 먼저 챙길 것이 있나요?'], ['history', '지난 기록보다 총자산이 왜 달라졌나요?'], danger],
  chart: [['chart', '이 종목은 그동안 어떻게 움직였나요?'], ['holdings', '이 종목이 내 계좌에서 얼마나 큰가요?'], ['learning', '변동성과 낙폭은 어떻게 읽나요?']],
  compare: [['compare', '이 종목들은 서로 어떻게 다르게 움직였나요?'], ['bell', '이 종목들 가운데 무엇이 가장 크게 떨어졌나요?'], ['holdings', '이 가운데 내 계좌에 있는 것은 무엇인가요?']],
  holdings: [account, crowded, dollar],
  underlyings: [crowded, account, dollar],
  targets: [drift, ['plus', '다음에 넣을 돈은 어디부터 채우면 되나요?'], ['check', '이 목표가 내 투자 원칙에 맞나요?']],
  returns: [['chart', '지금까지 얼마나 벌었나요?'], ['learning', '이 수익률은 어떻게 읽어야 하나요?'], ['bell', '가장 크게 떨어졌을 때는 얼마나 떨어졌나요?']],
  change: [['history', '총자산이 달라진 가장 큰 까닭은 무엇인가요?'], ['holdings', '어떤 종목이 총자산을 가장 크게 바꿨나요?'], ['compare', '환율은 얼마나 영향을 주었나요?']],
  trend: [['bell', '가장 높았을 때보다 얼마나 떨어져 있나요?'], ['chart', '내 계좌는 얼마나 흔들리나요?'], ['learning', '낙폭은 왜 중요한가요?']],
  classification: [['classification', '분류와 배수는 왜 정하나요?'], dollar, crowded],
  backtest: tests,
  strategies: tests
};
