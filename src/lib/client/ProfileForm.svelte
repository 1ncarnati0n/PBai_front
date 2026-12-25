<script lang="ts">
  import type { Api, ProfileView } from '#lib/api/client.ts';
  import { qty } from '#lib/format.ts';
  import { OFFLINE, problemText } from '#lib/portfolio/store.svelte.ts';
  import Segmented from '#lib/ui/Segmented.svelte';

  // Mounted anew for each version of `view`, so the fields start from what is saved.
  let { api, view, onsaved, ondirty }: { api: Api; view: ProfileView; onsaved: (v: ProfileView) => void; ondirty: (d: boolean) => void } = $props();

  const BANDS = [{ id: 'unknown', label: '정하지 않음' }, { id: 'low', label: '5,500만 원 이하' }, { id: 'high', label: '5,500만 원 초과' }] as const;
  // svelte-ignore state_referenced_locally
  const saved = view.profile;
  let name = $state(saved.name);
  let year = $state(saved.birthYear == null ? '' : String(saved.birthYear));
  let band = $state(saved.incomeBand);
  let failed = $state('');
  let busy = $state(false);

  const yearError = $derived(!year.trim() || /^(19|20)\d{2}$/.test(year.trim()) ? '' : '네 자리 숫자로 넣으세요. 예: 1990');
  const dirty = $derived(name !== saved.name || year.trim() !== (saved.birthYear == null ? '' : String(saved.birthYear)) || band !== saved.incomeBand);
  $effect(() => ondirty(dirty));

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (busy || yearError) return;
    busy = true;
    failed = '';
    try {
      const { data, error, response } = await api.PUT('/api/v1/profile', {
        body: { baseVersion: view.version, profile: { name, birthYear: year.trim() ? Number(year) : null, incomeBand: band } }
      });
      if (data) onsaved(data);
      else failed = problemText(error, response) + (response.status === 409 ? ' 닫았다가 다시 열면 새 값이 보입니다.' : '');
    } catch {
      failed = OFFLINE;
    } finally {
      busy = false;
    }
  }
</script>

<form class="mx-auto flex max-w-xl flex-col gap-4 px-4 pt-6 pb-10" novalidate onsubmit={save} data-testid="profile">
  <header>
    <h2 class="text-xl font-semibold tracking-tight">유저 정보</h2>
    <p class="mt-1 text-muted-foreground">모두 비워 두어도 됩니다. 이 서버의 DB에만 저장하고 토스나 다른 곳으로 보내지 않습니다.</p>
  </header>
  <section class="card flex flex-col gap-4 p-4">
    <label class="flex flex-col gap-1">이름<input bind:value={name} maxlength="40" autocomplete="off" class="field min-h-9 max-w-64" /></label>
    <div class="flex flex-col gap-1">
      <label for="birth-year">출생연도</label>
      <input id="birth-year" bind:value={year} inputmode="numeric" maxlength="4" autocomplete="off" aria-invalid={!!yearError} aria-describedby="birth-year-note" class="field min-h-9 w-24 tabular-nums" />
      <p id="birth-year-note" class="text-xs {yearError ? 'text-danger' : 'text-muted-foreground'}">
        {#if yearError}{yearError}{:else if view.pensionYear != null && !dirty}{view.pensionYear}년에 55세가 됩니다. 연금저축과 IRP는 그때부터 연금으로 받을 수 있습니다.{:else}연금을 받을 수 있는 해를 알려 드립니다.{/if}
      </p>
    </div>
    <div class="flex flex-col items-start gap-1">
      <span>한 해 총급여</span>
      <Segmented label="한 해 총급여" options={BANDS} bind:value={band} />
      <p class="text-xs text-muted-foreground">
        {#if view.pensionCreditPct != null && !dirty}연금저축과 IRP에 넣은 돈의 세액공제율은 {qty(view.pensionCreditPct)}%입니다(지방소득세 포함, {view.checkedOn}에 확인).{:else}연금 세액공제율이 달라집니다. 근로소득만 있을 때의 기준입니다.{/if}
      </p>
    </div>
  </section>
  {#if failed}<p role="alert" class="text-danger">{failed}</p>{/if}
  <button class="btn btn-primary min-h-9 self-start px-5" disabled={busy || !dirty || !!yearError}>{busy ? '저장 중…' : '저장'}</button>
</form>
