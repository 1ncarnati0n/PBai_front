<script lang="ts">
  import { tick } from 'svelte';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import type { Portfolio } from '#lib/api/client.ts';
  import { pct, qty } from '#lib/format.ts';
  import LimitField from './LimitField.svelte';
  import type { PortfolioStore } from './store.svelte.ts';

  type Group = Portfolio['underlyings']['groups'][number];
  type Member = Group['members'][number];

  let { store, data, onchart }: { store: PortfolioStore; data: Portfolio; onchart: (s: Security) => void } = $props();
  const BASIS: Record<Member['basis'], string> = { manual: '직접 지정', rule: '규칙', self: '규칙 없음' };

  const DEFAULT = 'default'; // the backend's key for every asset without its own limit
  const ownLimit = (id: string) => data.concentration.limits.find((l) => l.underlying === id)?.maxPct ?? null;
  let editing = $state(''); // the group whose own limit is being edited

  let failed = $state('');
  let done = $state('');

  const own = (m: Member) => `${m.market}:${m.code.trim().toUpperCase()}`;
  const field = (m: Member) => `follow-${m.market}-${m.code}`;

  async function closeEditor() {
    const id = editing;
    editing = '';
    await tick();
    document.getElementById(`limit-edit-${id}`)?.focus();
  }

  async function change(m: Member, underlying: string | null) {
    done = '';
    failed = await (underlying === null ? store.unfollow(m.market, m.code) : store.follow(m.market, m.code, underlying));
    const group = store.data?.underlyings.groups.find((g) => g.members.some((x) => x.market === m.market && x.code === m.code));
    if (!failed && group) done = `${m.name}: ${group.label} 묶음에 있습니다.`;
    // The row moved to another group, so its control was rebuilt.
    await tick();
    const select = document.getElementById(field(m)) as HTMLSelectElement | null;
    if (select) {
      if (failed) select.value = group?.id ?? own(m);
      select.focus();
    }
  }
</script>

{#if failed}<p role="alert" class="mb-2 text-red-300">묶음을 바꾸지 못했습니다: {failed}</p>{/if}
<p role="status" class="min-h-4 text-zinc-400">{done}</p>

<div class="mb-2 rounded border border-zinc-800 p-3">
  <LimitField {store} underlying={DEFAULT} label="한 자산 노출 한도" saved={data.concentration.defaultLimitPct} />
  <p class="mt-1 text-zinc-400">
    {data.concentration.state === 'no_limits'
      ? '한도를 넣기 전에는 경고하지 않습니다. 총자산 대비 노출(배수 반영)이 한도를 넘으면 위에 알려 줍니다.'
      : '총자산 대비 노출(배수 반영)이 한도를 넘으면 위에 알려 줍니다. 자산마다 다른 한도를 둘 수도 있습니다.'}
  </p>
</div>

<ul aria-label="자산별 묶음">
  {#each data.underlyings.groups as g (g.id)}
    {const special = $derived(ownLimit(g.id))}
    {const limit = $derived(special ?? data.concentration.defaultLimitPct)}
    {const over = $derived(data.concentration.breaches.some((b) => b.underlying === g.id))}
    <li class="border-b border-zinc-800 py-2" data-testid="group-{g.id}">
      <div class="flex items-baseline gap-3 tabular-nums">
        <h3 class="flex-1 text-sm font-medium text-zinc-100">{g.label}</h3>
        <span class="text-zinc-400">비중 {pct(g.weightPct)}</span>
        <span class="text-zinc-100">
          노출 {g.grossPct == null ? '배수 모름' : pct(g.grossPct)}{g.netPct !== g.grossPct ? ` · 순 ${pct(g.netPct)}` : ''}
        </span>
      </div>
      {#if g.grossPct != null}
        <div class="relative mt-1 h-1.5 overflow-hidden rounded bg-zinc-800" aria-hidden="true">
          <div class="h-full {over ? 'bg-amber-400' : 'bg-zinc-400'}" style:width="{g.grossPct}%"></div>
          {#if limit !== null}<div class="absolute inset-y-0 w-0.5 bg-zinc-50" style:left="{limit}%"></div>{/if}
        </div>
      {/if}
      <div class="mt-1 flex min-h-6 flex-wrap items-center gap-2 text-zinc-400">
        {#if editing === g.id}
          <LimitField {store} underlying={g.id} label="{g.label} 한도" saved={special} ondone={closeEditor} />
          <button class="min-h-6 rounded px-2 text-zinc-200 hover:bg-zinc-700" onclick={closeEditor}>닫기</button>
        {:else}
          {#if over}<span class="rounded bg-amber-500/20 px-1 text-amber-200">한도 초과</span>{/if}
          <span class="tabular-nums">{limit === null ? '한도 없음' : `한도 ${pct(limit)}${special === null ? '' : ' (이 자산만)'}`}</span>
          <button class="min-h-6 rounded px-1 text-zinc-300 underline underline-offset-2 hover:text-zinc-100" id="limit-edit-{g.id}" aria-label="{g.label} 한도 따로 정하기" onclick={() => (editing = g.id)}
            >{special === null ? '따로 정하기' : '바꾸기'}</button
          >
        {/if}
      </div>
      <ul class="mt-1" aria-label="{g.label} 종목">
        {#each g.members as m (own(m))}
          <li class="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-0.5 pl-3">
            <span class="min-w-32 flex-1">
              <button
                class="min-h-6 rounded text-left text-zinc-200 underline decoration-zinc-600 underline-offset-2 hover:decoration-zinc-100"
                title="차트 열기"
                onclick={() => onchart({ market: m.market, code: m.code, name: m.name })}>{m.name}</button
              >
              {#if m.code !== m.name}<span class="ml-1 text-zinc-400">{m.code}</span>{/if}
              {#if m.leverage !== '1'}
                <span class="ml-1 rounded bg-zinc-700 px-1 whitespace-nowrap text-zinc-100">{m.leverage == null ? '배수 모름' : `${qty(m.leverage)}배`}</span>
              {/if}
            </span>
            <span class="text-right text-zinc-300 tabular-nums">{pct(m.weightPct)}{m.leverage !== '1' && m.exposurePct != null ? ` → ${pct(m.exposurePct)}` : ''}</span>
            <select
              id={field(m)}
              aria-label="{m.name} 묶음"
              class="min-h-6 w-40 rounded border border-zinc-500 bg-zinc-900 px-1 text-zinc-100 disabled:opacity-50"
              value={g.id}
              onchange={(e) => change(m, e.currentTarget.value)}
              disabled={store.busy}
            >
              {#each data.underlyings.choices as c (c.id)}<option value={c.id}>{c.id === own(m) ? '따로 보기' : c.label}</option>{/each}
            </select>
            <span class="w-14 text-zinc-400">{BASIS[m.basis]}</span>
            {#if m.basis === 'manual'}
              <button
                class="min-h-6 rounded px-2 text-zinc-200 hover:bg-zinc-700 disabled:opacity-50"
                aria-label="{m.name} 묶음 규칙으로 되돌리기"
                onclick={() => change(m, null)}
                disabled={store.busy}>되돌리기</button
              >
            {/if}
          </li>
        {/each}
      </ul>
    </li>
  {/each}
</ul>
<p class="mt-2 text-zinc-400">
  같은 지수나 같은 원자재를 따라가는 종목을 묶습니다. 지수 ETF 안에 든 개별 종목까지 나누어 세지는 않습니다. 현금은 빠져 있습니다.
</p>
