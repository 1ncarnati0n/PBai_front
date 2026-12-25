<script lang="ts">
  let { label, question = $bindable(), blocked, onask }: { label: string; question: string; blocked: boolean; onask: () => void } = $props();
  const ready = $derived(!blocked && !!question.trim());
  function key(e: KeyboardEvent) {
    // Enter also ends a Hangul syllable, which must not send the question.
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    if (ready) onask();
  }
</script>

<form class="flex items-end gap-2" onsubmit={(e) => { e.preventDefault(); if (ready) onask(); }}>
  <label class="flex min-w-0 flex-1 flex-col gap-1">{label}<textarea bind:value={question} onkeydown={key} maxlength="2000" rows="2" class="field py-2"></textarea></label>
  <button type="submit" class="btn btn-primary" disabled={!ready}>묻기</button>
</form>
