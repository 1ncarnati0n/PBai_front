<script lang="ts">
  import { pct } from '#lib/format.ts';
  import { keepFocus } from '#lib/ui/focus.ts';
  import type { PortfolioStore } from './store.svelte.ts';

  // One concentration limit: `saved` is the stored percent, null when there is none.
  let { store, underlying, label, saved, ondone }: { store: PortfolioStore; underlying: string; label: string; saved: string | null; ondone?: () => void } = $props();

  // Follows the stored value until the user types.
  let typed = $derived(saved ?? '');
  let failed = $state('');
  let gone = $state(''); // the limit just taken away, to put back
  let form: HTMLFormElement;
  const id = $derived(`limit-${underlying}`);
  const button = 'btn btn-outline';

  async function save(e: SubmitEvent) {
    e.preventDefault();
    const value = typed.trim().replace(/%$/, '').trim();
    if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) {
      failed = '0보다 큰 숫자를 넣으세요. 소수는 둘째 자리까지 됩니다. 예: 20';
      return;
    }
    failed = await store.setLimit(underlying, value);
    if (failed) return;
    gone = '';
    ondone?.();
  }
  async function remove() {
    const was = saved!;
    failed = await store.removeLimit(underlying);
    if (!failed) gone = was;
  }
  async function undo() {
    failed = await store.setLimit(underlying, gone);
    if (!failed) gone = '';
  }
</script>

<form bind:this={form} class="flex flex-wrap items-center gap-2" onsubmit={save}>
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
      class="field w-16 text-right tabular-nums"
    />%
  </span>
  <button class={button} disabled={store.busy}>저장</button>
  {#if saved !== null}<button type="button" class={button} aria-label="{label} 없애기" data-remove onclick={() => keepFocus(form, remove(), '[data-undo]')} disabled={store.busy}>없애기</button>{/if}
  {#if failed}<p id="{id}-error" role="alert" class="w-0 min-w-full text-danger">{failed}</p>{/if}
  <p role="status" class="w-0 min-w-full empty:hidden">
    {#if gone}한도 {pct(gone)}를 없앴습니다. <button type="button" class="link" data-undo onclick={() => keepFocus(form, undo(), '[data-remove]')} disabled={store.busy}>되돌리기</button>{/if}
  </p>
</form>
