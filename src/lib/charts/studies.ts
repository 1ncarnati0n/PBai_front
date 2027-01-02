import type { Chart, Indicator } from '#lib/api/client.ts';

export const LINE_WIDTHS = [1, 2, 3, 4] as const;
type Width = (typeof LINE_WIDTHS)[number];
type Dash = 0 | 1 | 2;

/** An indicator on the chart. The key is the server's text for it, such as "bb:20:2". */
export type Study = {
  key: string;
  color: number;
  lineColor?: number;
  lineWidth?: Width;
  lineDash?: Dash;
  hidden?: boolean;
};
export type Interval = Chart['interval'];
// The second span opens by default.
export const SPANS: Record<Interval, [string, number][]> = {
  day: [['3개월', 65], ['6개월', 130], ['1년', 250], ['전체', Infinity]],
  week: [['1년', 52], ['2년', 104], ['전체', Infinity]],
  month: [['1년', 12], ['3년', 36], ['전체', Infinity]],
  year: [['5년', 5], ['10년', 10], ['전체', Infinity]]
};
export const STYLES = {
  candle: { label: '캔들', icon: 'chart', detail: '상승 봉은 비우고 하락 봉은 채웁니다' },
  solid: { label: '채운 캔들', icon: 'solid', detail: '상승과 하락 모두 색으로 채웁니다' },
  heikin: { label: '하이킨아시', icon: 'heikin', detail: '평균 가격으로 추세를 부드럽게 봅니다' },
  bar: { label: 'OHLC 바', icon: 'bars', detail: '왼쪽은 시가, 오른쪽은 종가입니다' },
  line: { label: '종가 선', icon: 'line', detail: '종가를 직선으로 잇습니다' },
  step: { label: '계단선', icon: 'step', detail: '다음 봉까지 종가를 수평으로 잇습니다' },
  area: { label: '종가 영역', icon: 'area', detail: '종가 선 아래를 색으로 채웁니다' }
} as const;
export const MINUTES = ['1', '3', '5', '10', '15', '30', '60', '120', '240'] as const;
export type Settings = {
  interval: Interval;
  /** While set, bars of so many minutes cover the others. */
  minutes?: (typeof MINUTES)[number];
  style: keyof typeof STYLES;
  palette: 'kr' | 'us';
  log: boolean;
  studies: Study[];
  /** The legend shows names without values. */
  brief?: boolean;
};
export type Preset = { name: string; studies: Study[] };

/** Listed with the server's indicators, but drawn from the bars, so the server is not asked for it. It can be hidden, never removed. */
export const VOLUME: Indicator = {
  id: 'Volume', // the capital makes an older version skip it in a saved layout, where it would ask the server for it
  name: '거래량',
  short: '거래량',
  group: 'volume',
  pane: 'own', // 'volume' is for what is drawn over its bars
  summary: '그 봉 동안 거래된 수량입니다. 막대 색은 봉이 올랐는지 내렸는지를 나타냅니다.',
  params: [],
  lines: [{ id: 'value', label: '거래량', kind: 'histogram' }],
  levels: [],
  fill: []
};

// A separate, muted palette keeps the band behind the price and moving averages.
// The default layout previously assigned slot 3 to BB, so it also maps to slate.
export const BOLLINGER = [
  { label: '슬레이트', light: '#8192a6', dark: '#92a4b9' },
  { label: '세이지', light: '#70988a', dark: '#8db6a5' },
  { label: '라벤더', light: '#9989ba', dark: '#b2a2d1' }
] as const;
export const bandTone = (study: Study) => BOLLINGER[study.color % BOLLINGER.length]!;

export const LINE_NAMES = ['주황', '초록', '보라', '장미', '하늘', '올리브'] as const;
export const COLOR_COUNT = LINE_NAMES.length;
export const isMovingAverage = (id: string) => ['sma', 'ema', 'wma', 'vwma', 'volsma'].includes(id);
export const DEFAULTS: Settings = {
  interval: 'day',
  style: 'candle',
  palette: 'kr',
  log: false,
  studies: [
    { key: 'sma:20', color: 0 },
    { key: 'sma:60', color: 1 },
    { key: 'sma:120', color: 2 },
    { key: VOLUME.id, color: 0 }
  ]
};

function studiesFrom(list: unknown[]): Study[] {
  const studies = (list as (Partial<Study> | null)[])
    .filter(
      (x, i, all): x is Study =>
        typeof x?.key === 'string' && (x.key === VOLUME.id || /^[a-z]+(:[\d.]+)*$/.test(x.key)) && Number.isInteger(x.color) && x.color! >= 0 && all.findIndex((y) => y?.key === x.key) === i
    )
    .map(({ key, color, lineColor, lineWidth, lineDash, hidden }) => {
      const study: Study = { key, color };
      if (hidden === true) study.hidden = true;
      if (isMovingAverage(idOf(key))) {
        if (lineColor !== undefined && Number.isInteger(lineColor) && lineColor >= 0 && lineColor < COLOR_COUNT) study.lineColor = lineColor;
        if (lineWidth !== undefined && LINE_WIDTHS.includes(lineWidth)) study.lineWidth = lineWidth;
        if (lineDash === 0 || lineDash === 1 || lineDash === 2) study.lineDash = lineDash;
      }
      return study;
    });
  // Saved before the volume could be hidden: it was on.
  return studies.some((s) => s.key === VOLUME.id) ? studies : [...studies, { key: VOLUME.id, color: 0 }];
}

/** Reads the named sets back; one without a name or a list is dropped. */
export function presetsFrom(stored: Record<string, unknown> | undefined): Preset[] {
  if (!Array.isArray(stored?.presets)) return [];
  return (stored.presets as (Partial<Preset> | null)[]).flatMap((p) =>
    typeof p?.name === 'string' && p.name && Array.isArray(p.studies) ? [{ name: p.name, studies: studiesFrom(p.studies) }] : []
  );
}

/** Reads the settings back from a saved layout, which may be old or hand-edited. */
export function settingsFrom(params: Record<string, unknown> | undefined): Settings {
  const s = params?.settings as Partial<Settings> | undefined;
  if (typeof s !== 'object' || s === null) return DEFAULTS;
  return {
    interval: s.interval === 'week' || s.interval === 'month' || s.interval === 'year' ? s.interval : 'day',
    style: typeof s.style === 'string' && Object.hasOwn(STYLES, s.style) ? s.style : 'candle',
    palette: s.palette === 'us' ? 'us' : 'kr',
    log: s.log === true,
    studies: Array.isArray(s.studies) ? studiesFrom(s.studies) : DEFAULTS.studies,
    ...(s.brief === true && { brief: true }),
    ...(MINUTES.includes(s.minutes!) && { minutes: s.minutes })
  };
}

/** The part of the settings the server computes. Hidden indicators are asked for too, so showing one is instant. */
export const query = (s: Settings) => ({ interval: s.interval, indicator: s.studies.map((x) => x.key).filter((key) => key !== VOLUME.id) });

export const idOf = (key: string) => key.split(':')[0]!;
export const paramsOf = (key: string) => key.split(':').slice(1).map(Number);
export const keyOf = (id: string, params: number[]) => [id, ...params].join(':');
export const defOf = (catalog: Indicator[], key: string) => catalog.find((d) => d.id === idOf(key));

/** The name on the chart: "BB 20, 2". */
export const label = (def: Indicator, key: string) => [def.short, paramsOf(key).join(', ')].filter(Boolean).join(' ');

/** What is wrong with a parameter, or ''. The server checks the same again. */
export function paramError(p: Indicator['params'][number], v: number): string {
  if (!Number.isFinite(v) || v < p.min || v > p.max || (p.step === 1 && !Number.isInteger(v))) return `${p.label}: ${p.min}부터 ${p.max}까지의 ${p.step === 1 ? '정수' : '수'}`;
  return '';
}

/** Adds an indicator: its defaults, or the next free first parameter when those are taken. Null when nothing is free. */
export function add(studies: Study[], def: Indicator, catalog: Indicator[]): Study | null {
  const taken = new Set(studies.map((s) => s.key));
  const params = def.params.map((p) => p.default);
  while (taken.has(keyOf(def.id, params))) {
    const first = def.params[0];
    if (!first) return null;
    params[0] = Number((params[0]! + first.step).toFixed(4));
    if (params[0] > first.max) return null;
  }
  // Colours stay with an indicator for as long as it is on the chart; a new one takes a free one.
  // An indicator with a pane of its own starts at the first.
  const beside = def.id === 'bb'
    ? studies.filter((s) => idOf(s.key) === 'bb').map((s) => s.color % BOLLINGER.length)
    : studies.filter((s) => idOf(s.key) !== 'bb' && defOf(catalog, s.key)?.pane !== 'own').map((s) => s.color);
  let color = 0;
  if (def.pane !== 'own') while (beside.includes(color)) color++;
  return { key: keyOf(def.id, params), color };
}

/** How the i-th line of an indicator is drawn: colour, stroke width and dash. */
export function lineLook(def: Indicator, study: Study, i: number): { color: number | 'up' | 'down' | 'neutral' | (typeof BOLLINGER)[number]; width: Width; dash: Dash } {
  const line = def.lines[i]!;
  if (def.id === 'supertrend') return { color: line.id === 'up' ? 'up' : 'down', width: 2, dash: 0 };
  if (line.kind === 'histogram') return { color: 'neutral', width: 2, dash: 0 };
  if (def.group === 'band') return { color: def.id === 'bb' ? bandTone(study) : study.color % COLOR_COUNT, width: 1, dash: line.id === 'middle' ? 1 : 0 };
  // Past the sixth the colours come round again, with another dash.
  const at = study.color + i;
  const dash = ((at + Math.floor(at / COLOR_COUNT)) % 3) as Dash;
  return { color: study.lineColor ?? at % COLOR_COUNT, width: study.lineWidth ?? 2, dash: study.lineDash ?? dash };
}
