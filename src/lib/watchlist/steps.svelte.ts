import { tick } from 'svelte';
import type { ChartStore, Security } from '#lib/charts/store.svelte.ts';
import { sameSecurity } from './store.svelte.ts';

export const rowId = (s: Pick<Security, 'market' | 'code'>) => `${s.market}:${s.code}`;

type List = { root: () => HTMLElement; items: () => Security[]; chart: () => ChartStore; onchart: (s: Security) => void };

/** Goes through a list of securities by key, with the chart following. A row is marked data-row, its button data-name. */
export class Steps {
  // The security gone to by key. Its chart opens once the keys rest, so passing by does not download it.
  #going = $state.raw<Security | null>(null);
  #opening: ReturnType<typeof setTimeout> | undefined;
  #list: List;

  constructor(list: List) {
    this.#list = list;
  }

  get current(): Security | null {
    return this.#going ?? this.#list.chart().security;
  }

  row(s: Security) {
    return this.#list.root().querySelector<HTMLElement>(`[data-row="${CSS.escape(rowId(s))}"]`);
  }

  go(e: KeyboardEvent, from: Security | null) {
    const items = this.#list.items();
    const at = items.findIndex((w) => sameSecurity(w, from));
    const to = { ArrowUp: at < 0 ? items.length - 1 : at - 1, ArrowDown: at + 1, Home: 0, End: items.length - 1 }[e.key];
    if (to === undefined || !items.length) return;
    e.preventDefault();
    const w = items[to];
    if (!w) return;
    const inside = this.#list.root().contains(document.activeElement);
    const focus = () => inside && this.row(w)?.querySelector<HTMLElement>('[data-name]')?.focus();
    focus();
    this.row(w)?.scrollIntoView({ block: 'nearest' });
    this.#going = w;
    clearTimeout(this.#opening);
    this.#opening = setTimeout(() => {
      this.#going = null;
      this.#list.onchart({ market: w.market, code: w.code, name: w.name });
      focus(); // opening the panel can take it
    }, 150);
  }

  /** Alt with an arrow works from anywhere, a chart in full view too, but not while typing or in a window. */
  anywhere(e: KeyboardEvent) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    if ((e.target as HTMLElement).closest?.('input, textarea, select, dialog, [popover], [popovertarget]')) return;
    this.go(e, this.current);
  }

  /** Runs an action whose button goes away or is off meanwhile, then gives the lost focus to where work goes on. */
  async keep(action: unknown, ...places: string[]) {
    await action;
    await tick();
    if (document.activeElement && document.activeElement !== document.body) return;
    for (const place of places) {
      const el = this.#list.root().querySelector<HTMLElement>(place);
      if (el) return el.focus();
    }
  }

  stop() {
    clearTimeout(this.#opening);
  }
}
