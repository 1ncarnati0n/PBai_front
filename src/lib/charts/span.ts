import type { IChartApi, IPrimitivePaneRenderer, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';

/** Shades the bars between two places over the whole height, for measuring. */
export class SpanMark implements ISeriesPrimitive<Time> {
  #ends: [number, number] | null = null;
  #color = '';
  #chart: IChartApi | undefined;
  #redraw: (() => void) | undefined;
  #views = [{ zOrder: () => 'bottom' as const, renderer: (): IPrimitivePaneRenderer => ({ draw: (target) => this.#draw(target) }) }];

  set(ends: [number, number] | null, color: string) {
    this.#ends = ends;
    this.#color = color;
    this.#redraw?.();
  }
  attached(p: SeriesAttachedParameter<Time>) {
    this.#chart = p.chart as IChartApi;
    this.#redraw = p.requestUpdate;
  }
  detached() {
    this.#chart = this.#redraw = undefined;
  }
  paneViews() {
    return this.#views;
  }

  #draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
    if (!this.#ends) return;
    const [a, b] = this.#ends.map((i) => this.#chart?.timeScale().logicalToCoordinate(i as Logical));
    if (a == null || b == null) return;
    target.useMediaCoordinateSpace(({ context: c, mediaSize: { height } }) => {
      c.fillStyle = this.#color + '1f';
      c.fillRect(Math.min(a, b), 0, Math.abs(b - a), height);
      c.fillStyle = this.#color;
      for (const x of [a, b]) c.fillRect(Math.round(x), 0, 1, height);
    });
  }
}
