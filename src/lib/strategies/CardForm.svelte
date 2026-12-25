<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import type { BacktestData, Candidate, StrategyCard } from '#lib/api/client.ts';
  import { toDraft, toSpec } from '#lib/backtest/draft.ts';
  import SpecFields from '#lib/backtest/SpecFields.svelte';
  import NumberField from '#lib/principles/NumberField.svelte';
  import { percentError } from '#lib/principles/draft.ts';
  import Segmented from '#lib/ui/Segmented.svelte';
  import { REASONS, sources } from './labels.ts';

  let { data, from, busy, onsave, oncancel }: { data: BacktestData; from?: Candidate; busy: boolean; onsave: (c: StrategyCard) => void; oncancel: () => void } = $props();
  const id = $props.id();
  // svelte-ignore state_referenced_locally -- a form starts from one candidate and is then the user's
  const start = from;
  let draft = $state(untrack(() => toDraft(start?.spec ?? data.defaults)));
  let name = $state(start?.name ?? '');
  let hypothesis = $state(start?.hypothesis ?? '');
  let evidence = $state(start ? sources(start) : '');
  let dropWhen = $state(start?.against ?? '');
  let reason = $state<StrategyCard['reason']>(start ? 'performance' : 'goal');
  let maxDrawdownPct = $state('');
  let maxLagPct = $state('0');
  let first: HTMLInputElement;
  // A candidate is taken from further down: go to where it went.
  onMount(() => { if (start) first.focus(); });
  const spec = $derived(toSpec(draft));
  const drawdownError = $derived(maxDrawdownPct ? percentError(maxDrawdownPct, 1) : '');
  const lagError = $derived(percentError(maxLagPct, 0, 20));
  const missing = $derived(!name.trim() || !hypothesis.trim() || !maxDrawdownPct);
  const ready = $derived(!!spec && !missing && !drawdownError && !lagError);
</script>

<form
  class="card mb-3 flex flex-col gap-4 px-4 py-3"
  aria-label="새 전략 적기"
  onsubmit={(e) => {
    e.preventDefault();
    if (ready && spec && !busy) onsave({ name, hypothesis, evidence, dropWhen, reason, maxDrawdownPct, maxLagPct, spec, candidateId: start?.id });
  }}
>
  <div>
    <h2 class="font-medium text-foreground">새 전략 적기</h2>
    <p class="mt-1 text-muted-foreground">결과를 보기 전에 적습니다. 저장하면 고치거나 지울 수 없습니다. 바꾸고 싶으면 새로 적습니다.</p>
    {#if start}<p class="mt-1 text-muted-foreground">연구 후보에서 옮겨 왔습니다. 읽고 고친 뒤, 버릴 낙폭을 직접 정하세요.</p>{/if}
  </div>
  <div class="grid gap-3 @2xl:grid-cols-2">
    <label class="flex flex-col gap-1">이름<input bind:this={first} bind:value={name} maxlength="60" autocomplete="off" class="field min-h-9" /></label>
    <div class="flex flex-col items-start gap-1"><span>왜 지금 바꾸려 하나</span><Segmented label="왜 지금 바꾸려 하나" options={REASONS} bind:value={reason} /></div>
    <label class="flex flex-col gap-1">왜 통할 것으로 보나<textarea bind:value={hypothesis} maxlength="1000" rows="3" class="field py-2"></textarea></label>
    <div class="flex flex-col gap-1">
      <label for="{id}-evidence">근거 (선택)</label>
      <textarea id="{id}-evidence" bind:value={evidence} maxlength="2000" rows="3" aria-describedby="{id}-evidence-note" class="field py-2"></textarea>
      <p id="{id}-evidence-note" class="text-xs text-muted-foreground">{start ? '후보가 인용한 자료이고, 실제로 있는지 확인했습니다. 여기서 고친 것은 확인하지 않습니다.' : '책이나 논문. 실제로 있는지는 확인해 주지 않습니다.'}</p>
    </div>
  </div>

  <SpecFields {data} bind:draft />

  <fieldset>
    <legend class="mb-2 font-medium text-foreground">이러면 버린다</legend>
    <div class="grid gap-3 @md:grid-cols-2 @2xl:grid-cols-3">
      <NumberField label="백테스트 낙폭이 이보다 깊으면" bind:value={maxDrawdownPct} unit="%" failed={drawdownError} hint="견딜 수 있는 만큼. 쓰는 동안 이만큼 내리면 알립니다" />
      <NumberField label="그대로 둔 것보다 이만큼 넘게 뒤지면" bind:value={maxLagPct} unit="%p" failed={lagError} hint="세금 뒤 한 해 수익률. 낙폭을 줄이려는 전략이면 조금 줍니다" />
      <label class="flex flex-col gap-1">다른 조건 (선택)<textarea bind:value={dropWhen} maxlength="1000" rows="2" class="field py-2"></textarea></label>
    </div>
  </fieldset>

  <div class="flex flex-wrap items-center gap-3">
    <button type="submit" class="btn btn-primary" disabled={busy || !ready}>{busy ? '저장하고 확인하는 중…' : '적어 두기'}</button>
    <button type="button" class="btn btn-outline" disabled={busy} onclick={oncancel}>취소</button>
    {#if !spec || drawdownError || lagError}<span class="text-danger">잘못 적은 칸이 있습니다.</span>
    {:else if missing}<span class="text-muted-foreground">이름, 통할 것으로 보는 까닭, 버릴 낙폭을 적으면 저장할 수 있습니다.</span>{/if}
  </div>
</form>
