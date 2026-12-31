<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import { onMount, untrack } from 'svelte';
  import type { Api, Assigned, Portfolio } from '#lib/api/client.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import { krw, pct, qty } from '#lib/format.ts';
  import { keepFocus } from '#lib/ui/focus.ts';
  import { rowId } from '#lib/watchlist/steps.svelte.ts';
  import AccountError from './AccountError.svelte';
  import { assume, carry, choiceKey, choiceLabel, CHOICES, same, type Holding } from './classification.ts';
  import { OFFLINE, problemText, type PortfolioStore } from './store.svelte.ts';

  let { api, store, onchart }: { api: Api; store: PortfolioStore; onchart: (s: Security) => void } = $props();

  // Assumptions live only here: nothing is stored until 저장, and a reload forgets them.
  let pending = $state.raw<Assigned[]>([]);
  let preview = $state.raw<Portfolio | null>(null);
  let previewError = $state('');
  let saveError = $state('');
  let latest = 0;

  async function runPreview() {
    const request = ++latest;
    preview = null; // never show the previous assumption's numbers beside a new one
    previewError = '';
    const id = store.data?.snapshotId;
    if (!id || !pending.length) return;
    let result: Portfolio | null = null;
    let failed = '';
    try {
      const { data, error, response } = await api.POST('/api/v1/snapshots/{id}/analytics', {
        params: { path: { id } },
        body: { assumptions: pending }
      });
      if (data) result = data;
      else failed = problemText(error, response);
    } catch {
      failed = OFFLINE;
    }
    if (request !== latest) return; // a newer choice is on its way
    preview = result;
    previewError = failed;
  }

  function setPending(next: Assigned[]) {
    pending = next;
    saveError = '';
    runPreview();
  }

  // A new snapshot or a saved classification: preview against the new record.
  $effect(() => {
    const recorded = store.data;
    if (recorded)
      untrack(() => {
        pending = carry(pending, recorded);
        runPreview();
      });
  });

  async function save(a: Assigned) {
    saveError = await store.classify(a);
  }
  async function useRules(h: Holding) {
    saveError = await store.unclassify(h.market, h.code);
  }

  let root: HTMLElement;
  /** The button pressed goes away, so the focus goes to the choice in the same row. */
  const stay = (h: Holding, action: unknown) => keepFocus(root, action, `[data-row="${CSS.escape(rowId(h))}"] [popovertarget]`);

  onMount(() => store.open());

  // Cash has no class to choose, but the exposures above count it.
  const CASH = [['원화 현금', 'trackA', 'krw_cash'], ['달러 현금', 'trackB', 'usd_cash']] as const;

  const ROWS: { id: string; label: string; value: (p: Portfolio) => string }[] = [
    { id: 'usd', label: '달러 노출', value: (p) => pct(p.currencyExposure.usdEffectivePct) },
    { id: 'krw', label: '원화 노출', value: (p) => pct(p.currencyExposure.krwEffectivePct) },
    { id: 'global', label: '해외 기초자산', value: (p) => pct(p.geography.globalUnderlyingPct) },
    { id: 'total', label: '총자산', value: (p) => `${krw(p.totalKrw)}원` }
  ];
  const button = 'btn';
</script>

<div bind:this={root} class="h-full overflow-auto p-3 text-[13px] text-foreground/85">
  <AccountError {store} />

  {#if store.data}
    {const data = $derived(store.data)}
    <div class="mb-1 flex min-h-6 flex-wrap items-center gap-2">
      <h2 class="font-medium text-foreground">분류를 바꾸면 달라지는 것</h2>
      {#if pending.length}
        <span class="badge border border-dashed border-input text-foreground" data-testid="assumed">가정 {pending.length}건 · 저장 안 됨</span>
        <button class={button} onclick={() => keepFocus(root, setPending([]), 'tbody [popovertarget]')} disabled={store.busy}>가정 모두 지우기</button>
      {/if}
    </div>
    {#if previewError}
      <p role="alert" class="mb-2 text-danger">
        가정을 계산하지 못했습니다: {previewError}
        <button class={button} onclick={runPreview}>다시 계산</button>
      </p>
    {/if}

    <div aria-live="polite">
      <dl class="mb-3 grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-2.5 tabular-nums">
        {#each ROWS as r (r.id)}
          <div class="card px-4 py-3">
            <dt class="text-xs text-muted-foreground">{r.label}</dt>
            <dd class="flex flex-wrap items-baseline gap-x-2">
              <span class={pending.length ? 'text-muted-foreground' : 'text-lg font-semibold tracking-tight text-foreground'} data-testid="recorded-{r.id}">{r.value(data)}</span>
              {#if pending.length}
                <span class="text-muted-foreground" aria-hidden="true">→</span>
                <span class="sr-only">가정 적용</span>
                <span class="text-lg font-semibold tracking-tight text-foreground" data-testid="assumed-{r.id}">{preview ? r.value(preview) : previewError ? '계산 못 함' : '계산 중…'}</span>
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
    </div>

    {#if data.quality.notices.length}
      <ul role="status" class="notice mb-3 list-disc pl-7">
        {#each data.quality.notices as n (n)}<li>{n}</li>{/each}
      </ul>
    {/if}
    {#if saveError}
      <p role="alert" class="mb-2 text-danger">분류를 바꾸지 못했습니다: {saveError}</p>
    {/if}

    <div class="card scroll-x">
    <table class="grid-table">
      <thead class="text-muted-foreground">
        <tr class="text-left">
          <th>종목</th>
          <th class="text-right">수량</th>
          <th class="text-right">비중</th>
          <th>분류</th>
          <th>근거</th>
          <th><span class="sr-only">동작</span></th>
        </tr>
      </thead>
      <tbody>
        {#each data.holdings as h (h.market + h.code)}
          {const assumed = $derived(pending.find((p) => same(p, h)))}
          {const manual = $derived(data.manual.some((m) => same(m, h)))}
          <tr data-row={rowId(h)} data-testid="classify-{h.code}">
            <td>
              <button class="link" title="차트 열기" onclick={() => onchart({ market: h.market, code: h.code, name: h.name })}>{h.name}</button>
              {#if h.code !== h.name}<span class="ml-1 text-muted-foreground">{h.code}</span>{/if}
            </td>
            <td class="text-right" data-testid="qty">{qty(h.quantity)}</td>
            <td class="text-right">{pct(h.portfolioWeightPct)}</td>
            <td>
              <Dropdown
                label="{h.name} 분류"
                class="w-54"
                options={CHOICES[h.market].map((c) => ({ id: choiceKey(c), label: c.label }))}
                value={choiceKey(assumed ?? h)}
                onchange={(key) => setPending(assume(pending, h, key))}
                disabled={store.busy}
              />
              {#if assumed}<p class="mt-0.5 text-muted-foreground">기록: {choiceLabel(h.market, choiceKey(h))}</p>{/if}
            </td>
            <td class="whitespace-nowrap" data-testid="basis">
              {#if assumed}<span class="badge border border-dashed border-input text-foreground">가정</span>
              {:else}{manual ? '수동' : '규칙'}{/if}
            </td>
            <td class="text-right whitespace-nowrap">
              {#if assumed}
                <button class={button} aria-label="{h.name} 분류 저장" onclick={() => stay(h, save(assumed))} disabled={store.busy}>저장</button>
                <button
                  class={button}
                  aria-label="{h.name} 가정 취소"
                  onclick={() => stay(h, setPending(pending.filter((p) => p !== assumed)))}
                  disabled={store.busy}>취소</button
                >
              {:else if manual}
                <button class={button} aria-label="{h.name} 규칙으로 되돌리기" onclick={() => stay(h, useRules(h))} disabled={store.busy}
                  >규칙으로 되돌리기</button
                >
              {/if}
            </td>
          </tr>
        {/each}
        {#each CASH as [label, track, id] (id)}
          <tr>
            <td>{label}</td><td></td>
            <td class="text-right">{pct(data[track].assetClasses.find((a) => a.assetClass === id)?.portfolioWeightPct)}</td>
            <td colspan="3" class="text-muted-foreground">현금 · 바꿀 수 없음</td>
          </tr>
        {/each}
      </tbody>
    </table>
    </div>
    <p class="mt-2.5 text-xs text-muted-foreground">달러 노출에는 달러 현금과, 원화로 샀어도 달러에 따라 움직이는 자산이 들어갑니다. 저장한 분류는 모든 스냅샷을 읽을 때 적용됩니다. 스냅샷에 기록된 수량과 가격은 바뀌지 않습니다.</p>
  {:else if !store.error}
    <p class="text-muted-foreground">불러오는 중…</p>
  {/if}
</div>
