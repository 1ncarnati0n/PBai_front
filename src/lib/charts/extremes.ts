import type { IPrimitivePaneRenderer, ISeriesPrimitive, Logical, SeriesAttachedParameter, Time } from 'lightweight-charts';

type Label = { index: number; value: number; text: string };

/** Keep the price readable over studies and inside the pane even at its edges. */
export class Extremes implements ISeriesPrimitive<Time> {
  #host?: SeriesAttachedParameter;
  #labels: Label[] = [];
  #ink = { line: '', back: '', edge: '' };
  #views = [{ zOrder: () => 'top' as const, renderer: (): IPrimitivePaneRenderer => ({ draw: (target) => this.#draw(target) }) }];

  attached(host: SeriesAttachedParameter) {
    this.#host = host;
  }
  detached() {
    this.#host = undefined;
  }
  paneViews() {
    return this.#views;
  }
  set(labels: Label[], ink: { line: string; back: string; edge: string }) {
    this.#labels = labels;
    this.#ink = ink;
    this.#host?.requestUpdate();
  }

  #draw(target: Parameters<IPrimitivePaneRenderer['draw']>[0]) {
    target.useMediaCoordinateSpace(({ context: c, mediaSize: { width, height } }) => {
      c.font = '11px system-ui, sans-serif';
      c.textBaseline = 'middle';
      for (const [i, label] of this.#labels.entries()) {
        const x = this.#host?.chart.timeScale().logicalToCoordinate(label.index as Logical);
        const y = this.#host?.series.priceToCoordinate(label.value);
        if (x == null || y == null || y < 0 || y > height) continue;
        const w = c.measureText(label.text).width + 12;
        const left = Math.max(1, Math.min(width - w - 1, x - w / 2));
        const top = Math.max(1, Math.min(height - 21, i === 0 ? y - 30 : y + 10));
        c.strokeStyle = this.#ink.line;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x, top + 10);
        c.stroke();
        c.fillStyle = this.#ink.back;
        c.strokeStyle = this.#ink.edge;
        c.beginPath();
        c.roundRect(left, top, w, 20, 5);
        c.fill();
        c.stroke();
        c.fillStyle = this.#ink.line;
        c.fillText(label.text, left + 6, top + 10);
      }
    });
  }
}
