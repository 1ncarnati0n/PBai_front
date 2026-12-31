<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
  import type { Portfolio, TargetsView } from '#lib/api/client.ts';
  import { pct } from '#lib/format.ts';
  import { percentError } from '#lib/principles/draft.ts';
  import NumberField from '#lib/principles/NumberField.svelte';
  import type { PortfolioStore } from './store.svelte.ts';
  import { asPercent, bandError, left, toTargets, type TargetDraft } from './targets.ts';

  let { store, data, view, draft = $bindable(), onsaved, onstale, oncancel }: { store: PortfolioStore; data: Portfolio; view: TargetsView; draft: TargetDraft; onsaved: (v: TargetsView) => void; /** Something newer was saved elsewhere. */ onstale: () => void; oncancel?: () => void } = $props();

  const CASH = 'cash';
  let failed = $state('');
  let toConfirm = $state('');
  let busy = $state(false);

  const rest = $derived(left(draft.rows));
  const body = $derived(toTargets(draft.rows, draft.band));
  const group = (id: string) => data.underlyings.groups.find((g) => g.id === id);
  const label = (id: string) => (id === CASH ? '현금' : (group(id)?.label ?? choices.find((c) => c.id === id)?.label ?? id.replace(/^..:/, '')));
  const now = (id: string) => (id === CASH ? data.totalCashPct : (group(id)?.weightPct ?? '0'));
  // A held security that sits in a group cannot have a target of its own.
  const member = $derived(new Set(data.underlyings.groups.flatMap((g) => g.members.map((m) => `${m.market}:${m.code}`))));
  const choices = $derived.by(() => {
    const all = [...data.underlyings.choices];
    for (const c of view.candidates ?? []) {
      if (!all.some((a) => a.id === c.target)) all.push({ id: c.target, label: c.name + ' · ' + c.code });
    }
    return all;
  });
  const addable = $derived(choices.filter((c) => !member.has(c.id) && !draft.rows.some((r) => r.id === c.id)));

  $effect(() => {
    void body;
    toConfirm = '';
  });

  async function save(confirmed: boolean) {
    if (!body || busy) return;
    busy = true;
    failed = toConfirm = '';
    const r = await store.saveTargets(data.accountId, draft.version, body, confirmed);
    busy = false;
    if (r.view) onsaved(r.view);
    else if (r.status === 428) toConfirm = r.error.replace(/^[^:]*: /, '');
    else {
      failed = r.error + (r.status === 409 ? '. 취소하고 다시 열면 새 값이 보입니다.' : '');
      if (r.status === 409) onstale();
    }
  }
</script>

<form class="card flex flex-col gap-3 px-4 py-4" novalidate data-testid="targets-form" oninput={() => (draft.typed = true)} onsubmit={(e) => { e.preventDefault(); save(false); }}>
  <div>
    <h3 id="targets-form" tabindex="-1" class="text-[15px] font-semibold tracking-tight outline-none">목표 비중 정하기</h3>
    <p class="mt-0.5 text-muted-foreground">
      이 계좌의 총자산을 어떤 자산에 얼마씩 둘지 정합니다. 같은 지수를 따르는 종목은 하나로 봅니다. 빈칸은 목표가 없다는 뜻이고, 합이 100%가 되면 저장할 수 있습니다.
    </p>
  </div>
  <table class="grid-table">
    <thead><tr><th class="text-left">자산</th><th class="text-right">지금</th><th class="text-right">목표</th></tr></thead>
    <tbody>
      {#each draft.rows as r (r.id)}
        {const bad = $derived(r.pct.trim() ? percentError(r.pct.trim(), 0) : '')}
        <tr>
          <td>{label(r.id)}</td>
          <td class="text-right text-muted-foreground tabular-nums">{pct(now(r.id))}</td>
          <td class="text-right whitespace-nowrap">
            <input bind:value={r.pct} aria-label="{label(r.id)} 목표 비중" aria-invalid={!!bad} inputmode="decimal" maxlength="6" autocomplete="off" class="field min-h-8 w-20 text-right tabular-nums" /> %
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  <div class="flex flex-wrap items-center justify-between gap-2">
    <Dropdown
      label="갖고 있지 않은 자산 더하기"
      icon="plus"
      options={addable}
      disabled={busy}
      onchange={(id) => {
        draft.rows.push({ id, pct: '' });
        draft.typed = true;
      }}
    />
    <p role="status" class="font-medium tabular-nums {rest === 0 ? '' : 'text-warn'}" data-testid="targets-left">
      {#if rest === null}숫자가 아닌 칸이 있습니다. 소수는 둘째 자리까지 됩니다.{:else if rest === 0}합 100%{:else if rest > 0}{asPercent(rest)}% 남음{:else}{asPercent(-rest)}% 넘음{/if}
    </p>
  </div>
  <NumberField label="허용 폭" bind:value={draft.band} unit="%p" failed={bandError(draft.band.trim())} hint="목표에서 이만큼 넘게 벗어나면 알려 줍니다. 5%p는 흔히 쓰는 시작값일 뿐, 더 낫다는 근거는 없습니다." />
  {#if toConfirm}
    <div class="notice" role="alert">
      <p>{toConfirm}.</p>
      <button type="button" class="btn btn-outline mt-2" disabled={busy} onclick={() => save(true)}>확인했고 저장</button>
    </div>
  {/if}
  {#if failed}<p role="alert" class="text-danger">{failed}</p>{/if}
  <div class="flex gap-2">
    <button class="btn btn-primary min-h-9 px-5" disabled={busy || !body}>{busy ? '저장 중…' : '저장'}</button>
    {#if oncancel}<button type="button" class="btn btn-outline min-h-9" onclick={oncancel}>취소</button>{/if}
  </div>
</form>
