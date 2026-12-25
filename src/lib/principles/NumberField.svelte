<script lang="ts">
  // A short number with its unit. `failed` is the message for what is typed, '' when it is fine.
  let { label, value = $bindable(), unit, failed, hint = '' }: { label: string; value: string; unit: string; failed: string; hint?: string } = $props();
  const id = $props.id();
</script>

<div class="flex min-w-0 flex-col gap-1">
  <label for={id}>{label}</label>
  <span class="flex items-center gap-1.5">
    <input {id} bind:value inputmode="decimal" autocomplete="off" maxlength="6" aria-invalid={!!failed} aria-describedby="{id}-note" class="field min-h-9 w-20 text-right tabular-nums" />{unit}
  </span>
  <p id="{id}-note" class="text-xs {failed ? 'text-danger' : 'text-muted-foreground'}">{failed || hint}</p>
</div>
