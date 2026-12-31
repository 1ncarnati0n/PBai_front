<script lang="ts">
  import { onMount } from 'svelte';
  import type { Alert, AlertsView, Api } from '#lib/api/client.ts';
  import { when } from '#lib/format.ts';
  import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { KINDS } from './kinds.ts';

  // What the server noticed. It watches by itself; this only shows it.
  let { api, ongo }: { api: Api; /** Goes to where an alert can be looked into; not given while something covers the workspace. */ ongo?: (kind: Alert['kind']) => void } = $props();
  const EVERY = 60_000;

  let view = $state.raw<AlertsView | null>(null);
  let failed = $state('');
  let shown = $state(false);
  let fresh = $state.raw<string[]>([]); // unread when the list was opened
  let host: HTMLDivElement;
  let button: HTMLButtonElement;

  const open = $derived(view?.alerts.filter((a) => !a.closedAt) ?? []);
  const past = $derived(view?.alerts.filter((a) => a.closedAt) ?? []);
  const unread = $derived(view?.unread ?? 0);

  let turn = 0;
  async function ask(request: () => Promise<{ data?: AlertsView; error?: { detail?: string; title?: string }; response: Response }>) {
    const mine = ++turn; // an answer to an earlier question must not undo a later one
    try {
      const { data, error, response } = await request();
      if (mine !== turn) return;
      if (data) view = data;
      failed = data ? '' : problemText(error, response);
    } catch {
      if (mine === turn) failed = OFFLINE;
    }
  }
  const read = () => ask(() => api.GET('/api/v1/alerts'));

  async function toggle() {
    shown = !shown;
    if (!shown) return;
    await read();
    fresh = view?.alerts.filter((a) => !a.readAt).map((a) => a.id) ?? [];
    if (shown && fresh.length) await ask(() => api.POST('/api/v1/alerts/read', { body: { ids: fresh } }));
  }

  onMount(() => {
    void read();
    const timer = setInterval(() => !shown && !document.hidden && read(), EVERY);
    const seen = () => !document.hidden && !shown && read();
    document.addEventListener('visibilitychange', seen);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  });
</script>

<svelte:window
  onpointerdown={(e) => { if (shown && !host.contains(e.target as Node)) shown = false; }}
  onfocusin={(e) => { if (shown && !host.contains(e.target as Node)) shown = false; }}
  onkeydown={(e) => { if (shown && e.key === 'Escape') { shown = false; button.focus(); } }}
/>

{#snippet item(a: Alert)}
  <li class="py-2.5">
    <p class="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
      <span class="badge text-foreground">{KINDS[a.kind].label}</span>
      {#if fresh.includes(a.id)}<span class="badge text-warn">새 알림</span>{/if}
      <span>{when(a.openedAt)}{a.closedAt ? ` → ${when(a.closedAt)} 끝남` : ''}</span>
    </p>
    <p class="mt-1 {a.closedAt ? 'text-muted-foreground' : 'text-foreground'}">{a.message}</p>
    {#if ongo && !a.closedAt}<button class="link text-xs no-underline hover:underline" onclick={() => { shown = false; ongo(a.kind); }}>{KINDS[a.kind].place} 보기 →</button>{/if}
  </li>
{/snippet}

<div class="relative" bind:this={host}>
  <button
    bind:this={button}
    class="btn btn-outline aria-expanded:border-accent/50 max-sm:px-2"
    aria-expanded={shown}
    aria-controls="alerts"
    aria-label={unread ? `알림, 안 읽은 것 ${unread}개` : '알림'}
    title="알림"
    onclick={toggle}
    ><Icon name="bell" size={16} />{#if unread}<span class="badge min-w-4 justify-center px-1 text-warn" aria-hidden="true">{unread}</span>{/if}</button
  >
  {#if shown}
    <section
      id="alerts"
      aria-label="알림"
      data-testid="alerts"
      class="card absolute top-full right-0 z-50 mt-2 max-h-[70vh] w-96 overflow-y-auto bg-popover p-4 text-[13px] whitespace-normal shadow-lg max-sm:fixed max-sm:inset-x-2 max-sm:top-12 max-sm:w-auto"
    >
      {#if failed}
        <p role="alert" class="mb-2 text-danger">알림을 읽지 못했습니다: {failed}</p>
        <button class="btn btn-outline" onclick={read}>다시 시도</button>
      {/if}
      {#if view}
        <h2 class="font-medium">계속되는 것 {open.length}</h2>
        {#if open.length}<ul class="divide-y divide-border">{#each open as a (a.id)}{@render item(a)}{/each}</ul>
        {:else}<p class="py-2 text-muted-foreground">지금 정해 둔 기준을 벗어난 것이 없습니다.</p>{/if}
        {#if open.some((a) => a.kind === 'drawdown')}
          <p class="notice mb-2">크게 내린 동안에는 위험을 늘리는 변경(상한 올리기, 현금 목표 줄이기)은 바로 저장되지 않습니다. 처음 저장을 누른 때부터 7일 뒤에 다시 저장해야 적용됩니다. 줄이는 변경은 바로 저장됩니다.</p>
        {/if}
        {#if past.length}
          <details class="mt-2">
            <summary class="min-h-6 cursor-pointer font-medium">지난 것 {past.length}</summary>
            <ul class="divide-y divide-border">{#each past as a (a.id)}{@render item(a)}{/each}</ul>
          </details>
        {/if}
        <p class="mt-2 text-xs text-muted-foreground">숫자는 알린 때의 값입니다. 같은 일은 끝날 때까지 한 번만 알립니다. 서버가 꺼져 있으면 살피지 못합니다.</p>
      {:else if !failed}<p class="text-muted-foreground">불러오는 중…</p>{/if}
    </section>
  {/if}
</div>
