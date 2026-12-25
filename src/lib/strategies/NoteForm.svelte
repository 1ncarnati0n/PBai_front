<script lang="ts">
  import type { Snippet } from 'svelte';
  // A decision with its reason, which is kept for good.
  let { label, action, note = $bindable(), busy, blocked = false, onsave, oncancel, children }: {
    label: string; action: string; note: string; busy: boolean; blocked?: boolean; onsave: () => void; oncancel: () => void; children?: Snippet;
  } = $props();
</script>

<form class="mt-3 flex flex-col gap-3 rounded-lg border border-border p-3" aria-label={label} onsubmit={(e) => { e.preventDefault(); if (note.trim() && !blocked && !busy) onsave(); }}>
  {@render children?.()}
  <label class="flex flex-col gap-1">까닭 (기록에 남습니다)<textarea bind:value={note} maxlength="1000" rows="2" class="field py-2"></textarea></label>
  <div class="flex gap-2">
    <button type="submit" class="btn btn-primary" disabled={busy || blocked || !note.trim()}>{busy ? '저장 중…' : action}</button>
    <button type="button" class="btn btn-outline" disabled={busy} onclick={oncancel}>취소</button>
  </div>
</form>
