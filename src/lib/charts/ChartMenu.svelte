<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import Icon, { type IconName } from '#lib/ui/Icon.svelte';

  let { label, icon, active = false, wide = false, disabled = false, onopen, children }: {
    label: string;
    icon: IconName;
    active?: boolean;
    wide?: boolean;
    disabled?: boolean;
    onopen?: () => void;
    children: Snippet<[() => void]>;
  } = $props();

  const id = $props.id();
  let trigger: HTMLButtonElement;
  let menu: HTMLDivElement;
  let opener: Element | null;
  let expanded = $state(false);

  // Legend shortcuts must open the same popover, anchored to the toolbar.
  export function open() {
    if (!expanded) trigger.click();
  }

  async function toggle(event: ToggleEvent) {
    expanded = event.newState === 'open';
    if (expanded) {
      opener = document.activeElement;
      menu.scrollTop = 0;
      return onopen?.();
    }
    if (!menu.contains(document.activeElement)) return;
    // What is inside goes before the browser can give the focus back. What opened it may be gone too: the name of an indicator just hidden.
    await tick();
    if (document.activeElement === document.body) (opener?.isConnected ? (opener as HTMLElement) : trigger).focus({ preventScroll: true });
  }

  async function navigate(e: KeyboardEvent) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    open();
    await tick();
    const items = [...menu.querySelectorAll<HTMLElement>('input,button:enabled')].filter((item) => item.getClientRects().length);
    items[e.key === 'ArrowUp' ? items.length - 1 : 0]?.focus();
  }
</script>

<button
  bind:this={trigger}
  class="btn min-h-8 gap-1.5 px-1.5 text-xs @max-xl:gap-0.5 @max-xl:px-1 @max-[22rem]:px-0.5 {active || expanded ? 'bg-selected' : ''}"
  aria-label={label} title={label} {disabled} aria-expanded={expanded} aria-controls={id} popovertarget={id} onkeydown={navigate}
>
  <Icon name={icon} size={15} />
  <span class="@max-[39.5rem]:hidden">{label}</span>
  <Icon name="fold" size={12} class="text-muted-foreground {expanded ? 'rotate-180' : ''}" />
</button>
<div
  bind:this={menu} {id} data-wide={wide} popover="auto" role="group" aria-label="{label} 도구"
  class="chart-menu m-auto max-h-[min(25rem,70dvh)] w-max max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain scroll-py-11 rounded-lg border border-border bg-popover p-1 text-[13px] text-foreground [scrollbar-width:thin]"
  onbeforetoggle={toggle}
>
  {#if expanded}{@render children(() => menu.hidePopover())}{/if}
</div>

<style>
  .chart-menu {
    box-shadow: 0 4px 18px rgb(0 0 0 / 12%), 0 1px 4px rgb(0 0 0 / 6%);
  }
  .chart-menu[data-wide='true']:popover-open {
    display: flex;
    width: 37.5rem;
    height: min(24rem, 70dvh);
    padding: 0;
    border-radius: 14px;
    overflow: hidden;
  }
  .chart-menu :global(button:focus-visible) {
    outline-offset: -2px;
  }
  @supports (position-area: bottom) {
    .chart-menu {
      inset: auto;
      position-area: bottom span-all;
      justify-self: anchor-center;
      position-try-fallbacks: flip-block;
      margin: 4px 8px;
      max-height: min(25rem, 70dvh, 100% - 8px);
    }
  }
</style>
