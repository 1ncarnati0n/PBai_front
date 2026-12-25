<script lang="ts">
  import { moneyError, spoken, tidy } from './draft.ts';

  let { label, value = $bindable(), hint = '', optional = false, oninput }: { label: string; value: string; hint?: string; optional?: boolean; oninput?: () => void } = $props();
  const id = $props.id();
  const failed = $derived(moneyError(value));
</script>

<div class="flex min-w-0 flex-col gap-1">
  <label for={id}>{label}{#if optional}<span class="text-muted-foreground"> (선택)</span>{/if}</label>
  <span class="flex items-center gap-1.5">
    <input
      {id}
      bind:value
      {oninput}
      onblur={() => (value = tidy(value))}
      inputmode="numeric"
      autocomplete="off"
      maxlength="22"
      aria-invalid={!!failed}
      aria-describedby="{id}-note"
      class="field min-h-9 w-full min-w-0 text-right tabular-nums"
    />원
  </span>
  <p id="{id}-note" class="text-xs {failed ? 'text-danger' : 'text-muted-foreground'}">
    {#if failed}{failed}{:else}{#if spoken(value)}<span class="text-foreground">{spoken(value)}</span>{hint && ' · '}{/if}{hint}{/if}
  </p>
</div>
