<script lang="ts">
  import type { Api, Chart, Portfolio } from '#lib/api/client.ts';
  import { OFFLINE, problemText, type NoteDraft, type PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';

  let { api, store, chart, name }: { api: Api; store: PortfolioStore; chart: Chart; name: string } = $props();
  let dialog: HTMLDialogElement;
  let basis = $state.raw<{ key: string; portfolio: Portfolio; bars: Chart }>();
  let draft = $state<NoteDraft>({ reason: '', condition: '', reviewDate: '' });
  let error = $state('');
  let saving = $state(false);
  let saved = $state('');

  function start() {
    if (!store.data || saving) return;
    const key = `${store.data.accountId} ${chart.market}:${chart.code}`;
    draft = store.noteDrafts.get(key) ?? { reason: '', condition: '', reviewDate: '' };
    store.noteDrafts.set(key, draft); // what is typed lands in it
    basis = { key, portfolio: store.data, bars: chart };
    error = '';
    dialog.showModal();
  }

  async function save() {
    if (!basis || saving) return;
    const { key, portfolio, bars } = basis;
    saving = true;
    error = '';
    try {
      const result = await api.POST('/api/v1/accounts/{account}/notes', {
        params: { path: { account: portfolio.accountId } },
        body: { snapshotId: portfolio.snapshotId, barSetId: bars.barSetId, market: bars.market, code: bars.code, ...draft }
      });
      if (!result.response.ok) {
        error = problemText(result.error, result.response);
        return;
      }
      store.notesRevision++;
      saved = bars.barSetId;
      store.noteDrafts.delete(key);
      dialog.close();
    } catch {
      error = OFFLINE;
    } finally {
      saving = false;
    }
  }
</script>

<button class="btn size-6 min-h-6 shrink-0 self-center px-0 text-muted-foreground" aria-label="판단 노트 쓰기" aria-disabled={saving} title={saved === chart.barSetId ? '저장됨 · 오늘의 점검에서 확인' : '판단 노트 쓰기'} onclick={start}>
  <Icon name={saved === chart.barSetId ? 'check' : 'journal'} />
</button>
<dialog bind:this={dialog} class="m-auto w-[min(440px,94vw)] rounded-2xl border border-border bg-popover text-[13px] text-foreground shadow-xl backdrop:bg-black/40" aria-label="판단 노트">
  {#if basis}
    <form class="grid gap-4 p-5" onsubmit={(e) => { e.preventDefault(); void save(); }}>
      <header>
        <h3 class="text-base font-semibold">{name} 판단 노트</h3>
        <p class="mt-1 text-xs text-muted-foreground">현재 일봉과 {basis.portfolio.accountMasked} 계좌 기록을 함께 보관합니다.</p>
      </header>
      <label>판단과 이유
        <textarea class="field mt-1 block min-h-24 w-full resize-y" required maxlength="2000" bind:value={draft.reason} placeholder="지금 결정을 내리거나 보류한 이유를 적어 주세요."></textarea>
      </label>
      <label>다시 확인할 조건
        <input class="field mt-1 block w-full" maxlength="400" bind:value={draft.condition} placeholder="예) 다음 분기 실적 발표 후" />
      </label>
      <label>재검토 날짜
        <input type="date" class="field mt-1 block w-full" bind:value={draft.reviewDate} />
      </label>
      <p class="text-xs text-muted-foreground">조건이나 날짜 중 하나를 적어 주세요. 저장한 노트는 오늘의 점검에서 볼 수 있습니다.</p>
      {#if error}<p role="alert" class="text-danger">{error}</p>{/if}
      <div class="flex justify-end gap-2">
        <button type="button" class="btn" onclick={() => dialog.close()}>취소</button>
        <button class="btn btn-primary" disabled={saving || !draft.reason.trim() || (!draft.condition.trim() && !draft.reviewDate)}>노트 저장</button>
      </div>
    </form>
  {/if}
</dialog>
