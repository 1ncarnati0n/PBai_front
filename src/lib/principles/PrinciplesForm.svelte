<script lang="ts">
  import { onMount } from 'svelte';
  import type { Api, Assessment as Result, PrinciplesRevision, PrinciplesView } from '#lib/api/client.ts';
  import { krw } from '#lib/format.ts';
  import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Assessment from './Assessment.svelte';
  import { monthsError, percentError, today, toDraft, toPrinciples, type AccountDraft, type Draft } from './draft.ts';
  import MoneyField from './MoneyField.svelte';
  import NumberField from './NumberField.svelte';

  // `view` as last read; version 0 is the first run, with suggested values.
  let { api, view, onsaved, ondirty }: { api: Api; view: PrinciplesView; onsaved: (v: PrinciplesView) => void; ondirty?: (d: boolean) => void } = $props();

  const NAMES = { isa: 'ISA', pension_savings: '연금저축', irp: 'IRP', other: '은행 예금 등' };
  const HELD = [{ id: 'unknown', label: '아직 모름' }, { id: 'none', label: '없음' }, { id: 'yes', label: '있음' }] as const;
  const NEEDED = [{ id: 'unknown', label: '아직 모름' }, { id: 'none', label: '아니요' }, { id: 'yes', label: '예' }] as const;
  const STEPS = [{ id: 'propose', label: '조사와 제안' }, { id: 'backtest', label: '과거 자료 검증' }, { id: 'paper', label: '모의 운용' }] as const;
  const INTERVALS = [{ id: '3', label: '3개월' }, { id: '6', label: '6개월' }, { id: '12', label: '1년' }] as const;

  const first = $derived(view.version === 0);
  // The form starts from the version it was opened with and keeps what the user types.
  // svelte-ignore state_referenced_locally
  let draft = $state<Draft>(toDraft(view.principles));
  // svelte-ignore state_referenced_locally
  let result = $state.raw<Result | null>(view.assessment);
  let previewError = $state('');
  let failed = $state('');
  let conflict = $state(false);
  let toConfirm = $state('');
  let busy = $state(false);
  let history = $state.raw<PrinciplesRevision[]>([]);

  const body = $derived(toPrinciples(draft));
  // svelte-ignore state_referenced_locally
  const opened = JSON.stringify(toPrinciples(toDraft(view.principles)));
  const dirty = $derived(JSON.stringify(body) !== opened);

  $effect(() => ondirty?.(dirty));

  let asked = 0;
  $effect(() => {
    const sent = body;
    const turn = ++asked; // an answer to an earlier draft is dropped
    toConfirm = '';
    if (!sent) {
      previewError = '빨간 글씨로 표시한 칸을 고치면 계산합니다.';
      return;
    }
    const timer = setTimeout(async () => {
      let message = '';
      try {
        const { data, error, response } = await api.POST('/api/v1/principles/preview', { body: sent });
        if (turn !== asked) return;
        if (data) result = data;
        else message = problemText(error, response);
      } catch {
        message = OFFLINE;
      }
      if (turn === asked) previewError = message;
    }, 250);
    return () => clearTimeout(timer);
  });

  onMount(async () => {
    try {
      history = (await api.GET('/api/v1/principles/history')).data?.revisions ?? [];
    } catch {
      // Only a look back: the form works without it.
    }
  });

  async function save(confirmed: boolean) {
    if (!body || busy) {
      if (!body) failed = '빨간 글씨로 표시한 칸을 먼저 고치세요.';
      return;
    }
    busy = true;
    failed = toConfirm = '';
    try {
      const { data, error, response } = await api.PUT('/api/v1/principles', { body: { baseVersion: view.version, confirmed, principles: body } });
      if (data) onsaved(data);
      else if (response.status === 428) toConfirm = problemText(error, response).replace(/^[^:]*: /, '');
      else {
        failed = problemText(error, response);
        conflict = response.status === 409;
      }
    } catch {
      failed = OFFLINE;
    } finally {
      busy = false;
    }
  }

  // The amounts are as of the day they were typed, unless the user says otherwise.
  const touch = (a: AccountDraft) => (a.asOf = today());
  const won = (v: string | null) => (v == null ? '빈칸' : `${krw(v)}원`);
</script>

{#snippet heading(title: string, note: string)}
  <h2 class="text-[15px] font-semibold tracking-tight">{title}</h2>
  <p class="mt-0.5 mb-3 text-muted-foreground">{note}</p>
{/snippet}

<div class="h-full overflow-y-auto text-[13px]" data-testid="principles">
  <form class="mx-auto flex max-w-5xl flex-col gap-4 px-4 pt-6 pb-10" novalidate onsubmit={(e) => { e.preventDefault(); save(false); }}>
    <header>
      <h1 class="text-xl font-semibold tracking-tight">{first ? '투자 원칙부터 정합니다' : '투자 원칙'}</h1>
      <p class="mt-1 text-muted-foreground">
        {#if first}모르는 칸은 비워 두세요. 그 값이 필요한 계산만 미루고, 언제든 다시 고칠 수 있습니다.
        {:else}{view.version}번째 저장본입니다. 고쳐서 저장하면 예전 값은 아래 이력에 남습니다.{/if}
      </p>
    </header>

    <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div class="flex min-w-0 flex-col gap-4">
        <section class="card p-4">
          {@render heading('떼어 둘 돈', '투자하지 않고 안전하게 둘 돈입니다. 나머지만 위험자산에 넣을 수 있습니다.')}
          <div class="grid gap-4 sm:grid-cols-2">
            <MoneyField label="월 필수 생활비" bind:value={draft.monthlyEssentialKrw} hint="집세, 식비, 보험료처럼 꼭 나가는 돈" />
            <NumberField label="비상금" bind:value={draft.emergencyMonths} unit="개월치" failed={monthsError(draft.emergencyMonths)} hint="추천 3개월. 수입이 고르지 않으면 늘리세요." />
            <MoneyField label="3년 안에 쓸 돈" bind:value={draft.nearTermGoalsKrw} hint="전세금, 결혼, 학비 등. 없으면 0" />
          </div>
        </section>

        <section class="card p-4">
          {@render heading('위험 상한', '크게 떨어졌을 때 견딜 수 있는 만큼만 위험자산을 갖습니다.')}
          <div class="grid gap-4 sm:grid-cols-2">
            <MoneyField label="감당할 손실액" bind:value={draft.maxLossKrw} hint="이만큼 줄어도 생활과 계획이 그대로인 금액" />
            <NumberField label="가정하는 급락률" bind:value={draft.crashPct} unit="%" failed={percentError(draft.crashPct, 10)} hint="추천 50%. 몇 종목에 몰려 있으면 60%" />
            <NumberField label="낙폭 알림 기준" bind:value={draft.drawdownAlertPct} unit="%" failed={percentError(draft.drawdownAlertPct, 3, 50)} hint="가장 높았던 때보다 이만큼 내리면 알립니다. 추천 10%(정해진 근거는 없습니다). 그동안 위험을 늘리는 변경은 7일을 기다린 뒤 다시 저장해야 합니다." />
          </div>
          <label class="mt-3 flex min-h-7 items-center gap-2"><input type="checkbox" bind:checked={draft.confirmCapRaises} class="size-4" />상한을 올릴 때 한 번 더 묻기</label>
        </section>

        <section class="card p-4">
          {@render heading('적극적 투자', '정해진 규칙으로 사고파는 전략에 쓸 수 있는 최대 비중입니다.')}
          <NumberField label="최대 비중" bind:value={draft.satelliteMaxPct} unit="%" failed={percentError(draft.satelliteMaxPct, 0)} hint="추천 0%. 검증된 전략이 생기면 그때 올리세요." />
        </section>

        <section class="card p-4">
          {@render heading('다른 계좌', '증권사에서 읽어 오지 못하는 계좌입니다. 직접 넣은 금액은 다시 고칠 때까지 그대로입니다.')}
          <div class="flex flex-col divide-y divide-border">
            {#each draft.outsideAccounts as a (a.kind)}
              {const pension = $derived(a.kind === 'pension_savings' || a.kind === 'irp')}
              <fieldset class="py-3 first:pt-0 last:pb-0" data-testid="account-{a.kind}">
                <legend class="sr-only">{NAMES[a.kind]}</legend>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-medium" aria-hidden="true">{NAMES[a.kind]}</span>
                  <Segmented label="{NAMES[a.kind]} 계좌" options={HELD} bind:value={a.held} />
                </div>
                {#if a.held === 'yes'}
                  <div class="mt-3 grid gap-4 sm:grid-cols-2">
                    <MoneyField label="총액" bind:value={a.totalKrw} oninput={() => touch(a)} />
                    <MoneyField label="그중 위험자산" bind:value={a.riskyKrw} oninput={() => touch(a)} hint="주식, 주식형 펀드와 ETF. 없으면 0" />
                    {#if a.kind !== 'other'}<MoneyField label="올해 넣은 금액" bind:value={a.contributedKrw} oninput={() => touch(a)} optional hint="남은 한도를 계산할 때만 씁니다" />{/if}
                    <label class="flex flex-col gap-1">기준일<input type="date" bind:value={a.asOf} max={today()} class="field min-h-9 w-40" /></label>
                  </div>
                  {#if pension}
                    <div class="mt-3 flex flex-wrap items-center gap-2">
                      55세 전에 쓸 돈이 들어 있나요?
                      <Segmented label="{NAMES[a.kind]}에 55세 전에 쓸 돈" options={NEEDED} bind:value={a.neededBefore55} />
                    </div>
                    {#if a.neededBefore55 === 'yes'}
                      <p class="notice mt-2">55세 전에 빼면 세금을 더 낼 수 있고, IRP는 일부만 빼기도 어렵습니다. 그 돈은 다른 계좌에 두는 편이 나은지 살펴보세요.</p>
                    {/if}
                  {/if}
                {/if}
              </fieldset>
            {/each}
          </div>
        </section>

        <section class="card p-4">
          {@render heading('전략 갱신', '책과 새 연구로 전략을 고칠 때, 시스템이 어디까지 스스로 할지 정합니다.')}
          {#if !view.strategyUpdatesRun}<p class="notice mb-3">이 기능은 아직 작동하지 않습니다. 고른 값만 저장해 둡니다.</p>{/if}
          <div class="flex flex-col gap-3">
            <div class="flex flex-wrap items-center gap-2"><span class="w-32">스스로 할 단계</span><Segmented label="스스로 할 단계" options={STEPS} bind:value={draft.strategyAutomation} /></div>
            <div class="flex flex-wrap items-center gap-2">
              <span class="w-32">바꿀지 정하는 주기</span>
              <Segmented label="바꿀지 정하는 주기" options={INTERVALS} bind:value={() => String(draft.strategyIntervalMonths) as '3' | '6' | '12', (v) => (draft.strategyIntervalMonths = Number(v) as 3 | 6 | 12)} />
            </div>
            <p class="text-xs text-muted-foreground">고른 단계까지 스스로 합니다. 실제로 적용하는 것은 언제나 직접 승인합니다. PBai는 주문을 내지 않습니다.</p>
          </div>
        </section>
      </div>

      <div class="flex flex-col gap-3 lg:sticky lg:top-4">
        <Assessment data={result} error={previewError} />
        {#if toConfirm}
          <div class="notice" role="alert">
            <p>{toConfirm}. 시장이 떨어지는 중이라 마음이 급한 것은 아닌지 확인하세요.</p>
            <button type="button" class="btn btn-outline mt-2" disabled={busy} onclick={() => save(true)}>확인했고 저장</button>
          </div>
        {/if}
        {#if failed}<p role="alert" class="text-danger">{failed}{#if conflict} 닫았다가 다시 열면 새 값이 보입니다.{/if}</p>{/if}
        <div class="flex gap-2">
          <button class="btn btn-primary min-h-9 flex-1" disabled={busy || (!first && !dirty)}>{busy ? '저장 중…' : first ? '저장하고 시작' : '저장'}</button>
          {#if first && !dirty}<button type="submit" class="btn btn-outline min-h-9">나중에 하기</button>{/if}
        </div>
        {#if first && !dirty}<p class="text-xs text-muted-foreground">나중에 하면 추천값만 저장하고 금액은 빈칸으로 둡니다.</p>{/if}
      </div>
    </div>

    {#if history.length}
      <details class="card p-4">
        <summary class="font-medium">바꾼 이력 {history.length}건</summary>
        <div class="mt-3 overflow-x-auto">
          <table class="grid-table">
            <thead><tr><th class="text-left">저장한 때</th><th class="text-right">월 생활비</th><th class="text-right">비상금</th><th class="text-right">3년 안에 쓸 돈</th><th class="text-right">감당할 손실</th><th class="text-right">급락률</th></tr></thead>
            <tbody>
              {#each history as h (h.version)}
                <tr>
                  <td class="whitespace-nowrap">{new Date(h.savedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' })}</td>
                  <td class="text-right">{won(h.principles.monthlyEssentialKrw)}</td>
                  <td class="text-right">{h.principles.emergencyMonths}개월</td>
                  <td class="text-right">{won(h.principles.nearTermGoalsKrw)}</td>
                  <td class="text-right">{won(h.principles.maxLossKrw)}</td>
                  <td class="text-right">{h.principles.crashPct}%</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </details>
    {/if}
  </form>
</div>
