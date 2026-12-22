<script lang="ts">
  import type { ChangeView, Portfolio } from '#lib/api/client.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import { krw, native, pct, qty, signClass, usd } from '#lib/format.ts';
  import type { PortfolioStore } from './store.svelte.ts';

  type Holding = NonNullable<ChangeView['change']>['holdings'][number];

  let { store, data, onchart }: { store: PortfolioStore; data: Portfolio; onchart: (s: Security) => void } = $props();
  const STATUS: Record<Holding['status'], string> = { held: '', new: '새로 삼', sold: '모두 팖', restated: '분할·병합으로 보임' };

  let from = $state(''); // '' lets the backend choose
  let view = $state.raw<ChangeView | null>(null);
  let failed = $state('');
  let retries = $state(0);

  const when = (at: string) => new Date(at).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });

  // Again after 새로고침, and after a correction of the groups or limits: `data` is replaced each time.
  $effect(() => {
    void retries;
    const [id, start] = [data.snapshotId, from];
    let stale = false;
    store.change(id, start).then((r) => {
      if (stale) return;
      failed = r.error;
      view = r.view;
    });
    return () => (stale = true);
  });
  const c = $derived(view?.change);
</script>

{#if failed}
  <p role="alert" class="mb-2 text-red-300">변화를 읽지 못했습니다: {failed}</p>
  <button class="min-h-6 rounded px-2 text-zinc-200 hover:bg-zinc-700" onclick={() => retries++}>다시 시도</button>
{:else if !view}
  <p class="text-zinc-400">불러오는 중…</p>
{:else}
  {#if view.baselines.length}
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <label for="change-from">비교할 기록</label>
      <select
        id="change-from"
        class="min-h-6 rounded border border-zinc-500 bg-zinc-900 px-1 text-zinc-100"
        value={view.from?.snapshotId ?? ''}
        onchange={(e) => (from = e.currentTarget.value)}
      >
        {#each view.baselines as b (b.snapshotId)}<option value={b.snapshotId}>{when(b.capturedAt)}</option>{/each}
      </select>
      <span class="text-zinc-400">→ {when(view.to.capturedAt)}</span>
    </div>
  {/if}

  {#if view.state === 'withheld'}
    <p role="status" class="mb-3 rounded border border-amber-500/40 bg-amber-500/10 px-3 py-2 whitespace-pre-line text-amber-100">
      자료가 빠져 변화를 계산하지 않았습니다. {view.reason}
    </p>
  {:else if view.state === 'no_baseline'}
    <p class="text-zinc-400">아직 비교할 기록이 없습니다. 새로고침할 때마다 기록이 하나씩 쌓이고, 다음 기록부터 비교할 수 있습니다.</p>
  {/if}

  {#if c}
    <dl class="mb-1 flex flex-wrap gap-x-6 gap-y-2 tabular-nums" data-testid="change-total">
      <div>
        <dt class="text-zinc-400">총자산 변화</dt>
        <dd class="text-xl font-semibold {signClass(c.totalKrw)}">{krw(c.totalKrw, true)}원</dd>
        <dd class="text-zinc-400">{krw(c.fromTotalKrw)} → {krw(c.toTotalKrw)}</dd>
      </div>
      <div>
        <dt class="text-zinc-400">가격</dt>
        <dd class="text-sm {signClass(c.priceKrw)}">{krw(c.priceKrw, true)}원</dd>
      </div>
      <div>
        <dt class="text-zinc-400">환율</dt>
        <dd class="text-sm {signClass(c.fxKrw)}">{krw(c.fxKrw, true)}원</dd>
        <dd class="text-zinc-400">{usd(c.fromFxUsdKrw)} → {usd(c.toFxUsdKrw)}</dd>
      </div>
      <div>
        <dt class="text-zinc-400">입출금 등 나머지</dt>
        <dd class="text-sm {signClass(c.otherKrw)}">{krw(c.otherKrw, true)}원</dd>
      </div>
    </dl>
    <p class="mb-3 text-zinc-400">
      나머지에는 입출금, 배당, 세금·수수료, 새로 산 뒤나 모두 팔기 전의 가격 변화가 섞여 있습니다. 국내 상장 해외 ETF의 환율 영향은 가격에 들어 있습니다.
    </p>

    <h3 class="text-sm font-medium text-zinc-100">종목</h3>
    {#if c.holdings.length}
      <table class="mb-4 w-full tabular-nums" aria-label="종목별 변화">
        <thead class="text-zinc-400">
          <tr class="border-b border-zinc-800 text-right [&>th]:px-2 [&>th]:py-1 [&>th]:font-normal">
            <th class="text-left">종목</th>
            <th>수량</th>
            <th>평가 변화(원)</th>
            <th>가격</th>
            <th>환율</th>
            <th>사고판 금액</th>
          </tr>
        </thead>
        <tbody>
          {#each c.holdings as h (h.market + h.code)}
            <tr class="border-b border-zinc-900 text-right [&>td]:px-2 [&>td]:py-1">
              <td class="text-left">
                <button
                  class="min-h-6 rounded text-left text-zinc-100 underline decoration-zinc-600 underline-offset-2 hover:decoration-zinc-100"
                  title="차트 열기"
                  onclick={() => onchart({ market: h.market, code: h.code, name: h.name })}>{h.name}</button
                >
                {#if STATUS[h.status]}<span class="ml-1 rounded bg-zinc-700 px-1 whitespace-nowrap text-zinc-100">{STATUS[h.status]}</span>{/if}
              </td>
              <td>{h.fromQuantity === h.toQuantity ? qty(h.toQuantity) : `${qty(h.fromQuantity)} → ${qty(h.toQuantity)}`}</td>
              <td class={signClass(h.changeKrw)}>{krw(h.changeKrw, true)}</td>
              <td class={signClass(h.priceKrw)}>{krw(h.priceKrw, true)}</td>
              <td class={signClass(h.fxKrw)}>{krw(h.fxKrw, true)}</td>
              <td>{krw(h.tradeKrw, true)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="mb-4 text-zinc-400">달라진 종목이 없습니다.</p>
    {/if}

    <h3 class="text-sm font-medium text-zinc-100">현금</h3>
    <ul class="mb-4 tabular-nums">
      {#each c.cash as m (m.currency)}
        <li>{m.currency === 'KRW' ? '원화' : '달러'} {native(m.from, m.currency)} → {native(m.to, m.currency)}</li>
      {/each}
    </ul>

    <h3 class="text-sm font-medium text-zinc-100">자산별 노출 (배수 반영)</h3>
    <ul class="tabular-nums" aria-label="자산별 노출 변화">
      {#each c.underlyings as u (u.id)}
        <li class="flex max-w-md gap-3 py-0.5">
          <span class="flex-1">{u.label}</span>
          <span class="text-zinc-400">{u.fromPct == null ? '배수 모름' : pct(u.fromPct)} → {u.toPct == null ? '배수 모름' : pct(u.toPct)}</span>
          <span class="w-20 text-right text-zinc-100">{u.changePct == null ? '모름' : `${pct(u.changePct, true)}p`}</span>
        </li>
      {/each}
    </ul>
  {/if}
  {#if view.skipped}<p class="mt-3 text-zinc-400">현금이나 환율이 빠진 이전 기록 {view.skipped}개는 비교 목록에서 뺐습니다.</p>{/if}
{/if}
