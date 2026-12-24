<script lang="ts">
  import type { LedgerView, Portfolio } from '#lib/api/client.ts';
  import { krw, native, qty, signClass } from '#lib/format.ts';
  import Stat from '#lib/ui/Stat.svelte';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';

  type Entry = LedgerView['entries'][number];

  let { store, data }: { store: PortfolioStore; data: Portfolio } = $props();
  const TYPE: Record<Entry['type'], string> = {
    buy: '매수', sell: '매도', security_in: '주식 입고', security_out: '주식 출고', deposit: '입금', withdrawal: '출금',
    exchange_in: '환전 받음', exchange_out: '환전 보냄', dividend: '배당', interest: '이자', fee: '수수료', other: '모르는 종류'
  };
  const KINDS: { id: string; label: string; types: Entry['type'][] }[] = [
    { id: 'all', label: '모두', types: [] },
    { id: 'cash', label: '입출금 · 환전', types: ['deposit', 'withdrawal', 'exchange_in', 'exchange_out'] },
    { id: 'trade', label: '매매 · 입출고', types: ['buy', 'sell', 'security_in', 'security_out'] },
    { id: 'income', label: '배당 · 이자', types: ['dividend', 'interest'] },
    { id: 'fee', label: '수수료', types: ['fee'] }
  ];
  const PAGE = 50;

  let view = $state.raw<LedgerView | null>(null);
  let failed = $state('');
  let retries = $state(0);
  let kind = $state('all');
  let shown = $state(PAGE);

  // Again after 새로고침: `data` is replaced each time.
  $effect(() => {
    void retries;
    void data.snapshotId;
    let stale = false;
    store.ledger(data.accountId).then((r) => {
      if (stale) return;
      failed = r.error;
      view = r.view;
    });
    return () => (stale = true);
  });

  const types = $derived(KINDS.find((k) => k.id === kind)?.types ?? []);
  const entries = $derived(view?.entries.filter((e) => !types.length || types.includes(e.type)) ?? []);
  const reason = $derived(view?.gain.decision.reason.split('\n').filter(Boolean) ?? []);
</script>

{#if failed}
  <p role="alert" class="mb-2 text-danger">거래내역을 읽지 못했습니다: {failed}</p>
  <button class="btn btn-outline" onclick={() => retries++}>다시 시도</button>
{:else if !view}
  <p class="text-muted-foreground">토스에서 거래내역을 읽는 중… 거래가 많으면 1분쯤 걸립니다.</p>
{:else}
  <div class="mb-3 grid gap-2.5 @md:grid-cols-2 @3xl:grid-cols-4">
    <Stat label="넣은 돈 (뺀 돈 제외)">
      <p class="text-lg font-semibold tracking-tight text-foreground tabular-nums" data-testid="net-paid-in">{krw(view.total.netPaidInKrw)}원</p>
      <p class="text-xs text-muted-foreground tabular-nums">입금 {krw(view.total.paidInKrw)} · 출금 {krw(view.total.withdrawnKrw)}</p>
    </Stat>
    <Stat label="총평가 − 넣은 돈">
      {#snippet aside()}{#if view?.gain.decision.state === 'estimated'}<span class="badge text-warn">추정</span>{/if}{/snippet}
      <p class="text-lg font-semibold tracking-tight tabular-nums {signClass(view.gain.gainKrw)}" data-testid="gain">
        {view.gain.gainKrw == null ? '계산 안 함' : `${krw(view.gain.gainKrw, true)}원`}
      </p>
      <p class="text-xs text-muted-foreground">가격, 환율, 배당, 비용을 모두 합친 결과</p>
    </Stat>
    <Stat label="받은 배당 (세후)">
      <p class="text-lg font-semibold tracking-tight text-foreground tabular-nums">{krw(view.total.dividendsKrw)}원</p>
      <p class="text-xs text-muted-foreground tabular-nums">이자는 따로 {krw(view.total.interestKrw)}원</p>
    </Stat>
    <Stat label="낸 수수료 · 세금">
      <p class="text-lg font-semibold tracking-tight text-foreground tabular-nums">{krw(view.total.costsKrw)}원</p>
      {#if view.fees.length}
        <p class="text-xs text-muted-foreground tabular-nums">
          내 수수료율 {view.fees.map((f) => `${f.market === 'KR' ? '국내' : '미국'} ${qty(f.ratePct)}%${f.until ? ` (${f.until}까지)` : ''}`).join(' · ')}
        </p>
      {/if}
    </Stat>
  </div>

  {#if reason.length || view.notices.length}
    <ul role="status" class="notice mb-3 list-disc pl-7" data-testid="ledger-notices">
      {#each [...new Set([...reason, ...view.notices])] as n (n)}<li>{n}</li>{/each}
    </ul>
  {/if}

  {#if view.years.length}
    <div class="card mb-3 overflow-x-auto">
      <table class="grid-table" aria-label="해마다 합계">
        <thead><tr class="text-right"><th class="text-left">해</th><th>입금</th><th>출금</th><th>배당 (세후)</th><th>이자 (세후)</th><th>수수료 · 세금</th></tr></thead>
        <tbody>
          {#each view.years as y (y.year)}
            <tr class="text-right">
              <td class="text-left">{y.year}</td><td>{krw(y.paidInKrw)}</td><td>{krw(y.withdrawnKrw)}</td><td>{krw(y.dividendsKrw)}</td><td>{krw(y.interestKrw)}</td><td>{krw(y.costsKrw)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}

  <div class="mb-2 flex flex-wrap items-center gap-2">
    <label for="ledger-kind">거래 종류</label>
    <select id="ledger-kind" class="field" bind:value={kind} onchange={() => (shown = PAGE)}>
      {#each KINDS as k (k.id)}<option value={k.id}>{k.label}</option>{/each}
    </select>
    <span class="text-xs text-muted-foreground">{entries.length}건 · 날짜는 결제일</span>
  </div>
  {#if entries.length}
    <div class="card overflow-x-auto">
      <table class="grid-table" aria-label="거래내역">
        <thead><tr class="text-right"><th class="text-left">결제일</th><th class="text-left">종류</th><th class="text-left">종목</th><th>수량</th><th>단가</th><th>정산 금액</th><th>수수료 · 세금</th></tr></thead>
        <tbody>
          {#each entries.slice(0, shown) as e, i (i)}
            <tr class="text-right">
              <td class="text-left whitespace-nowrap">{e.date}{#if !e.settled}<span class="badge ml-1 text-muted-foreground">결제 전</span>{/if}</td>
              <td class="text-left whitespace-nowrap">{TYPE[e.type]}{#if e.cancelled}<span class="badge ml-1 text-warn">취소</span>{/if}</td>
              <td class="text-left whitespace-nowrap">{e.name}</td>
              <td>{e.quantity == null ? '' : qty(e.quantity)}</td>
              <td>{e.price == null ? '' : native(e.price, e.currency)}</td>
              <td class="whitespace-nowrap">{native(e.net, e.currency)}{e.net == null ? '' : e.currency === 'USD' ? ' 달러' : '원'}</td>
              <td class="whitespace-nowrap">{native(e.commission, e.currency)} · {native(e.tax, e.currency)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if entries.length > shown}<button class="btn btn-outline mt-2" onclick={() => (shown += PAGE)}>{PAGE}건 더 보기</button>{/if}
  {:else}
    <p class="text-muted-foreground">이 종류의 거래가 없습니다.</p>
  {/if}
{/if}
