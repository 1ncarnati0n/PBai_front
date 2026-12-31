<script lang="ts">
  import { onMount } from 'svelte';
  import type { Api, ScreenRow } from '#lib/api/client.ts';
  import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';
  import { sameSecurity, type WatchlistStore } from '#lib/watchlist/store.svelte.ts';
  import { pct, qty, signClass } from '#lib/format.ts';
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import { keepFocus } from '#lib/ui/focus.ts';
  import Segmented from '#lib/ui/Segmented.svelte';

  let { api, watchlist, onchart }: { api: Api; watchlist: WatchlistStore; onchart: (s: ScreenRow['security']) => void } = $props();
  const markets = [{ id: '', label: '전체' }, { id: 'KR', label: '국내' }, { id: 'US', label: '미국' }] as const;
  const kinds = [{ id: '', label: '모든 유형' }, { id: 'STOCK', label: '주식' }, { id: 'ETF', label: 'ETF' }] as const;
  const orders = [{ id: 'momentum60', label: '60일 상승률순' }, { id: 'momentum20', label: '20일 상승률순' },
    { id: 'volatility', label: '변동성 낮은 순' }, { id: 'drawdown', label: '낙폭 작은 순' }] as const;
  let market = $state<(typeof markets)[number]['id']>('');
  let kind = $state<(typeof kinds)[number]['id']>('');
  let order = $state<(typeof orders)[number]['id']>('momentum60');
  let query = $state('');
  let momentum = $state<number>();
  let volatility = $state<number>();
  let drawdown = $state<number>();
  let rows = $state.raw<ScreenRow[]>([]);
  let total = $state<number>();
  let limit = $state(50);
  let failed = $state('');
  let running = $state.raw<AbortController>();
  const missing = $derived(rows.filter((r) => !r.factors));
  const matches = $derived(rows.filter(({ factors: f }) => f && (momentum == null || +f.momentum60 >= momentum)
    && (volatility == null || +f.volatility <= volatility) && (drawdown == null || +f.drawdown >= -drawdown))
    .sort((a, b) => (+b.factors![order] - +a.factors![order]) * (order === 'volatility' ? -1 : 1)));

  let form: HTMLFormElement;
  let asked = ''; // the text the rows are of, whatever is typed since
  function start() {
    stop();
    total = undefined;
    rows = [];
    limit = 50;
    asked = query.trim();
    void scan(false);
  }
  function stop() {
    running?.abort();
    running = undefined;
  }
  /** Its button gives way to the one that stops it, and comes back. */
  async function more(all: boolean) {
    const done = scan(all);
    await keepFocus(form, null, '[data-stop]');
    await keepFocus(form, done, '[data-more]', '.btn-primary');
  }

  async function scan(all: boolean) {
    if (running) return;
    const controller = new AbortController();
    running = controller;
    failed = '';
    try {
      do {
        const { data, error, response } = await api.GET('/api/v1/screener', {
          params: { query: { market: market || undefined, kind: kind || undefined, query: asked, offset: rows.length } },
          signal: controller.signal
        });
        if (controller.signal.aborted) return;
        if (!data) { failed = problemText(error, response); return; }
        total = data.total;
        rows = [...rows, ...data.rows];
        if (!data.rows.length) break;
      } while (all && rows.length < total);
    } catch {
      if (!controller.signal.aborted) failed = OFFLINE;
    } finally {
      if (running === controller) running = undefined;
    }
  }

  onMount(() => {
    if (!watchlist.items) void watchlist.read();
    void scan(false);
    return stop;
  });
</script>

<section class="h-full overflow-auto p-4 text-sm" aria-label="종목 스크리너">
  <form bind:this={form} class="flex flex-wrap items-center gap-2" onsubmit={(e) => { e.preventDefault(); start(); }}>
    <Segmented label="시장" options={markets} bind:value={() => market, (v) => { market = v; start(); }} />
    <Dropdown label="유형" options={kinds} value={kind} onchange={(v) => { kind = v; start(); }} />
    <input class="field min-h-9 w-52 max-w-full" aria-label="검색할 종목" placeholder="종목명 또는 코드" bind:value={query} maxlength="60" />
    <button class="btn btn-primary min-h-9 px-4">조회</button>
    {#if running}
      <button type="button" class="btn btn-outline" data-stop onclick={() => keepFocus(form, stop(), '[data-more]', '.btn-primary')}>중지</button>
    {:else if total != null && rows.length < total}
      <button type="button" class="btn btn-outline" data-more onclick={() => more(false)}>다음 8개</button>
      <button type="button" class="btn btn-outline" onclick={() => more(true)}>나머지 {qty(String(total - rows.length))}개 분석</button>
    {/if}
  </form>
  <div class="my-4 flex flex-wrap items-end gap-3 rounded-lg bg-muted/50 p-3 text-xs">
    <label class="grid gap-1">60일 모멘텀 최소 (%)<input class="field w-32" type="number" step="any" bind:value={momentum} placeholder="제한 없음" /></label>
    <label class="grid gap-1">연 변동성 상한 (%)<input class="field w-32" type="number" min="0" step="any" bind:value={volatility} placeholder="제한 없음" /></label>
    <label class="grid gap-1">최대 낙폭 한도 (%)<input class="field w-32" type="number" min="0" max="100" step="any" bind:value={drawdown} placeholder="예) 10" /></label>
    <button class="btn" onclick={() => { momentum = volatility = drawdown = undefined; }}>필터 초기화</button>
  </div>
  {#if failed || watchlist.error}<p role="alert" class="text-danger">{failed || watchlist.error}</p>{/if}
  <div class="flex flex-wrap items-center justify-between gap-2">
    <p role="status" class="tabular-nums">
      {#if total == null}{running ? '조회 중…' : '아직 조회하지 않았습니다.'}
      {:else}<strong>조건 일치 {qty(String(matches.length))}개</strong> · {qty(String(rows.length))} / {qty(String(total))}개 {running ? '조회 중…' : '조회'}{/if}
    </p>
    <Dropdown label="정렬" options={orders} value={order} onchange={(v) => order = v} align="end" />
  </div>
  <p class="mb-3 text-xs text-muted-foreground">조회한 종목의 최근 마감 종가 61개 기준입니다. 종목마다 기준일과 통화가 다를 수 있습니다.{#if total != null && rows.length < total}{' '}정렬과 조건은 조회한 종목에만 적용합니다. 나머지는 8개씩 이어 받고 도중에 멈출 수 있습니다.{/if}</p>
  <div class="card scroll-x">
    <table class="grid-table whitespace-nowrap text-right tabular-nums">
      <thead><tr><th class="text-left">종목</th><th>20일</th><th>60일</th><th>연 변동성</th><th>최대 낙폭</th><th>기준일</th><th>관심</th></tr></thead>
      <tbody>
        {#each matches.slice(0, limit) as row (row.security.market + row.security.code)}
          {const s = $derived(row.security)}
          {const f = $derived(row.factors!)}
          {const added = $derived(watchlist.items?.some((w) => sameSecurity(w, s)))}
          <tr>
            <td class="text-left"><button class="link font-medium" title="차트 열기" onclick={() => onchart(s)}>{s.name}</button><span class="block text-xs text-muted-foreground">{s.code} · {s.exchange}</span></td>
            <td class={signClass(f.momentum20)}>{pct(f.momentum20, true)}</td><td class={signClass(f.momentum60)}>{pct(f.momentum60, true)}</td><td>{pct(f.volatility)}</td><td>{pct(f.drawdown)}</td><td>{row.date}</td>
            <td><button class="btn" aria-label="{s.name} 관심종목 {added ? '추가됨' : '추가'}" aria-disabled={added} disabled={watchlist.busy} onclick={() => added || watchlist.add(s)}>{added ? '추가됨' : '추가'}</button></td>
          </tr>
        {:else}
          <tr><td colspan="7" class="text-center text-muted-foreground">{running ? '종가를 확인하고 있습니다.' : total == null ? '원하는 시장과 종목을 조회하세요.' : '조회한 종목 중 조건에 맞는 종목이 없습니다.'}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
  {#if matches.length > limit}<button class="btn btn-outline mt-2" onclick={() => limit += 50}>결과 더 보기</button>{/if}
  {#if missing.length}
    <details class="mt-3 text-muted-foreground"><summary class="cursor-pointer">분석 제외 {missing.length}개</summary>
      {#each missing as row}<p>{row.security.name} · {row.note}</p>{/each}
    </details>
  {/if}
</section>
