<script lang="ts">
  import type { Api, InvestmentNote } from '#lib/api/client.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import { day } from '#lib/format.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Evidence from './Evidence.svelte';
  import { keepFocus } from '#lib/ui/focus.ts';
  import Icon from '#lib/ui/Icon.svelte';

  let { api, store, account, nameOf, showChart, today }: {
    api: Api; store: PortfolioStore; account: string; nameOf: (s: Pick<Security, 'market' | 'code'>) => string | undefined; showChart: (s: Security) => void; today: string
  } = $props();

  let notes = $state.raw<InvestmentNote[]>();
  let selected = $state('');
  let failed = $state('');
  let busy = $state(false);
  let root: HTMLElement;
  let asking = $state(''); // the note about to be marked as reviewed, which cannot be taken back
  let next: string[] = []; // where the focus goes, once, when the list is read again
  const at = (id: string, what: string) => `[data-note="${id}"] ${what}`;
  const due = (note: InvestmentNote) => !note.reviewed && !!note.reviewDate && note.reviewDate <= today;
  const ordered = $derived(notes?.toSorted((a, b) => Number(!!a.reviewed) - Number(!!b.reviewed) || Number(due(b)) - Number(due(a))));

  $effect(() => {
    void store.notesRevision;
    const ctrl = new AbortController();
    failed = '';
    api.GET('/api/v1/accounts/{account}/notes', { params: { path: { account } }, signal: ctrl.signal })
      .then(({ data }) => {
        if (ctrl.signal.aborted) return;
        if (data) void keepFocus(root, (notes = data.notes), ...next.splice(0));
        else failed = '노트를 불러오지 못했습니다.';
      }).catch(() => { if (!ctrl.signal.aborted) failed = '노트 서버에 연결할 수 없습니다.'; });
    return () => ctrl.abort();
  });

  async function finish(id: string) {
    busy = true;
    try {
      const result = await api.POST('/api/v1/accounts/{account}/notes/{id}/review', { params: { path: { account, id } } });
      if (!result.response.ok) throw new Error();
      asking = '';
      next = [at(id, '[aria-expanded]')];
      store.notesRevision++;
    } catch {
      failed = '재검토 완료를 저장하지 못했습니다.';
    } finally {
      busy = false;
    }
  }
</script>

<section bind:this={root} class="card min-w-0 p-4" aria-label="판단 노트">
  <header class="mb-2 flex items-center gap-2">
    <Icon name="journal" /><h3 class="font-semibold">판단 노트</h3>
    {#if notes?.some(due)}<span class="badge text-warn">재검토 {notes.filter(due).length}건</span>{/if}
  </header>
  {#if failed}<p class="text-danger" role="alert">{failed} <button class="btn btn-outline ml-1" onclick={() => store.notesRevision++}>다시 시도</button></p>{/if}
  {#if ordered?.length}
    <div class="max-h-[28rem] divide-y divide-border overflow-y-auto">
      {#each ordered as note (note.id)}
        {const name = $derived(nameOf(note))}
        <article class="py-3" data-note={note.id}>
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <button class="font-semibold text-foreground hover:underline" onclick={() => showChart({ market: note.market, code: note.code, name: name ?? note.code })}>{name ?? note.code}</button>
            {#if name}{note.code}{/if}
            {day(note.created)}
            {#if note.reviewed}<span class="ml-auto">검토 완료 · {day(note.reviewed)}</span>
            {:else if note.reviewDate}<span class="ml-auto {due(note) ? 'text-warn' : ''}">{note.reviewDate} 재검토</span>{/if}
          </div>
          <p class="my-1.5 whitespace-pre-wrap wrap-anywhere">{note.reason}</p>
          {#if note.condition}<p class="wrap-anywhere text-muted-foreground">확인 조건 · {note.condition}</p>{/if}
          <div class="mt-1 flex flex-wrap gap-2">
            <button class="btn btn-outline text-xs" aria-expanded={selected === note.id} onclick={() => selected = selected === note.id ? '' : note.id}>{selected === note.id ? '근거 접기' : '당시 근거 열기'}</button>
            {#if !note.reviewed}<button class="btn text-xs" data-finish aria-expanded={asking === note.id} onclick={() => (asking = asking === note.id ? '' : note.id)}>검토 완료</button>{/if}
          </div>
          {#if asking === note.id}
            <div class="notice mt-2 text-xs" role="group" aria-label="검토 완료 확인">
              <p>재검토 표시를 없애고 오늘 날짜를 남깁니다. 되돌릴 수 없습니다.</p>
              <div class="mt-2 flex gap-2">
                <button class="btn btn-outline" disabled={busy} onclick={() => finish(note.id)}>완료로 남기기</button>
                <button class="btn" onclick={() => keepFocus(root, (asking = ''), at(note.id, '[data-finish]'))}>취소</button>
              </div>
            </div>
          {/if}
          {#if selected === note.id}<Evidence {api} {note} />{/if}
        </article>
      {/each}
    </div>
  {:else if !failed}
    <p class="mt-3 text-muted-foreground">{notes ? '차트에서 노트 아이콘을 눌러 판단과 다시 확인할 조건을 기록하세요.' : '노트를 불러오는 중…'}</p>
  {/if}
</section>
