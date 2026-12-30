<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import type { ChangeView, Portfolio, RestView } from '#lib/api/client.ts';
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

  // Again after a new read of the account, and after a correction of the groups or limits: `data` is replaced each time.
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

  // The broker's record is slower than the change itself, so it follows on its own.
  let rest = $state.raw<RestView | null>(null);
  let restFailed = $state('');
  $effect(() => {
    [rest, restFailed] = [null, ''];
    if (!view?.change || !view.from) return;
    let stale = false;
    store.changeRest(view.to.snapshotId, view.from.snapshotId).then((r) => {
      if (!stale) [rest, restFailed] = [r.view, r.error];
    });
    return () => (stale = true);
  });
</script>

{#if failed}
  <p role="alert" class="mb-2 text-danger">변화를 읽지 못했습니다: {failed}</p>
  <button class="btn" onclick={() => retries++}>다시 시도</button>
{:else if !view}
  <p class="text-muted-foreground">불러오는 중…</p>
{:else}
  {#if view.baselines.length}
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <label for="change-from">비교할 기록</label>
      <Dropdown
        id="change-from"
        label="비교할 기록"
        options={view.baselines.map((b) => ({ id: b.snapshotId, label: when(b.capturedAt) }))}
        value={view.from?.snapshotId}
        onchange={(id) => (from = id)}
      />
      <span class="text-muted-foreground">→ {when(view.to.capturedAt)}</span>
    </div>
  {/if}

  {#if view.state === 'withheld'}
    <p role="status" class="notice mb-3 whitespace-pre-line">
      자료가 빠져 변화를 계산하지 않았습니다. {view.reason}
    </p>
  {:else if view.state === 'no_baseline'}
    <p class="card px-4 py-6 text-center text-muted-foreground">아직 비교할 기록이 없습니다. 계좌를 새로 받을 때마다 기록이 하나씩 쌓이고, 다음 기록부터 비교할 수 있습니다.</p>
  {/if}

  {#if c}
    <dl class="mb-2 grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2.5 tabular-nums [&>div]:card [&>div]:px-4 [&>div]:py-3 [&_dt]:text-xs" data-testid="change-total">
      <div>
        <dt class="text-muted-foreground">총자산 변화</dt>
        <dd class="text-xl font-semibold tracking-tight {signClass(c.totalKrw)}">{krw(c.totalKrw, true)}원</dd>
        <dd class="text-xs text-muted-foreground">{krw(c.fromTotalKrw)} → {krw(c.toTotalKrw)}</dd>
      </div>
      <div>
        <dt class="text-muted-foreground">가격</dt>
        <dd class="text-lg font-semibold tracking-tight {signClass(c.priceKrw)}">{krw(c.priceKrw, true)}원</dd>
      </div>
      <div>
        <dt class="text-muted-foreground">환율</dt>
        <dd class="text-lg font-semibold tracking-tight {signClass(c.fxKrw)}">{krw(c.fxKrw, true)}원</dd>
        <dd class="text-xs text-muted-foreground">{usd(c.fromFxUsdKrw)} → {usd(c.toFxUsdKrw)}</dd>
      </div>
      <div>
        <dt class="text-muted-foreground">입출금 등 나머지</dt>
        <dd class="text-lg font-semibold tracking-tight {signClass(c.otherKrw)}">{krw(c.otherKrw, true)}원</dd>
      </div>
    </dl>
    <p class="mb-4 text-xs text-muted-foreground">
      국내 상장 해외 ETF의 환율 영향은 가격에 들어 있습니다.
    </p>

    <h3 class="font-medium text-foreground">입출금 등 나머지 {krw(c.otherKrw, true)}원</h3>
    <div class="mt-1 mb-4" data-testid="change-rest">
      {#if restFailed}
        <p role="status" class="text-muted-foreground">거래내역을 읽지 못해 나누지 못했습니다: {restFailed}</p>
      {:else if !rest}
        <p class="text-muted-foreground">거래내역으로 나누는 중…</p>
      {:else}
        {#if rest.decision.reason}<p role="status" class="notice mb-2 whitespace-pre-line">{rest.split ? '' : '나누지 않았습니다. '}{rest.decision.reason}</p>{/if}
        {#if rest.split}
          <dl class="max-w-md tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&>div]:py-0.5">
            <div><dt>넣은 돈 − 뺀 돈</dt><dd>{krw(rest.split.netPaidInKrw, true)}원</dd></div>
            <div><dt>배당 (세후)</dt><dd>{krw(rest.split.dividendsKrw, true)}원</dd></div>
            <div><dt>이자 (세후)</dt><dd>{krw(rest.split.interestKrw, true)}원</dd></div>
            <div><dt>낸 수수료 · 세금 (빠짐)</dt><dd>{krw(rest.split.costsKrw)}원</dd></div>
            <div><dt>매매에 따른 가격 변화</dt><dd>{krw(rest.split.tradePriceKrw, true)}원</dd></div>
            <div><dt>매매분 환차손익</dt><dd>{krw(rest.split.tradeFxKrw, true)}원</dd></div>
            <div><dt>달러 현금 변동분 환차손익</dt><dd>{krw(rest.split.cashFxKrw, true)}원</dd></div>
            <div><dt>환전 차액</dt><dd>{krw(rest.split.exchangeKrw, true)}원</dd></div>
            <div><dt>남은 금액</dt><dd>{krw(rest.split.restKrw, true)}원</dd></div>
          </dl>
          <p class="mt-1 text-xs text-muted-foreground">기장된 거래만 계산합니다. 수량이 맞지 않는 종목과 미결제 거래의 영향, 반올림 차이는 남은 금액에 포함될 수 있습니다.</p>
        {/if}
      {/if}
    </div>

    <h3 class="font-medium text-foreground">종목</h3>
    {#if c.holdings.length}
      <div class="card mt-2 mb-4 overflow-x-auto">
      <table class="grid-table" aria-label="종목별 변화">
        <thead class="text-muted-foreground">
          <tr class="text-right">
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
            <tr class="text-right">
              <td class="text-left">
                <button
                  class="link"
                  title="차트 열기"
                  onclick={() => onchart({ market: h.market, code: h.code, name: h.name })}>{h.name}</button
                >
                {#if STATUS[h.status]}<span class="ml-1 badge text-foreground">{STATUS[h.status]}</span>{/if}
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
      </div>
    {:else}
      <p class="mb-4 text-muted-foreground">달라진 종목이 없습니다.</p>
    {/if}

    <h3 class="mb-1 font-medium text-foreground">현금</h3>
    <ul class="mb-4 tabular-nums">
      {#each c.cash as m (m.currency)}
        <li>{m.currency === 'KRW' ? '원화' : '달러'} {native(m.from, m.currency)} → {native(m.to, m.currency)}</li>
      {/each}
    </ul>

    <h3 class="mb-1 font-medium text-foreground">자산별 노출 (배수 반영)</h3>
    <ul class="tabular-nums" aria-label="자산별 노출 변화">
      {#each c.underlyings as u (u.id)}
        <li class="flex max-w-md gap-3 py-0.5">
          <span class="flex-1">{u.label}</span>
          <span class="text-muted-foreground">{u.fromPct == null ? '배수 모름' : pct(u.fromPct)} → {u.toPct == null ? '배수 모름' : pct(u.toPct)}</span>
          <span class="w-20 text-right text-foreground">{u.changePct == null ? '모름' : `${pct(u.changePct, true)}p`}</span>
        </li>
      {/each}
    </ul>
  {/if}
  {#if view.skipped}<p class="mt-3 text-muted-foreground">현금이나 환율이 빠진 이전 기록 {view.skipped}개는 비교 목록에서 뺐습니다.</p>{/if}
{/if}
