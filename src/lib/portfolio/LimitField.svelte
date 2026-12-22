<script lang="ts">
  import type { PortfolioStore } from './store.svelte.ts';

  // One concentration limit: `saved` is the stored percent, null when there is none.
  let { store, underlying, label, saved, ondone }: { store: PortfolioStore; underlying: string; label: string; saved: string | null; ondone?: () => void } = $props();

  // Follows the stored value until the user types.
  let typed = $derived(saved ?? '');
  let failed = $state('');
  const id = $derived(`limit-${underlying}`);
  const button = 'min-h-6 rounded px-2 text-zinc-200 hover:bg-zinc-700 disabled:opacity-50';

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const value = typed.trim().replace(/%$/, '').trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) {
      failed = '0보다 큰 숫자를 넣으세요. 소수는 둘째 자리까지 됩니다. 예: 20';
      return;
    }
    failed = await store.setLimit(underlying, value);
    if (!failed) ondone?.();
  }
  async function remove() {
    failed = await store.removeLimit(underlying);
    if (!failed) ondone?.();
  }
</script>

<form class="flex flex-wrap items-center gap-2" onsubmit={save}>
  <label for={id}>{label}</label>
  <span class="flex items-center gap-1">
    <input
      {id}
      bind:value={typed}
      inputmode="decimal"
      autocomplete="off"
      maxlength="7"
      aria-invalid={!!failed}
      aria-describedby={failed ? `${id}-error` : undefined}
      class="w-16 rounded border border-zinc-500 bg-zinc-900 px-2 py-1 text-right text-zinc-100 tabular-nums focus:border-zinc-200 focus:outline-none"
    />%
  </span>
  <button class={button} disabled={store.busy}>저장</button>
  {#if saved !== null}<button type="button" class={button} aria-label="{label} 없애기" onclick={remove} disabled={store.busy}>없애기</button>{/if}
  {#if failed}<p id="{id}-error" role="alert" class="w-full text-red-300">{failed}</p>{/if}
</form>
