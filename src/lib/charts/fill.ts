import type { IChartApi, IPrimitivePaneRenderer, ISeriesApi, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';

type Edge = (number | null)[]; // by bar index

/** Shades the gap between two lines, for bands and the Ichimoku cloud. */
export class Fill implements ISeriesPrimitive<Time> {
  #a: Edge;
  #b: Edge;
  #color: string;
  #chart: IChartApi | undefined;
  #series: ISeriesApi<'Line'> | undefined;
  #views = [{ zOrder: () => 'bottom' as const, renderer: (): IPrimitivePaneRenderer => ({ draw: (target) => this.#draw(target) }) }];

  constructor(a: Edge, b: Edge, color: string) {
    this.#a = a;
    this.#b = b;
    this.#color = color;
  }

  attached(p: SeriesAttachedParameter<Time>) {
    this.#chart = p.chart as IChartApi;
    this.#series = p.series as ISeriesApi<'Line'>;
  }
  detached() {
    this.#chart = this.#series = undefined;
  }
  paneViews() {
    return this.#views;
  }

  #draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
    const scale = this.#chart?.timeScale();
    const range = scale?.getVisibleLogicalRange();
    if (!scale || !range || !this.#series) return;
    const from = Math.max(0, Math.floor(range.from) - 1);
    const to = Math.min(this.#a.length - 1, Math.ceil(range.to) + 1);
    target.useMediaCoordinateSpace(({ context: c }) => {
      c.fillStyle = this.#color;
      let run: [number, number, number][] = [];
      const flush = () => {
        if (run.length > 1) {
          c.beginPath();
          for (const [x, y] of run) c.lineTo(x, y);
          for (const [x, , y] of run.reverse()) c.lineTo(x, y);
          c.closePath();
          c.fill();
        }
        run = [];
      };
      for (let i = from; i <= to; i++) {
        const [a, b] = [this.#a[i], this.#b[i]];
        const x = scale.logicalToCoordinate(i as Logical);
        const ya = a == null ? null : this.#series!.priceToCoordinate(a);
        const yb = b == null ? null : this.#series!.priceToCoordinate(b);
        if (x === null || ya === null || yb === null) flush();
        else run.push([x, ya, yb]);
      }
      flush();
    });
  }
}
