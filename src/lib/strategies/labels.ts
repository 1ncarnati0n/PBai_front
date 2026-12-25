import type { Candidate, StrategyCard, StrategyView } from '#lib/api/client.ts';

export const STATE: Record<StrategyView['state'], { label: string; tone: string }> = {
  registered: { label: '적어 둠', tone: '' },
  failed: { label: '조건에 못 미침', tone: 'text-danger' },
  tested: { label: '백테스트 통과', tone: '' },
  paper: { label: '모의 운용 중', tone: 'text-foreground' },
  active: { label: '쓰는 중', tone: 'text-foreground' },
  former: { label: '전에 씀', tone: '' },
  dropped: { label: '버림', tone: '' }
};
export const REASON: Record<StrategyCard['reason'], string> = { goal: '목표가 바뀜', cost: '비용을 줄임', defect: '결함을 고침', performance: '성과가 나아 보임' };
export const REASONS = (Object.keys(REASON) as StrategyCard['reason'][]).map((id) => ({ id, label: REASON[id] }));
type Check = NonNullable<StrategyView['paper']>['checks'][number]['state'];
export const CHECK: Record<Check, { label: string; tone: string }> = {
  ok: { label: '됨', tone: 'text-muted-foreground' },
  wait: { label: '기다림', tone: 'text-foreground' },
  bad: { label: '문제', tone: 'text-danger' },
  note: { label: '참고', tone: 'text-warn' }
};
type Log = StrategyView['log'][number]['kind'];
export const LOG: Record<Log, string> = { tested: '백테스트', paper: '모의 운용 시작', approved: '승인', reverted: '되돌림', dropped: '버림' };
/** The day in Korea. */
export const day = (at: string) => new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
/** What a candidate cites, one source a line. */
export const sources = (c: Candidate) => c.citations.map((x) => `${x.title}${x.date ? ` (${x.date.slice(0, 4)})` : ''} ${x.url}`).join('\n').slice(0, 2000);
