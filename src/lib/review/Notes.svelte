<script lang="ts">
  import type { Api, InvestmentNote } from '#lib/api/client.ts';
  import type { Security } from '#lib/charts/store.svelte.ts';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Evidence from './Evidence.svelte';
  import Icon from '#lib/ui/Icon.svelte';

  let { api, store, account, showChart, today }: {
    api: Api; store: PortfolioStore; account: string; showChart: (s: Security) => void; today: string
  } = $props();

  let notes = $state.raw<InvestmentNote[]>();
  let selected = $state('');
  let failed = $state('');
  let busy = $state(false);
  const due = (note: InvestmentNote) => !note.reviewed && !!note.reviewDate && note.reviewDate <= today;
  const ordered = $derived(notes?.toSorted((a, b) => Number(!!a.reviewed) - Number(!!b.reviewed) || Number(due(b)) - Number(due(a))));

  $effect(() => {
    void store.notesRevision;
    const ctrl = new AbortController();
    failed = '';
    api.GET('/api/v1/accounts/{account}/notes', { params: { path: { account } }, signal: ctrl.signal })
      .then(({ data }) => {
        if (ctrl.signal.aborted) return;
        if (data) notes = data.notes;
        else failed = '노트를 불러오지 못했습니다.';
      }).catch(() => { if (!ctrl.signal.aborted) failed = '노트 서버에 연결할 수 없습니다.'; });
    return () => ctrl.abort();
  });

  async function finish(id: string) {
    busy = true;
    try {
      const result = await api.POST('/api/v1/accounts/{account}/notes/{id}/review', { params: { path: { account, id } } });
      if (!result.response.ok) throw new Error();
      store.notesRevision++;
    } catch {
      failed = '재검토 완료를 저장하지 못했습니다.';
    } finally {
      busy = false;
    }
  }
</script>

<section class="card min-w-0 p-4" aria-label="판단 노트">
  <header class="mb-2 flex items-center gap-2">
    <Icon name="journal" /><h3 class="font-semibold">판단 노트</h3>
    {#if notes?.some(due)}<span class="badge text-warn">재검토 {notes.filter(due).length}건</span>{/if}
  </header>
  {#if failed}<p class="text-danger" role="alert">{failed} <button class="btn" onclick={() => store.notesRevision++}>다시 읽기</button></p>{/if}
  {#if ordered?.length}
    <div class="max-h-[28rem] divide-y divide-border overflow-y-auto">
      {#each ordered as note (note.id)}
        <article class="py-3">
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <button class="font-semibold text-foreground hover:underline" onclick={() => showChart({ market: note.market, code: note.code, name: note.code })}>{note.code}</button>
            {new Date(note.created).toLocaleDateString('ko-KR')}
            {#if note.reviewed}<span class="ml-auto">검토 완료 · {new Date(note.reviewed).toLocaleDateString('ko-KR')}</span>
            {:else if note.reviewDate}<span class="ml-auto {due(note) ? 'text-warn' : ''}">{note.reviewDate} 재검토</span>{/if}
          </div>
          <p class="my-1.5 whitespace-pre-wrap wrap-anywhere">{note.reason}</p>
          {#if note.condition}<p class="wrap-anywhere text-muted-foreground">확인 조건 · {note.condition}</p>{/if}
          <div class="mt-1 flex flex-wrap gap-2">
            <button class="btn btn-outline text-xs" aria-expanded={selected === note.id} onclick={() => selected = selected === note.id ? '' : note.id}>{selected === note.id ? '근거 접기' : '당시 근거 열기'}</button>
            {#if !note.reviewed}<button class="btn text-xs" disabled={busy} onclick={() => finish(note.id)}>검토 완료</button>{/if}
          </div>
          {#if selected === note.id}<Evidence {api} {note} />{/if}
        </article>
      {/each}
    </div>
  {:else if !failed}
    <p class="mt-3 text-muted-foreground">{notes ? '차트에서 노트 아이콘을 눌러 판단과 다시 확인할 조건을 기록하세요.' : '노트를 불러오는 중…'}</p>
  {/if}
</section>
