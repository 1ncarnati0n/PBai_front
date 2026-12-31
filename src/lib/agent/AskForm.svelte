<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '#lib/ui/Icon.svelte';

  // `onstop` is given while an answer is on its way: the same button then stops it.
  // `focus` takes the keyboard at once, but not on a touch screen, where a keyboard would cover what is being looked at.
  let { label, question = $bindable(), blocked, focus = false, onask, onstop, children }: {
    label: string;
    question: string;
    blocked: boolean;
    focus?: boolean;
    onask: () => void;
    onstop?: () => void;
    children?: Snippet;
  } = $props();
  const ready = $derived(!blocked && !!question.trim());
  function key(e: KeyboardEvent) {
    // Enter also ends a Hangul syllable, which must not send the question.
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    if (ready) onask();
  }
</script>

<form class="rounded-xl border border-border bg-card transition-colors focus-within:border-input" onsubmit={(e) => { e.preventDefault(); if (ready) onask(); }}>
  <textarea
    {@attach (e) => { if (focus && matchMedia('(pointer: fine)').matches) e.focus(); }}
    bind:value={question}
    onkeydown={key}
    aria-label={label}
    placeholder={label}
    maxlength="2000"
    rows="2"
    class="block max-h-48 min-h-14 w-full resize-none bg-transparent px-3.5 pt-3 text-foreground [field-sizing:content] placeholder:text-muted-foreground focus:outline-none!"
  ></textarea>
  <div class="flex items-end gap-2 pr-2 pb-2 pl-2">
    <div class="flex min-w-0 flex-1 flex-wrap items-center">{@render children?.()}</div>
    <!-- Never `disabled`, which would drop the focus between send and stop. A double click or a held key must not stop what it has just asked. -->
    <button
      type={onstop ? 'button' : 'submit'}
      class="flex size-8 shrink-0 items-center justify-center rounded-full transition-colors {onstop ? 'bg-selected text-foreground' : ready ? 'bg-primary text-primary-foreground' : 'cursor-default bg-selected text-muted-foreground'}"
      aria-label={onstop ? '멈추기' : '묻기'}
      title={onstop ? '멈추기' : '묻기 (Enter)'}
      aria-disabled={!onstop && !ready}
      onkeydown={(e) => { if (e.repeat) e.preventDefault(); }}
      onclick={(e) => { if (e.detail < 2) onstop?.(); }}><Icon name={onstop ? 'stop' : 'up'} class={onstop ? 'fill-current' : ''} /></button
    >
  </div>
</form>
