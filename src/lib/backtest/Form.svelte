<script lang="ts">
  import type { BacktestData, BacktestSpec } from '#lib/api/client.ts';
  import { toSpec, type Draft } from './draft.ts';
  import SpecFields from './SpecFields.svelte';

  let { data, draft = $bindable(), busy, running, onrun }: { data: BacktestData; draft: Draft; busy: boolean; running: boolean; onrun: (s: BacktestSpec) => void } = $props();
  const spec = $derived(toSpec(draft));
</script>

<form
  class="card mb-3 flex flex-col gap-4 px-4 py-3"
  aria-label="백테스트 설정"
  onsubmit={(e) => {
    e.preventDefault();
    if (spec && !busy) onrun(spec);
  }}
>
  <SpecFields {data} bind:draft />

  <div class="flex flex-wrap items-center gap-3">
    <button type="submit" class="btn btn-primary" disabled={busy || !spec}>{running ? '계산 중…' : '돌려 보기'}</button>
    {#if !spec}<span class="text-danger">잘못 적은 칸이 있습니다.</span>{/if}
  </div>
</form>
