import { expect, it } from 'vitest';
import type { Indicator } from '#lib/api/client.ts';
import { add, BOLLINGER, DEFAULTS, lineLook, paramError, presetsFrom, query, settingsFrom, VOLUME, type Study } from './studies.ts';

const def = (id: string, pane: Indicator['pane'], ...defaults: number[]) =>
  ({ id, pane, group: 'trend', params: defaults.map((d) => ({ label: '기간', default: d, min: 1, max: 22, step: 1 })), lines: [{ id: 'value', label: '', kind: 'line' }] }) as unknown as Indicator;
const [sma, rsi, obv] = [def('sma', 'price', 20), def('rsi', 'own', 14), def('obv', 'own')];
const catalog = [VOLUME, sma, rsi, obv];
const volume: Study = { key: 'Volume', color: 0 }; // always in the list

it('reads saved settings and drops what it cannot use', () => {
  expect(settingsFrom(undefined)).toEqual(DEFAULTS);
  expect(settingsFrom({ settings: 'x' })).toEqual(DEFAULTS);
  const studies = [{ key: 'bb:20:2.5', color: 3, hidden: true }, { key: 'bb:20:2.5', color: 1 }, { key: 'x y', color: 0 }, { key: 'sma:5' }, null];
  expect(settingsFrom({ settings: { interval: 'hour', style: 'constructor', palette: 'invalid', log: true, studies } })).toEqual({ interval: 'day', style: 'candle', palette: 'kr', log: true, studies: [studies[0], volume] });
  expect(settingsFrom({ settings: { style: 'heikin', palette: 'us' } })).toMatchObject({ style: 'heikin', palette: 'us' });
  expect(settingsFrom({ settings: { interval: 'year' } }).interval).toBe('year');
  expect(settingsFrom({ settings: { interval: 'week', studies: [] } }).studies).toEqual([volume]); // the user removed them all
  expect(settingsFrom({ settings: { interval: 'week', minutes: '5' } })).toMatchObject({ interval: 'week', minutes: '5' });
  expect(settingsFrom({ settings: { minutes: '7' } })).toEqual(DEFAULTS);
});

it('keeps the volume among the indicators, without asking the server for it', () => {
  const hidden = { ...volume, hidden: true };
  const rest = [{ key: 'volsma:20', color: 0 }];
  expect(settingsFrom({ settings: { studies: rest } }).studies).toEqual([...rest, volume]); // from before it could be hidden
  expect(settingsFrom({ settings: { studies: [hidden, ...rest] } }).studies).toEqual([hidden, ...rest]);
  expect(presetsFrom({ presets: [{ name: 'A', studies: [hidden] }, { name: 'B', studies: rest }] })).toEqual([{ name: 'A', studies: [hidden] }, { name: 'B', studies: [...rest, volume] }]);
  expect(query(DEFAULTS).indicator).toEqual(['sma:20', 'sma:60', 'sma:120']);
  expect(add([volume], sma, catalog)?.color).toBe(0); // its bars take no colour from the lines
});

it('adds an indicator under a free key and a free colour', () => {
  const on: Study[] = [{ key: 'sma:20', color: 0 }, { key: 'sma:21', color: 2 }];
  expect(add(on, sma, catalog)).toEqual({ key: 'sma:22', color: 1 });
  expect(add([...on, { key: 'sma:22', color: 1 }], sma, catalog)).toBeNull();
  expect(add(on, rsi, catalog)).toEqual({ key: 'rsi:14', color: 0 });
  expect(add([{ key: 'rsi:14', color: 0 }], sma, catalog)?.color).toBe(0); // a pane of its own takes no colour from the prices
  expect(add([{ key: 'obv', color: 0 }], obv, catalog)).toBeNull();
});

it('never gives two of the first twelve lines the same look', () => {
  const looks = Array.from({ length: 12 }, (_, color) => JSON.stringify(lineLook(sma, { key: 'sma:1', color }, 0)));
  expect(new Set(looks).size).toBe(12);
});

it('checks a parameter before asking the server', () => {
  const p = sma.params[0]!;
  expect([paramError(p, 5), paramError(p, 5.5) !== '', paramError(p, 0) !== '', paramError(p, NaN) !== '']).toEqual(['', true, true, true]);
});

it('reads named sets and drops a broken one', () => {
  const studies = [{ key: 'rsi:14', color: 0 }];
  expect(presetsFrom({ presets: [{ name: 'A', studies: [...studies, { key: 3 }] }, { name: '', studies }, { name: 'B' }, null] })).toEqual([{ name: 'A', studies: [...studies, volume] }]);
  expect(presetsFrom(undefined)).toEqual([]);
});

it('keeps Bollinger colours independent of moving averages and other bands', () => {
  const bb: Indicator = { ...def('bb', 'price', 20, 2), group: 'band' };
  const first = add(DEFAULTS.studies, bb, catalog)!;
  const saved = { ...first, color: 3 };
  expect(lineLook(bb, first, 0).color).toBe(BOLLINGER[0]);
  expect(lineLook(bb, saved, 0).color).toBe(BOLLINGER[0]);
  expect(add([saved], bb, catalog)?.color).toBe(1);
  expect(add([first], sma, catalog)?.color).toBe(0);
  expect(lineLook({ ...bb, id: 'donchian' }, saved, 0).color).toBe(3);
});

it('restores moving average colours without changing dashes or requesting new data', () => {
  const averages = ['sma', 'ema', 'wma', 'vwma', 'volsma'];
  const studies = averages.map((id, i) => ({ key: id + ':20', color: i, lineColor: 5 - i }));
  const settings = settingsFrom({ settings: { studies } });
  expect(settings.studies).toEqual([...studies, volume]);
  expect(query(settings)).toEqual(query({ ...settings, studies: studies.map(({ key, color }) => ({ key, color })) }));
  for (const [i, study] of studies.entries()) {
    const indicator = def(averages[i]!, 'price', 20);
    const original = lineLook(indicator, { key: study.key, color: i }, 0);
    expect(lineLook(indicator, study, 0)).toEqual({ ...original, color: study.lineColor });
  }
});

it('ignores invalid colour overrides and leaves unrelated indicators alone', () => {
  for (const lineColor of [-1, 6, 1.5, '0', null]) {
    const studies = [{ key: 'sma:20', color: 1, lineColor }, { key: 'rsi:14', color: 0, lineColor: 2 }];
    expect(settingsFrom({ settings: { studies } }).studies).toEqual([{ key: 'sma:20', color: 1 }, { key: 'rsi:14', color: 0 }, volume]);
  }
});

it('restores independent moving average strokes in layouts and presets without changing the data query', () => {
  const studies = [...DEFAULTS.studies.slice(0, 3).map((s, i) => ({ ...s, lineWidth: i + 1, lineDash: (i + 2) % 3 })), volume];
  const settings = settingsFrom({ settings: { studies } });
  expect(settings.studies).toEqual(studies);
  expect(presetsFrom({ presets: [{ name: 'A', studies }] })).toEqual([{ name: 'A', studies }]);
  expect(query(settings)).toEqual(query(DEFAULTS));
  expect(lineLook(sma, DEFAULTS.studies[1]!, 0)).toEqual({ color: 1, width: 2, dash: 1 });
  for (const [i, study] of settings.studies.slice(0, 3).entries()) {
    expect(lineLook(sma, study, 0)).toEqual({ color: i, width: i + 1, dash: (i + 2) % 3 });
  }
});

it('drops invalid stroke values while retaining valid settings', () => {
  for (const value of [-1, 1.5, 5, '1', null]) {
    const studies = [{ key: 'ema:10', color: 2, lineColor: 0, lineWidth: value, lineDash: value }];
    expect(settingsFrom({ settings: { studies } }).studies).toEqual([{ key: 'ema:10', color: 2, lineColor: 0 }, volume]);
  }
  const studies = [{ key: 'sma:5', color: 1, lineWidth: 0, lineDash: 3 }, { key: 'rsi:14', color: 0, lineWidth: 4, lineDash: 2 }];
  expect(settingsFrom({ settings: { studies } }).studies).toEqual([{ key: 'sma:5', color: 1 }, { key: 'rsi:14', color: 0 }, volume]);
});
