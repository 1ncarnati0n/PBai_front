import type { IChartApi, IPrimitivePaneRenderer, ISeriesApi, ISeriesPrimitive, ISeriesPrimitiveAxisView, Logical, PrimitiveHoveredItem, SeriesAttachedParameter, Time } from 'lightweight-charts';
import type { ChartLine } from '#lib/api/client.ts';
import type { Interval } from './studies.ts';

export type Point = ChartLine['points'][number];
export type Kind = ChartLine['kind'];
export type Part = 'a' | 'b' | 'line';
/** A line in places on the chart: bar indexes, and numbers that only place pixels. */
export type Placed = { id: string; kind: Kind; at: [number, number][]; label: string };

const DAY = 86_400_000;
// Calendar days one bar covers, for a point from before the first bar.
const PER_BAR: Record<Interval, number> = { day: 7 / 5, week: 7, month: 30.44 };

/** The bar a date falls in. A date before every bar gets about the place it would have had. */
export function placeOf(bars: { date: string }[], date: string, interval: Interval): number {
  const first = bars[0]?.date;
  if (!first) return 0;
  if (date < first) return -Math.max(1, Math.round((Date.parse(first) - Date.parse(date)) / DAY / PER_BAR[interval]));
  let [low, high] = [0, bars.length - 1];
  while (low < high) {
    const mid = (low + high + 1) >> 1;
    if (bars[mid]!.date <= date) low = mid;
    else high = mid - 1;
  }
  return low;
}

/** How far a place is from the line through a and b, which goes on to the right. */
export function distance([x, y]: [number, number], [ax, ay]: [number, number], [bx, by]: [number, number]): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

const NEAR = 6;
const HANDLE = 4;

/** Draws the user's lines over the candles, and says which one is at a place. */
export class LineMarks implements ISeriesPrimitive<Time> {
  #lines: Placed[] = [];
  #selected = '';
  #ink = { line: '', back: '' };
  #idle = true;
  #chart: IChartApi | undefined;
  #series: ISeriesApi<'Candlestick'> | undefined;
  #redraw: (() => void) | undefined;
  #views = [{ zOrder: () => 'top' as const, renderer: (): IPrimitivePaneRenderer => ({ draw: (target) => this.#draw(target) }) }];
  #labels: ISeriesPrimitiveAxisView[] = [];

  set(lines: Placed[], selected: string, ink: { line: string; back: string }, idle: boolean) {
    this.#lines = lines;
    this.#selected = selected;
    this.#ink = ink;
    this.#idle = idle;
    this.#labels = lines
      .filter((l) => l.kind === 'horizontal')
      .map((l) => ({
        coordinate: () => this.#series?.priceToCoordinate(l.at[0]![1]) ?? -100,
        text: () => l.label,
        textColor: () => ink.back,
        backColor: () => ink.line
      }));
    this.#redraw?.();
  }
  attached(p: SeriesAttachedParameter<Time>) {
    this.#chart = p.chart as IChartApi;
    this.#series = p.series as ISeriesApi<'Candlestick'>;
    this.#redraw = p.requestUpdate;
  }
  detached() {
    this.#chart = this.#series = this.#redraw = undefined;
  }
  paneViews() {
    return this.#views;
  }
  priceAxisViews() {
    return this.#labels;
  }
  /** For the cursor only. */
  hitTest(x: number, y: number): PrimitiveHoveredItem | null {
    const on = this.#idle && this.hit(x, y);
    return on ? { externalId: on.id, zOrder: 'top', cursorStyle: on.part === 'line' ? 'pointer' : 'grab' } : null;
  }

  /** The line at a place, the one drawn last first; the ends of the selected one come before all. */
  hit(x: number, y: number): { id: string; part: Part } | null {
    const chosen = this.#lines.find((l) => l.id === this.#selected);
    if (chosen?.kind === 'trend') {
      const i = this.#pixels(chosen)?.findIndex(([px, py]) => Math.hypot(px - x, py - y) <= HANDLE + 5) ?? -1;
      if (i >= 0) return { id: chosen.id, part: i ? 'b' : 'a' };
    }
    for (const l of this.#lines.toReversed()) {
      const p = this.#pixels(l);
      if (!p) continue;
      const far = l.kind === 'horizontal' ? Math.abs(p[0]![1] - y) : p[1] ? distance([x, y], p[0]!, p[1]) : Infinity;
      if (far <= NEAR) return { id: l.id, part: 'line' };
    }
    return null;
  }

  #pixels(l: Placed): [number, number][] | null {
    const out: [number, number][] = [];
    for (const [i, price] of l.at) {
      const x = this.#chart?.timeScale().logicalToCoordinate(i as Logical);
      const y = this.#series?.priceToCoordinate(price);
      if (x == null || y == null) return null;
      out.push([x, y]);
    }
    return out;
  }

  #draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
    target.useMediaCoordinateSpace(({ context: c, mediaSize: { width } }) => {
      c.strokeStyle = this.#ink.line;
      const stroke = (from: [number, number], to: [number, number], dash: number[]) => {
        c.setLineDash(dash);
        c.beginPath();
        c.moveTo(...from);
        c.lineTo(...to);
        c.stroke();
      };
      for (const l of this.#lines) {
        const p = this.#pixels(l);
        if (!p) continue;
        const chosen = l.id === this.#selected;
        c.lineWidth = chosen ? 2.5 : 1.5;
        const [a, b] = p as [[number, number], [number, number] | undefined];
        if (l.kind === 'horizontal') stroke([0, a[1]], [width, a[1]], []);
        else if (b) {
          stroke(a, b, []);
          // Beyond the second point it is only a guess of how it goes on.
          if (b[0] < width && b[0] > a[0]) stroke(b, [width, b[1] + ((b[1] - a[1]) / (b[0] - a[0])) * (width - b[0])], [5, 4]);
        }
        if (!chosen && b) continue;
        if (!chosen && l.kind === 'horizontal') continue;
        c.setLineDash([]);
        c.fillStyle = this.#ink.back;
        c.lineWidth = 2;
        for (const [x, y] of l.kind === 'horizontal' ? [[width / 2, a[1]] as const] : p) {
          c.beginPath();
          c.arc(x, y, HANDLE, 0, Math.PI * 2);
          c.fill();
          c.stroke();
        }
      }
      c.setLineDash([]);
    });
  }
}
