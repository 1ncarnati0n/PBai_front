<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import type { ChartLine } from '#lib/api/client.ts';
  import type { ChartStore } from './store.svelte.ts';

  // Every line in words: the way to one without a mouse, and to an exact price.
  let { store, selected = $bindable(), price, onclose }: { store: ChartStore; selected: string; price: (v: string) => string; onclose: () => void } = $props();

  const NAME = { horizontal: '수평선', trend: '추세선' };
  const chosen = $derived(store.lines.find((l) => l.id === selected));
  const title = (l: ChartLine) => `${NAME[l.kind]} ${l.points.map((p) => price(p.price)).join(' → ')}`;

  let root: HTMLElement;
  async function keep(action: unknown, place: string) {
    await action;
    await tick();
    if (document.activeElement === document.body) root?.querySelector<HTMLElement>(place)?.focus();
  }
  const remove = (l: ChartLine) => keep(store.removeLine(l), '[data-undo]');
  const undo = () => keep(store.restoreLine(), 'li:last-child button');
  function keys(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (selected) selected = '';
      else onclose();
    } else if (chosen && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault();
      remove(chosen);
    }
  }

  function reprice(line: ChartLine, i: number, input: HTMLInputElement) {
    const v = input.value;
    if (!(+v > 0)) return void (input.value = line.points[i]!.price);
    if (v !== line.points[i]!.price) store.saveLine({ ...line, points: line.points.map((p, j) => (j === i ? { ...p, price: v } : p)) });
  }
</script>

<!-- One row, as high as the hint while drawing: the chart must not move under a line just put. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div bind:this={root} class="mx-4 mb-2 flex h-9 items-center gap-2 rounded-[10px] bg-muted/60 pr-1 pl-2 text-xs" data-testid="lines" onkeydown={keys}>
  <ul class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:thin]" aria-label="그은 선">
    {#each store.lines as l (l.id)}
      <li><button class="btn min-h-6 px-2 tabular-nums {l.id === selected ? 'bg-popover!' : 'font-normal'}" aria-pressed={l.id === selected} onclick={() => (selected = l.id === selected ? '' : l.id)} {@attach (el) => { if (l.id === selected) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}>{title(l)}</button></li>
    {/each}
  </ul>
  {#if store.erased}
    <span role="status" class="flex shrink-0 items-center gap-1 text-muted-foreground">
      {NAME[store.erased.kind]}을 지웠습니다. <button class="btn min-h-6 px-2 underline underline-offset-2" data-undo onclick={undo}>되돌리기</button>
    </span>
  {/if}
  {#if chosen}
    <div class="flex shrink-0 items-center gap-x-2 text-muted-foreground" role="group" aria-label="고른 선" title="끌어서 옮기고, Delete로 지웁니다.">
      {#each chosen.points as p, i (chosen.id + i)}
        <label class="flex items-center gap-1.5">
          <span class="@max-4xl:hidden">{chosen.kind === 'horizontal' ? '가격' : p.date}</span>
          <input
            type="number"
            step="any"
            min="0"
            class="field w-24 tabular-nums"
            value={p.price}
            title={p.date}
            aria-label={chosen.kind === 'horizontal' ? '수평선 가격' : `${i ? '끝' : '시작'} 점 가격`}
            onchange={(e) => reprice(chosen, i, e.currentTarget)}
          />
        </label>
      {/each}
      <button class="btn px-2" title="지우기 (Delete)" onclick={() => remove(chosen)}>지우기</button>
    </div>
  {/if}
  <button class="btn px-2" aria-label="선 목록 닫기" title="닫기" onclick={onclose}><Icon name="close" size={14} /></button>
</div>
