<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { Api, Assigned, Portfolio } from '#lib/api/client.ts';
  import { krw, pct, qty } from '#lib/format.ts';
  import { assume, carry, choiceKey, choiceLabel, CHOICES, same, type Holding } from './classification.ts';
  import { OFFLINE, problemText, type PortfolioStore } from './store.svelte.ts';

  let { api, store }: { api: Api; store: PortfolioStore } = $props();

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

  onMount(() => store.open());

  const ROWS: { id: string; label: string; value: (p: Portfolio) => string }[] = [
    { id: 'usd', label: 'USD 실효 노출', value: (p) => pct(p.currencyExposure.usdEffectivePct) },
    { id: 'krw', label: 'KRW 실효 노출', value: (p) => pct(p.currencyExposure.krwEffectivePct) },
    { id: 'global', label: '해외 기초자산', value: (p) => pct(p.geography.globalUnderlyingPct) },
    { id: 'total', label: '총평가', value: (p) => `${krw(p.totalKrw)}원` }
  ];
  const button = 'min-h-6 rounded px-2 text-zinc-200 hover:bg-zinc-700 disabled:opacity-50';
</script>

<div class="h-full overflow-auto p-3 text-xs text-zinc-300">
  {#if store.error}
    <p role="alert" class="mb-2 text-red-300">포트폴리오를 읽지 못했습니다: {store.error}</p>
  {/if}

  {#if store.data}
    {const data = $derived(store.data)}
    <div class="mb-1 flex min-h-6 flex-wrap items-center gap-2">
      <h2 class="text-sm font-medium text-zinc-100">분류를 바꾸면 달라지는 것</h2>
      {#if pending.length}
        <span class="rounded border border-dashed border-zinc-400 px-1 text-zinc-100" data-testid="assumed">가정 {pending.length}건 · 저장 안 됨</span>
        <button class={button} onclick={() => setPending([])} disabled={store.busy}>가정 모두 지우기</button>
      {/if}
    </div>
    {#if previewError}
      <p role="alert" class="mb-2 text-red-300">
        가정을 계산하지 못했습니다: {previewError}
        <button class={button} onclick={runPreview}>다시 계산</button>
      </p>
    {/if}

    <div aria-live="polite">
      <table class="mb-4 tabular-nums">
        <thead class="text-zinc-400">
          <tr class="border-b border-zinc-700 text-right [&>th]:py-1 [&>th]:pr-6 [&>th]:font-normal">
            <th class="text-left">항목</th>
            <th>기록</th>
            {#if pending.length}<th>가정 적용</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each ROWS as r (r.id)}
            <tr class="text-right [&>*]:py-1 [&>*]:pr-6">
              <th class="text-left font-normal">{r.label}</th>
              <td data-testid="recorded-{r.id}">{r.value(data)}</td>
              {#if pending.length}
                <td class="font-medium text-zinc-100" data-testid="assumed-{r.id}">
                  {preview ? r.value(preview) : previewError ? '계산 못 함' : '계산 중…'}
                </td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if data.quality.notices.length}
      <ul role="status" class="mb-3 list-disc rounded border border-amber-500/40 bg-amber-500/10 py-2 pr-3 pl-6 text-amber-100">
        {#each data.quality.notices as n (n)}<li>{n}</li>{/each}
      </ul>
    {/if}
    {#if saveError}
      <p role="alert" class="mb-2 text-red-300">분류를 바꾸지 못했습니다: {saveError}</p>
    {/if}

    <table class="w-full tabular-nums">
      <thead class="text-zinc-400">
        <tr class="border-b border-zinc-700 text-left [&>th]:px-2 [&>th]:py-1 [&>th]:font-normal">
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
          <tr class="border-b border-zinc-800 [&>td]:px-2 [&>td]:py-1" data-testid="classify-{h.code}">
            <td>
              <span class="text-zinc-100">{h.name}</span>
              {#if h.code !== h.name}<span class="ml-1 text-zinc-400">{h.code}</span>{/if}
            </td>
            <td class="text-right" data-testid="qty">{qty(h.quantity)}</td>
            <td class="text-right">{pct(h.portfolioWeightPct)}</td>
            <td>
              <select
                aria-label="{h.name} 분류"
                class="min-h-6 rounded border border-zinc-500 bg-zinc-900 px-1 text-zinc-100 disabled:opacity-50"
                value={choiceKey(assumed ?? h)}
                onchange={(e) => setPending(assume(pending, h, e.currentTarget.value))}
                disabled={store.busy}
              >
                {#each CHOICES[h.market] as c (choiceKey(c))}<option value={choiceKey(c)}>{c.label}</option>{/each}
              </select>
              {#if assumed}<p class="mt-0.5 text-zinc-400">기록: {choiceLabel(h.market, choiceKey(h))}</p>{/if}
            </td>
            <td class="whitespace-nowrap" data-testid="basis">
              {#if assumed}<span class="rounded border border-dashed border-zinc-400 px-1 text-zinc-100">가정</span>
              {:else}{manual ? '수동' : '규칙'}{/if}
            </td>
            <td class="text-right whitespace-nowrap">
              {#if assumed}
                <button class={button} aria-label="{h.name} 분류 저장" onclick={() => save(assumed)} disabled={store.busy}>저장</button>
                <button
                  class={button}
                  aria-label="{h.name} 가정 취소"
                  onclick={() => setPending(pending.filter((p) => p !== assumed))}
                  disabled={store.busy}>취소</button
                >
              {:else if manual}
                <button class={button} aria-label="{h.name} 규칙으로 되돌리기" onclick={() => useRules(h)} disabled={store.busy}
                  >규칙으로 되돌리기</button
                >
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
    <p class="mt-2 text-zinc-400">저장한 분류는 모든 스냅샷을 읽을 때 적용됩니다. 스냅샷에 기록된 수량과 가격은 바뀌지 않습니다.</p>
  {:else if store.error}
    <button class={button} onclick={() => store.open()} disabled={store.busy}>다시 시도</button>
  {:else}
    <p class="text-zinc-400">불러오는 중…</p>
  {/if}
</div>
