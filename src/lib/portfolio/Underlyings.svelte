<script lang="ts">
  import Dropdown from '#lib/ui/Dropdown.svelte';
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

  async function openEditor(id: string) {
    editing = id;
    await tick();
    document.getElementById(`limit-${id}`)?.focus();
  }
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
    document.getElementById(field(m))?.focus();
  }
</script>

{#if failed}<p role="alert" class="mb-2 text-danger">묶음을 바꾸지 못했습니다: {failed}</p>{/if}
<p role="status" class="text-muted-foreground">{done}</p>

<div class="card mb-2.5 px-4 py-3">
  <LimitField {store} underlying={DEFAULT} label="한 자산 노출 한도" saved={data.concentration.defaultLimitPct} />
  <p class="mt-1.5 text-xs text-muted-foreground">
    {data.concentration.state === 'no_limits'
      ? '한도를 넣기 전에는 경고하지 않습니다. 총자산 대비 노출(배수 반영)이 한도를 넘으면 위에 알려 줍니다.'
      : '총자산 대비 노출(배수 반영)이 한도를 넘으면 위에 알려 줍니다. 자산마다 다른 한도를 둘 수도 있습니다.'}
  </p>
</div>

<ul aria-label="자산별 묶음" class="grid items-start gap-2.5 @5xl:grid-cols-2">
  {#each data.underlyings.groups as g (g.id)}
    {const special = $derived(ownLimit(g.id))}
    {const limit = $derived(special ?? data.concentration.defaultLimitPct)}
    {const over = $derived(data.concentration.breaches.some((b) => b.underlying === g.id))}
    <li class="card px-4 py-3" data-testid="group-{g.id}">
      <div class="flex items-baseline gap-3 tabular-nums">
        <h3 class="flex-1 font-medium text-foreground">{g.label}</h3>
        <span class="text-muted-foreground">비중 {pct(g.weightPct)}</span>
        <span class="text-foreground">
          노출 {g.grossPct == null ? '배수 모름' : pct(g.grossPct)}{g.netPct !== g.grossPct ? ` · 순 ${pct(g.netPct)}` : ''}
        </span>
      </div>
      {#if g.grossPct != null}
        <div class="relative mt-2 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div class="h-full {over ? 'bg-warn-fill' : 'bg-foreground'}" style:width="{g.grossPct}%"></div>
          {#if limit !== null}<div class="absolute inset-y-0 w-0.5 bg-foreground ring-2 ring-card" style:left="{limit}%"></div>{/if}
        </div>
      {/if}
      <div class="mt-1 flex min-h-6 flex-wrap items-center gap-2 text-muted-foreground">
        {#if editing === g.id}
          <LimitField {store} underlying={g.id} label="{g.label} 한도" saved={special} ondone={closeEditor} />
          <button class="btn self-start" onclick={closeEditor}>닫기</button>
        {:else}
          {#if over}<span class="badge text-warn">한도 초과</span>{/if}
          <span class="tabular-nums">{limit === null ? '한도 없음' : `한도 ${pct(limit)}${special === null ? '' : ' (이 자산만)'}`}</span>
          <button class="link" id="limit-edit-{g.id}" aria-label="{g.label} 한도 따로 정하기" onclick={() => openEditor(g.id)}
            >{special === null ? '따로 정하기' : '바꾸기'}</button
          >
        {/if}
      </div>
      <ul class="mt-2 border-t border-border pt-1.5" aria-label="{g.label} 종목">
        {#each g.members as m (own(m))}
          <li class="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-0.5">
            <span class="min-w-32 flex-1">
              <button
                class="link"
                title="차트 열기"
                onclick={() => onchart({ market: m.market, code: m.code, name: m.name })}>{m.name}</button
              >
              {#if m.code !== m.name}<span class="ml-1 text-muted-foreground">{m.code}</span>{/if}
              {#if m.leverage !== '1'}
                <span class="ml-1 badge text-foreground">{m.leverage == null ? '배수 모름' : `${qty(m.leverage)}배`}</span>
              {/if}
            </span>
            <span class="text-right text-foreground/85 tabular-nums">{pct(m.weightPct)}{m.leverage !== '1' && m.exposurePct != null ? ` → ${pct(m.exposurePct)}` : ''}</span>
            <Dropdown
              id={field(m)}
              label="{m.name} 묶음"
              class="w-40"
              options={data.underlyings.choices.map((c) => ({ id: c.id, label: c.id === own(m) ? '따로 보기' : c.label }))}
              value={g.id}
              onchange={(id) => change(m, id)}
              disabled={store.busy}
            />
            <span class="w-14 text-muted-foreground">{BASIS[m.basis]}</span>
            {#if m.basis === 'manual'}
              <button
                class="btn"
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
<p class="mt-3 text-xs text-muted-foreground">
  같은 지수나 같은 원자재를 따라가는 종목을 묶습니다. 지수 ETF 안에 든 개별 종목까지 나누어 세지는 않습니다. 현금은 빠져 있습니다.
</p>
