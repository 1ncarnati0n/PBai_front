<script lang="ts">
  import { tick } from 'svelte';
  import type { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Agent from './Agent.svelte';
  import type { Screen } from './screen.ts';
  import type { AgentStore } from './store.svelte.ts';

  // The agent on a phone, which has no room for its panel beside the screen it is asked about: a button at
  // the end of the bottom bar, and a card over the screen. Elsewhere only the shortcut, which goes to the panel.
  let { agent, portfolio, screen, docked, ondock }: {
    agent: AgentStore;
    portfolio: PortfolioStore;
    screen?: Screen;
    /** The panel is where to ask: always but on a phone, and there while it fills the screen. */
    docked: boolean;
    /** Shows the agent's panel, or closes it when the keyboard is in it. */
    ondock: () => void;
  } = $props();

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
  <button class="btn w-8 px-0" aria-label="닫기" title="닫기 (Esc)" onclick={close}><Icon name="close" /></button>
{/snippet}

<div bind:this={root} class="contents">
  {#if !docked}
    <button
      bind:this={button}
      class="btn btn-toggle order-3 min-h-12 min-w-12 rounded-xl text-xs"
      aria-haspopup="dialog"
      aria-expanded={shown}
      aria-keyshortcuts="Meta+J Control+J"
      onclick={() => (shown ? close() : open())}
      ><Icon name="agent" size={19} /><span class={left ? 'text-foreground' : 'sr-only'} aria-live="polite">{label}</span></button
    >
    {#if shown}
      <!-- Not modal: the screen behind it is what the question is about. Above dockview's floating windows (999). -->
      <div
        bind:this={card}
        role="dialog"
        aria-label="AI에게 묻기"
        tabindex="-1"
        onkeydown={escape}
        class="corner absolute inset-x-0 bottom-12 z-[1000] flex max-h-[calc(100%-2.75rem)] flex-col overflow-hidden rounded-t-2xl border border-border bg-surface outline-none {agent.conversation ? 'h-[72%]' : ''}"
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
