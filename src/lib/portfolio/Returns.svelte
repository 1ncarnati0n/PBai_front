<script lang="ts">
  import type { Portfolio, ReturnsView } from '#lib/api/client.ts';
  import { krw, pct, signClass } from '#lib/format.ts';
  import Stat from '#lib/ui/Stat.svelte';
  import type { PortfolioStore } from './store.svelte.ts';

  let { store, data }: { store: PortfolioStore; data: Portfolio } = $props();
  // Simple alternatives that trade in won, so the same won buys them on the same day.
  const ALTERNATIVES = [
    { code: '360750', label: '미국 S&P 500 (TIGER 미국S&P500)' },
    { code: '069500', label: '한국 KOSPI 200 (KODEX 200)' }
  ];

  let code = $state(ALTERNATIVES[0]!.code);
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

  const reason = $derived(view?.decision.reason.split('\n').filter(Boolean) ?? []);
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
  {#if reason.length}
    <ul role="status" class="notice mb-3 list-disc pl-7" data-testid="returns-notices">
      {#if view.decision.state === 'withheld'}<li>수익률을 계산하지 않았습니다.</li>{/if}
      {#each reason as r (r)}<li>{r}</li>{/each}
    </ul>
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

      <section class="card mb-3 px-4 py-3" aria-labelledby="benchmark-title">
        <h3 id="benchmark-title" class="font-medium text-foreground">같은 날 같은 돈을 하나에만 넣었다면</h3>
        <div class="my-2 flex flex-wrap items-center gap-2">
          <label for="benchmark">비교할 것</label>
          <select id="benchmark" class="field max-w-full" bind:value={code}>
            {#each ALTERNATIVES as a (a.code)}<option value={a.code}>{a.label}</option>{/each}
          </select>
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
