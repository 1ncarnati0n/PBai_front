import { expect, it } from 'vitest';
import type { Indicator } from '#lib/api/client.ts';
import { add, DEFAULTS, lineLook, paramError, presetsFrom, settingsFrom, type Study } from './studies.ts';

const def = (id: string, pane: Indicator['pane'], ...defaults: number[]) =>
  ({ id, pane, group: 'trend', params: defaults.map((d) => ({ label: '기간', default: d, min: 1, max: 22, step: 1 })), lines: [{ id: 'value', label: '', kind: 'line' }] }) as unknown as Indicator;
const [sma, rsi, obv] = [def('sma', 'price', 20), def('rsi', 'own', 14), def('obv', 'own')];
const catalog = [sma, rsi, obv];

it('reads saved settings and drops what it cannot use', () => {
  expect(settingsFrom(undefined)).toEqual(DEFAULTS);
  expect(settingsFrom({ settings: 'x' })).toEqual(DEFAULTS);
  const studies = [{ key: 'bb:20:2.5', color: 3, hidden: true }, { key: 'bb:20:2.5', color: 1 }, { key: 'x y', color: 0 }, { key: 'sma:5' }, null];
  expect(settingsFrom({ settings: { interval: 'year', style: 'constructor', palette: 'invalid', log: true, studies } })).toEqual({ interval: 'day', style: 'candle', palette: 'kr', log: true, studies: [studies[0]] });
  expect(settingsFrom({ settings: { style: 'heikin', palette: 'us' } })).toMatchObject({ style: 'heikin', palette: 'us' });
  expect(settingsFrom({ settings: { interval: 'week', studies: [] } }).studies).toEqual([]); // the user removed them all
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
  expect(presetsFrom({ presets: [{ name: 'A', studies: [...studies, { key: 3 }] }, { name: '', studies }, { name: 'B' }, null] })).toEqual([{ name: 'A', studies }]);
  expect(presetsFrom(undefined)).toEqual([]);
});
