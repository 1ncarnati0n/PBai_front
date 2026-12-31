<script lang="ts">
  import { tick } from 'svelte';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Agent from './Agent.svelte';
  import type { Screen } from './screen.ts';
  import type { AgentStore } from './store.svelte.ts';

  // The agent at the bottom right of every screen, to be asked about what is in view. The button stands
  // below the panels, whose corner always holds figures. Gone while the agent's own panel is in view.
  let { agent, portfolio, screen, docked, ondock }: {
    agent: AgentStore;
    portfolio: PortfolioStore;
    screen?: Screen;
    docked: boolean;
    /** Shows the agent's panel, with the same conversation. */
    ondock: () => void;
  } = $props();
  const SHORTCUT = /Mac|iP/.test(navigator.platform) ? '⌘J' : 'Ctrl+J';

  let shown = $state(false);
  let left = $state(false); // closed before the answer came
  let root: HTMLElement;
  let button = $state<HTMLElement>();
  let card = $state<HTMLElement>();
  let back: Element | null = null; // where the keyboard was
  const last = $derived(agent.runs.find((r) => r.conversationId === agent.conversation));
  const label = $derived(!left || !last ? 'AI에게 묻기' : last.state === 'running' ? '답하는 중…' : last.state === 'done' ? '답이 왔습니다' : '답하지 못했습니다');

  $effect(() => {
    if (docked) shown = left = false;
  });

  function open() {
    back = document.activeElement;
    shown = true;
    left = false;
  }
  async function close() {
    const inside = card?.contains(document.activeElement);
    shown = false;
    left = last?.state === 'running';
    await tick();
    if (inside) ((back !== document.body && back?.isConnected ? back : button) as HTMLElement | undefined)?.focus();
  }
  function shortcut(e: KeyboardEvent) {
    // By its place on the keyboard: with Hangul on, `key` is ㅓ.
    if (e.code !== 'KeyJ' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.repeat || root.closest('[inert]')) return;
    e.preventDefault();
    if (docked) ondock();
    else if (shown) void close();
    else open();
  }
  function escape(e: KeyboardEvent) {
    // A menu open inside goes first, and so does a Hangul syllable.
    if (e.key !== 'Escape' || e.isComposing || card?.querySelector(':popover-open')) return;
    e.preventDefault(); // or a chart that fills the workspace would shrink as well
    void close();
  }
</script>

<svelte:window onkeydown={shortcut} />

{#snippet actions()}
  <button class="btn w-8 px-0 max-sm:hidden" aria-label="패널로 열기" title="패널로 열기" onclick={ondock}><Icon name="aside" size={14} /></button>
  <button class="btn w-8 px-0" aria-label="닫기" title="닫기 (Esc)" onclick={close}><Icon name="close" /></button>
{/snippet}

<div bind:this={root} class="contents">
  {#if !docked}
    <button
      bind:this={button}
      class="btn btn-toggle mr-2 mb-1 min-h-7 justify-self-end text-xs max-sm:order-3 max-sm:m-0 max-sm:min-h-12 max-sm:min-w-12 max-sm:rounded-xl"
      aria-haspopup="dialog"
      aria-expanded={shown}
      aria-keyshortcuts="Meta+J Control+J"
      onclick={() => (shown ? close() : open())}
      ><Icon name="agent" size={15} class="max-sm:size-[19px]" /><span class={left ? 'text-foreground' : 'max-sm:sr-only'} aria-live="polite">{label}</span><span class="max-sm:hidden" aria-hidden="true"><kbd>{SHORTCUT}</kbd></span></button
    >
    {#if shown}
      <!-- Not modal: the screen behind it is what the question is about. Above dockview's floating windows (999). -->
      <div
        bind:this={card}
        role="dialog"
        aria-label="AI에게 묻기"
        tabindex="-1"
        onkeydown={escape}
        class="corner absolute right-2 bottom-9 z-[1000] flex max-h-[calc(100%-2.75rem)] w-[26rem] flex-col overflow-hidden rounded-2xl border border-border bg-surface outline-none max-sm:inset-x-0 max-sm:bottom-12 max-sm:w-auto max-sm:rounded-b-none {agent.conversation ? 'h-[42rem] max-sm:h-[72%]' : ''}"
      >
        <Agent {agent} {portfolio} {screen} {actions} focus />
      </div>
    {/if}
  {/if}
</div>

<style>
  .corner {
    box-shadow: 0 16px 52px rgb(0 0 0 / 34%), 0 2px 6px rgb(0 0 0 / 14%);
  }
</style>
