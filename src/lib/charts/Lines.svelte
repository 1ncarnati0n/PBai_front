<script lang="ts">
  import Icon from '#lib/ui/Icon.svelte';
  import type { ChartLine } from '#lib/api/client.ts';
  import type { ChartStore } from './store.svelte.ts';

  // Every line in words: the way to one without a mouse, and to an exact price.
  let { store, selected = $bindable(), price, onclose }: { store: ChartStore; selected: string; price: (v: string) => string; onclose: () => void } = $props();

  const NAME = { horizontal: '수평선', trend: '추세선' };
  const chosen = $derived(store.lines.find((l) => l.id === selected));
  const title = (l: ChartLine) => `${NAME[l.kind]} ${l.points.map((p) => price(p.price)).join(' → ')}`;

  function reprice(line: ChartLine, i: number, input: HTMLInputElement) {
    const v = input.value;
    if (!(+v > 0)) return void (input.value = line.points[i]!.price);
    if (v !== line.points[i]!.price) store.saveLine({ ...line, points: line.points.map((p, j) => (j === i ? { ...p, price: v } : p)) });
  }
</script>

<div class="mx-4 mb-2 rounded-[10px] bg-muted/60 py-1 pr-1 pl-3 text-xs" data-testid="lines">
  <div class="flex items-start gap-2">
    <ul class="flex max-h-18 min-h-7 flex-1 flex-wrap items-center gap-1 overflow-auto" aria-label="그은 선">
      {#each store.lines as l (l.id)}
        <li><button class="btn min-h-6 px-2 tabular-nums {l.id === selected ? 'bg-popover!' : 'font-normal'}" aria-pressed={l.id === selected} onclick={() => (selected = l.id === selected ? '' : l.id)}>{title(l)}</button></li>
      {:else}
        <li class="text-muted-foreground">그은 선이 없습니다.</li>
      {/each}
      {#if store.erased}
        <li role="status" class="flex items-center gap-1 text-muted-foreground">
          {NAME[store.erased.kind]}을 지웠습니다. <button class="btn min-h-6 px-2 underline underline-offset-2" onclick={() => store.restoreLine()}>되돌리기</button>
        </li>
      {/if}
    </ul>
    <button class="btn px-2" aria-label="선 목록 닫기" title="닫기" onclick={onclose}><Icon name="close" size={14} /></button>
  </div>
  {#if chosen}
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 py-1 text-muted-foreground" role="group" aria-label="고른 선">
      {#each chosen.points as p, i (chosen.id + i)}
        <label class="flex items-center gap-1.5">
          {chosen.kind === 'horizontal' ? '가격' : p.date}
          <input
            type="number"
            step="any"
            min="0"
            class="field w-28 tabular-nums"
            value={p.price}
            aria-label={chosen.kind === 'horizontal' ? '수평선 가격' : `${i ? '끝' : '시작'} 점 가격`}
            onchange={(e) => reprice(chosen, i, e.currentTarget)}
          />
        </label>
      {/each}
      <button class="btn" onclick={() => store.removeLine(chosen)}>지우기</button>
      <span class="@max-3xl:hidden">끌어서 옮기고, Delete로 지웁니다.</span>
    </div>
  {/if}
</div>
