<script lang="ts" generics="Id extends string">
  import type { Snippet } from 'svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import { moveChoice } from './choices.ts';

  let { label, options, value, onchange, id, icon, disabled, align = 'start', class: extra = '', option }: {
    label: string;
    options: readonly { id: Id; label: string; disabled?: boolean }[];
    value?: Id;
    onchange: (id: Id) => void;
    id?: string;
    icon?: IconName;
    disabled?: boolean;
    align?: 'start' | 'end';
    class?: string;
    option?: Snippet<[Id]>;
  } = $props();

  const menuId = $props.id();
  const current = $derived(options.find((o) => o.id === value));
  let menu: HTMLDivElement;

  function focusChoice() {
    if (menu.contains(document.activeElement)) return;
    const selected = menu.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:enabled') ?? menu.querySelector<HTMLButtonElement>('button:enabled');
    if (!selected) return;
    selected.focus({ preventScroll: true });
    menu.scrollTop = selected.offsetTop - (menu.clientHeight - selected.offsetHeight) / 2;
  }
</script>

<button
  {id}
  type="button"
  class="btn min-w-0 max-w-full justify-between gap-1.5 rounded-md px-1.5 text-xs hover:bg-muted/70 {extra}"
  aria-label={current ? `${label}: ${current.label}` : label}
  {value}
  disabled={disabled || !options.length}
  popovertarget={menuId}
  onkeydown={(e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!menu.matches(':popover-open')) e.currentTarget.click();
      // The next key can arrive before the browser dispatches toggle.
      focusChoice();
    }
  }}
>
  {#if icon}<Icon name={icon} size={15} class="text-muted-foreground" />{/if}
  <span class="truncate">{current?.label ?? label}</span>
  <Icon name="fold" size={12} class="text-muted-foreground" />
</button>
<div
  bind:this={menu}
  id={menuId}
  popover="auto"
  role="group"
  aria-label={label}
  data-align={align}
  class="dropdown m-auto max-h-[min(24rem,70dvh)] w-max min-w-36 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-md border border-foreground/30 bg-popover p-1 text-xs text-foreground [scrollbar-width:thin]"
  ontoggle={(e) => { if (e.newState === 'open') focusChoice(); }}
>
  {#each options as item (item.id)}
    <button
      type="button"
      class="flex min-h-8 w-full items-center gap-3 rounded-sm px-2 py-1.5 text-left break-keep [overflow-wrap:anywhere] hover:bg-muted aria-pressed:bg-selected aria-pressed:font-medium disabled:opacity-50"
      aria-pressed={item.id === value}
      disabled={item.disabled}
      onkeydown={(e) => moveChoice(e, 'vertical')}
      onclick={() => {
        // Adding a target removes this option immediately, before a native hide action can run.
        menu.hidePopover();
        if (item.id !== value) onchange(item.id);
      }}
    >
      {#if option}{@render option(item.id)}{:else}{item.label}{/if}
      <Icon name="check" size={14} class="ml-auto {item.id === value ? '' : 'invisible'}" />
    </button>
  {/each}
</div>

<style>
  button:has(+ .dropdown:popover-open) {
    background: var(--color-muted);
  }
  button:has(+ .dropdown:popover-open) :global(svg:last-child) {
    rotate: 180deg;
  }
  .dropdown {
    box-shadow: 2px 2px 0 color-mix(in srgb, var(--color-foreground) 30%, transparent);
  }
  .dropdown button:focus-visible {
    outline-offset: -2px;
  }
  /* The popover's invoker is its anchor, including for repeated rows. */
  @supports (position-area: bottom) {
    .dropdown {
      inset: auto;
      position-area: bottom span-right;
      position-try-order: most-height;
      position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
      margin: 4px 0;
      max-height: min(24rem, 70dvh, 100% - 8px);
    }
    .dropdown[data-align='end'] {
      position-area: bottom span-left;
    }
  }
</style>
