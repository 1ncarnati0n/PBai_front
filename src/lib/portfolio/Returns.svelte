<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import type { Portfolio, ReturnsView } from '#lib/api/client.ts';
  import { beyond, krw, pct, signClass, usd } from '#lib/format.ts';
  import Stat from '#lib/ui/Stat.svelte';
  import type { PortfolioStore } from './store.svelte.ts';

  let { store, data }: { store: PortfolioStore; data: Portfolio } = $props();
  // Simple alternatives that trade in won, so the same won buys them on the same day.
  const ALTERNATIVES = [
    { id: '360750', label: '미국 S&P 500 (TIGER 미국S&P500)' },
    { id: '069500', label: '한국 KOSPI 200 (KODEX 200)' }
  ];

  let code = $state(ALTERNATIVES[0]!.id);
  let view = $state.raw<ReturnsView | null>(null);
  let failed = $state('');
  let barsFailed = $state('');
  let retries = $state(0);

  // Again after a new read of the account: `data` is replaced each time.
  $effect(() => {
    void retries;
    void data.snapshotId;
    const [account, chosen] = [data.accountId, code];
    let stale = false;
    (async () => {
      let r = await store.returns(account, chosen);
      if (stale) return;
      [failed, view, barsFailed] = [r.error, r.view, ''];
      if (r.view?.benchmark?.state !== 'needs_bars') return;
      const error = await store.captureBars('KR', chosen);
      if (stale) return;
      if (error) {
        barsFailed = error;
        return;
      }
      r = await store.returns(account, chosen);
      if (stale) return;
      [failed, view] = [r.error, r.view];
      if (r.view?.benchmark?.state === 'needs_bars') barsFailed = r.view.benchmark.reason;
    })();
    return () => (stale = true);
  });

  const reason = $derived(beyond(view?.decision.reason, data.quality.notices).split('\n').filter(Boolean));
  // The answer for the alternative chosen before must not show under the new name.
  const b = $derived(view?.benchmark?.code === code ? view.benchmark : undefined);
</script>

{#snippet result(won: string | null | undefined, rate: string | undefined)}
  <td>{krw(won)}<span class="block text-xs @md:hidden {signClass(rate)}">{pct(rate, true)}</span></td>
  <td class="hidden @md:table-cell {signClass(rate)}">{pct(rate, true)}</td>
{/snippet}

{#if failed}
  <p role="alert" class="mb-2 text-danger">성과를 읽지 못했습니다: {failed}</p>
  <button class="btn btn-outline" onclick={() => retries++}>다시 시도</button>
{:else if !view}
  <p class="text-muted-foreground">거래내역을 읽는 중… 거래가 많으면 1분쯤 걸립니다.</p>
{:else}
  {#if view.decision.state === 'withheld' || reason.length}
    <ul role="status" class="notice mb-3 list-disc pl-7" data-testid="returns-notices">
      {#if view.decision.state === 'withheld'}<li>수익률을 계산하지 않았습니다.</li>{/if}
      {#each reason as r (r)}<li>{r}</li>{/each}
    </ul>
  {/if}

  {#if view.pending?.count}
    <p class="notice mb-3">미결제 매매 {view.pending.count}건 · 결제 예정 순액 {krw(view.pending.netKrw, true)}원 / {usd(view.pending.netUsd, true)}달러. 확정 손익과 따로 표시합니다.</p>
  {/if}
  {#if view.return}
    <div data-testid="returns">
      <p class="mb-2 text-xs text-muted-foreground tabular-nums">첫 입금 {view.since}부터 {view.days}일</p>
      <div class="mb-4 grid gap-2.5 @md:grid-cols-2 @3xl:grid-cols-3">
        <Stat label="내 돈의 수익률">
          {#snippet aside()}{#if view?.decision.state === 'estimated'}<span class="badge text-warn">추정</span>{/if}{/snippet}
          <p class="text-2xl font-semibold tracking-tight tabular-nums {signClass(view.return.periodPct)}" data-testid="return-period">{pct(view.return.periodPct, true)}</p>
          <p class="text-xs text-muted-foreground tabular-nums" data-testid="return-yearly">
            {view.return.yearlyPct == null ? '1년이 안 돼 한 해 수익률로 바꾸지 않습니다' : `한 해로 치면 ${pct(view.return.yearlyPct, true)}`}
          </p>
        </Stat>
        <Stat label="번 돈">
          <p class="text-lg font-semibold tracking-tight tabular-nums {signClass(view.gainKrw)}">{krw(view.gainKrw, true)}원</p>
          <p class="text-xs text-muted-foreground tabular-nums">넣은 돈 {krw(view.netPaidInKrw)} → 지금 {krw(view.totalKrw)}</p>
        </Stat>
      </div>

      {#if view.breakdown}
        {const b = $derived(view.breakdown)}
        <section class="card mb-3 px-4 py-3" data-testid="attribution">
          <h3 class="mb-2 font-medium text-foreground">손익 구성</h3>
          <dl class="grid gap-x-8 gap-y-2 tabular-nums @xl:grid-cols-2 [&>div]:flex [&>div]:justify-between [&>div]:gap-1 [&_dt]:text-muted-foreground">
            <div><dt>매매·평가 가격 변화</dt><dd>{krw(b.tradePriceKrw, true)}원</dd></div>
            <div><dt>배당 (세후)</dt><dd>{krw(b.dividendsKrw, true)}원</dd></div>
            <div><dt>매매분 환차손익</dt><dd>{krw(b.tradeFxKrw, true)}원</dd></div>
            <div><dt>이자 (세후)</dt><dd>{krw(b.interestKrw, true)}원</dd></div>
            <div><dt>달러 현금 환차손익</dt><dd>{krw(b.cashFxKrw, true)}원</dd></div>
            <div><dt>수수료·거래세 (차감)</dt><dd>{krw(b.costsKrw)}원</dd></div>
            <div><dt>환전 차액</dt><dd>{krw(b.exchangeKrw, true)}원</dd></div>
            <div><dt>남은 금액</dt><dd>{krw(b.restKrw, true)}원</dd></div>
          </dl>
          <p class="mt-3 text-xs text-muted-foreground">달러 자산의 가격 변화는 평가 시점 환율로 환산하고, 결제할 때와의 환율 차이는 따로 계산합니다. 배당과 이자에서 뗀 세금은 다시 빼지 않습니다. 원 단위로 반올림해 합계가 다를 수 있습니다.</p>
          {#if b.unmatched}<p class="mt-2 text-warn">수량이 맞지 않는 {b.unmatched}개 종목은 남은 금액에 포함했습니다.</p>{/if}
        </section>
      {/if}

      <section class="card mb-3 px-4 py-3" aria-labelledby="benchmark-title">
        <h3 id="benchmark-title" class="font-medium text-foreground">같은 날 같은 돈을 하나에만 넣었다면</h3>
        <div class="my-2 flex flex-wrap items-center gap-2">
          <label for="benchmark">비교할 것</label>
          <Dropdown id="benchmark" label="비교할 것" options={ALTERNATIVES} value={code} onchange={(id) => (code = id)} />
        </div>
        {#if barsFailed}
          <p role="alert" class="mb-2 text-danger">비교할 일봉을 받지 못했습니다: {barsFailed}</p>
          <button class="btn btn-outline" onclick={() => retries++}>다시 시도</button>
        {:else if !b || b.state === 'needs_bars'}
          <p class="text-muted-foreground">비교할 일봉을 받는 중…</p>
        {:else if b.state === 'withheld'}
          <p role="status" class="notice">견주지 않았습니다. {b.reason}</p>
        {:else}
          <table class="grid-table" aria-label="단순한 대안과 비교" data-testid="benchmark">
            <thead class="text-muted-foreground"><tr class="text-right"><th class="text-left"></th><th>지금 금액(원)</th><th class="hidden @md:table-cell">수익률</th></tr></thead>
            <tbody>
              <tr class="text-right"><td class="text-left">내 계좌</td>{@render result(view.totalKrw, view.return.periodPct)}</tr>
              <tr class="text-right"><td class="text-left">{b.name}</td>{@render result(b.valueKrw, b.return?.periodPct)}</tr>
              <tr class="text-right font-medium text-foreground"><td class="text-left">차이</td><td class={signClass(b.aheadKrw)}>{krw(b.aheadKrw, true)}</td><td class="hidden @md:table-cell"></td></tr>
            </tbody>
          </table>
          <p class="mt-2 text-xs text-muted-foreground">
            {b.through} 종가 기준. 대안은 가격만 셉니다. 받았을 배당과 냈을 비용은 빠져 있습니다. 위험이 다른 것끼리의 비교라, 앞섰다고 더 나은 방법이었다는 뜻은 아닙니다.
          </p>
        {/if}
      </section>

      <ul class="list-disc pl-4 text-xs text-muted-foreground">
        <li>돈을 넣고 뺀 날을 반영한 수익률입니다(금액가중). 늦게 넣은 돈은 그만큼 짧게 굴린 것으로 셉니다.</li>
        <li>가격, 환율, 배당과 낸 수수료 · 세금이 모두 들어 있습니다. 앞으로 팔 때 낼 세금은 빠져 있습니다.</li>
      </ul>
    </div>
  {/if}
{/if}
