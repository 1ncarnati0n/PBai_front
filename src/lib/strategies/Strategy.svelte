<script lang="ts">
  import type { StrategyView } from '#lib/api/client.ts';
  import { describe, SHORT } from '#lib/backtest/draft.ts';
  import { day, pct } from '#lib/format.ts';
  import NumberField from '#lib/principles/NumberField.svelte';
  import { keepFocus } from '#lib/ui/focus.ts';
  import { percentError } from '#lib/principles/draft.ts';
  import { CHECK, LOG, REASON, STATE } from './labels.ts';
  import NoteForm from './NoteForm.svelte';

  type Approval = { sharePct: string; note: string; confirmed: boolean };
  let { item, most, busy, ontest, onpaper, ondrop, onapprove }: {
    item: StrategyView;
    most: string; // for a trend rule, from the principles
    busy: boolean;
    ontest: () => unknown;
    onpaper: () => unknown;
    /** Whether it was kept. */
    ondrop: (note: string) => Promise<boolean>;
    /** What the user has to agree to first; '' when that is not the answer. */
    onapprove: (a: Approval) => Promise<string>;
  } = $props();

  let doing = $state<'' | 'approve' | 'drop'>('');
  let note = $state('');
  let share = $state('');
  let toConfirm = $state('');
  const shareError = $derived(share ? percentError(share, 0) : '');
  const paper = $derived(item.paper);
  const test = $derived(item.test);
  const trend = $derived(item.card.spec.trendMonths > 0);
  const weights = (w: { asset: keyof typeof SHORT; pct: string }[]) => w.map((x) => `${SHORT[x.asset]} ${x.pct}%`).join(', ');
  const open = (what: typeof doing) => {
    doing = what;
    note = toConfirm = '';
  };
  let root: HTMLElement;
  /** What was pressed goes away with the step it was for. */
  const next = (action: unknown, ...places: string[]) => keepFocus(root, action, ...places, '[data-steps] button', 'summary');
  const cancel = () => {
    const opener = `[data-open="${doing}"]`;
    return next(open(''), opener);
  };
  $effect(() => {
    void share; // what was agreed to was for another share
    toConfirm = '';
  });
</script>

<article bind:this={root} class="card mb-3 px-4 py-3" aria-labelledby="s-{item.id}">
  <div class="flex flex-wrap items-baseline gap-x-2">
    <h3 id="s-{item.id}" class="font-medium text-foreground">{item.card.name}</h3>
    <span class="badge {STATE[item.state].tone}">{STATE[item.state].label}</span>
    {#if paper?.mock || test?.mock}<span class="badge text-warn">모의 자료</span>{/if}
    <span class="ml-auto text-xs text-muted-foreground tabular-nums">{day(item.createdAt)} 적음</span>
  </div>
  <p class="mt-1">{describe(item.card.spec)}</p>
  {#if item.triedBefore}<p class="mt-1 text-xs text-warn">적기 전에 이미 백테스트해 본 규칙입니다. 결과를 알고 적었을 수 있습니다.</p>{/if}

  {#if test}
    <p class="mt-3 tabular-nums">
      <span class="text-foreground">백테스트</span> 세금 뒤 한 해 {pct(test.strategy.cagrPct, true)} · 낙폭 {pct(test.strategy.maxDrawdownPct)}{#if test.leftAlone}{' '}<span class="text-muted-foreground">(사서 그대로 두면 {pct(test.leftAlone.cagrPct, true)} · {pct(test.leftAlone.maxDrawdownPct)})</span>{/if}
    </p>
    {#each test.failures as f (f)}<p class="mt-1 text-danger">{f}.</p>{/each}
    {#if test.leftAlone && test.passed}
      <p class="mt-1 text-xs text-muted-foreground">
        {test.yearsToTell ? `앞선 폭의 절반이 진짜라 해도 성과로 확인하려면 약 ${test.yearsToTell}년이 걸립니다.` : '그대로 둔 것보다 수익이 낫지는 않았습니다.'}{#if test.confidencePct}{' '}수익이 낫다고 볼 확신도 {test.confidencePct}%.{/if}
      </p>
    {/if}
  {/if}

  {#if paper}
    <p class="mt-3 tabular-nums">
      <span class="text-foreground">모의 운용</span> {paper.from} ~ {paper.to} · {pct(paper.changePct, true)} · 지금 낙폭 {pct(paper.drawdownPct)}
    </p>
    <p class="mt-1">{paper.holdingFrom} 판단으로 들고 있을 것: <span class="text-foreground">{weights(paper.holding)}</span></p>
    {#if item.state === 'paper'}
      <ul class="mt-2 divide-y divide-border" aria-label="모의 운용 점검">
        {#each paper.checks as c (c.id)}
          <li class="flex flex-wrap gap-x-3 py-1.5">
            <span class="w-12 shrink-0 {CHECK[c.state].tone}">{CHECK[c.state].label}</span>
            <span class="w-44 shrink-0 text-foreground/85">{c.label}</span>
            <!-- By word: a browser breaks a date at its hyphens. -->
            <span class="min-w-0 flex-1 basis-56 text-muted-foreground">{#each c.detail.split(' ') as word}<span class="whitespace-nowrap">{word}</span>{' '}{/each}</span>
          </li>
        {/each}
      </ul>
      <p class="mt-1 text-xs text-muted-foreground">몇 달의 성적으로는 좋은 전략인지 알 수 없습니다. 여기서는 자료와 계산에 고장이 없는지만 봅니다.</p>
    {/if}
  {/if}

  <div class="mt-3 flex flex-wrap gap-2" data-steps>
    {#if item.state === 'registered'}<button class="btn btn-primary" disabled={busy} onclick={() => next(ontest())}>백테스트하기</button>{/if}
    {#if item.state === 'tested'}<button class="btn btn-primary" disabled={busy} onclick={() => next(onpaper())}>모의 운용 시작</button>{/if}
    {#if item.state === 'paper' && paper?.ready}<button class="btn btn-primary" disabled={busy} data-open="approve" onclick={() => open('approve')}>쓸지 정하기</button>{/if}
    {#if item.state === 'registered' || item.state === 'tested' || item.state === 'paper'}<button class="btn btn-outline" disabled={busy} data-open="drop" onclick={() => open('drop')}>버리기</button>{/if}
  </div>

  {#if doing === 'drop'}
    <NoteForm label="전략 버리기" action="버리기" bind:note {busy} oncancel={cancel} onsave={async () => { if (await ondrop(note)) cancel(); }}>
      <p>모의 운용을 멈춥니다. 기록은 남고, 다시 쓰려면 새로 적어야 합니다.</p>
    </NoteForm>
  {:else if doing === 'approve' && item.state === 'paper'}
    <NoteForm
      label="전략 승인"
      action={toConfirm ? '읽었고, 승인합니다' : '승인하면 어떻게 되는지 보기'}
      bind:note
      {busy}
      blocked={!share || !!shareError}
      oncancel={cancel}
      onsave={() => next(onapprove({ sharePct: share, note, confirmed: !!toConfirm }).then((t) => (toConfirm = t)))}
    >
      <NumberField label="증권 계좌에서 맡길 비중" bind:value={share} unit="%" failed={shareError} hint={trend ? `투자 원칙의 적극적 투자 최대 비중은 ${most}%입니다` : ''} />
      {#if toConfirm}<p class="notice" role="status">{toConfirm}</p>{/if}
    </NoteForm>
  {/if}

  <details class="mt-3">
    <summary class="min-h-6 cursor-pointer text-muted-foreground hover:text-foreground">적어 둔 것과 기록</summary>
    <dl class="mt-2 grid gap-x-4 gap-y-1.5 @md:grid-cols-[9rem_1fr] [&_dt]:text-muted-foreground [&_dd]:whitespace-pre-wrap [&_dd]:break-words">
      <dt>통할 것으로 본 까닭</dt><dd>{item.card.hypothesis}</dd>
      <dt>왜 지금</dt><dd>{REASON[item.card.reason]}</dd>
      {#if item.card.evidence}<dt>근거</dt><dd>{item.card.evidence}</dd>{/if}
      {#if item.card.candidateId}<dt>나온 곳</dt><dd>연구에서 찾은 후보</dd>{/if}
      <dt>버리는 조건</dt><dd>낙폭 {item.card.maxDrawdownPct}%보다 깊음 · 그대로 둔 것보다 한 해 {item.card.maxLagPct}%p 넘게 뒤짐{item.card.dropWhen && `\n${item.card.dropWhen}`}</dd>
      <dt>모의 운용이 따르는 것</dt><dd>{item.instruments.map((i) => `${SHORT[i.asset]} ${i.code}`).join(', ')}. {#if item.card.spec.plan}환율은 고정하고 해외 분배금과 해외 세금은 제외합니다. 적립·비용과 국내 배당·세금은 설정한 가정을 따릅니다.{:else}달러 가격이고 분배금 · 환율 · 세금은 넣지 않습니다.{/if}</dd>
    </dl>
    {#if item.log.length}
      <ul class="mt-2" aria-label="기록">
        {#each item.log as l (l.at + l.kind)}<li class="py-0.5"><span class="text-muted-foreground tabular-nums">{day(l.at)}</span> {LOG[l.kind]}{#if l.sharePct} {l.sharePct}%{/if}{#if l.note}: {l.note}{/if}</li>{/each}
      </ul>
    {/if}
    {#if paper?.decisions.length}
      <p class="mt-2 text-muted-foreground">월말 판단</p>
      <ul aria-label="월말 판단">
        {#each paper.decisions as d (d.date)}
          <li class="py-0.5"><span class="text-muted-foreground tabular-nums">{d.date}</span> {weights(d.weights)}{#if d.changed}<span class="badge ml-2">바뀜</span>{/if}{#if d.rebalance}<span class="badge ml-2">되돌림</span>{/if}{#if d.late}<span class="badge ml-2 text-warn">늦게 적음</span>{/if}</li>
        {/each}
      </ul>
    {/if}
  </details>
</article>
