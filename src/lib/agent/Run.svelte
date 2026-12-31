<script lang="ts">
  import type { AgentRun } from '#lib/api/client.ts';
  import { usd } from '#lib/format.ts';
  import Icon from '#lib/ui/Icon.svelte';

  // One question and its answer. Every figure in it was put there by the server.
  let { run }: { run: AgentRun } = $props();
  const number = (id: string) => run.facts.findIndex((f) => f.id === id) + 1;
  // A figure that covers a span says so beside it, whatever the sentence around it claims.
  // It is left out only where the figure before covers the same span; the list below has it for each.
  const spans = $derived.by(() => {
    let last = '';
    return run.answer.map((s) => {
      const period = run.facts.find((f) => f.id === s.fact)?.period ?? '';
      return !period.includes('~') || period === last ? '' : (last = period);
    });
  });
  const bases = $derived([...new Set(run.facts.map((f) => f.basis).filter(Boolean))]);
  const removed = $derived(run.answer.some((s) => s.kind === 'removed'));
  const summary = 'flex min-h-7 w-fit max-w-full items-center gap-1.5 rounded-md hover:text-foreground';
</script>

<article class="pb-7" data-testid="agent-run">
  <h3 class="mb-4 ml-auto w-fit max-w-[85%] rounded-xl bg-muted px-3.5 py-2 leading-relaxed font-normal wrap-anywhere whitespace-pre-line text-foreground">{run.question}</h3>
  {#if run.state === 'running'}
    <div role="status" aria-atomic="false" class="text-muted-foreground">
      {#each run.steps.slice(1) as s, i (i)}<p class="flex min-h-7 items-center gap-2"><Icon name="check" size={13} />{s.label} 읽음</p>{/each}
      <p class="thinking w-fit leading-7">생각하는 중…</p>
    </div>
  {:else}
    <details class="group/sent mb-2 text-xs text-muted-foreground">
      <summary class={summary}>AI에 보낸 것 {run.steps.length} · {run.costKnown ? '' : '최대 '}{usd(run.costUsd)}달러<Icon name="fold" size={12} class="group-open/sent:rotate-180" /></summary>
      <div class="mb-3 ml-1 border-l border-border pl-3">
        {#each run.steps as s, i (i)}
          <details class="group/step">
            <summary class={summary}>{s.label}<Icon name="fold" size={12} class="group-open/step:rotate-180" /></summary>
            <pre class="mt-1 mb-2 max-h-60 overflow-auto rounded-lg bg-muted/60 p-2.5 font-sans whitespace-pre-wrap">{s.text}</pre>
          </details>
        {/each}
        {#if run.model}<p class="mt-1">답한 모델: {run.model}</p>{/if}
        {#if !run.costKnown}<p class="mt-1">답을 받지 못한 호출이 있어, 가장 비쌀 때의 값으로 셌습니다.</p>{/if}
      </div>
    </details>
    {#if run.state === 'done'}
      <!-- One line, so that no space comes between a figure and what follows it. -->
      <p class="text-sm leading-relaxed wrap-anywhere whitespace-pre-line text-foreground" data-testid="agent-answer">{#each run.answer as s, i (i)}{#if s.kind === 'fact'}<span class="font-medium tabular-nums">{s.text}</span><sup class="ml-px text-muted-foreground" aria-label="근거 {number(s.fact)}">{number(s.fact)}</sup>{#if spans[i]}<span class="text-xs text-muted-foreground tabular-nums">({spans[i]})</span>{/if}{:else if s.kind === 'withheld'}<span class="rounded border border-border px-1 text-xs text-warn">문장 보류: {s.text}</span>{:else if s.kind === 'example'}<span class="tabular-nums">{s.text}</span><span class="text-xs text-muted-foreground">(예시)</span>{:else if s.kind === 'removed'}<span class="rounded border border-border px-1 text-xs text-warn">근거 없는 숫자 뺌</span>{:else}{s.text}{/if}{/each}</p>
      {#if removed}<p class="mt-2 text-xs text-warn">PBai가 계산하지 않은 숫자가 있어 뺐습니다. 그 문장은 믿지 마세요.</p>{/if}
    {:else}
      <p class={run.state === 'cancelled' ? 'text-muted-foreground' : 'text-warn'}>{run.reason}</p>
    {/if}
    {#if run.facts.length}
      <details open class="group/facts mt-3 text-xs text-muted-foreground">
        <summary class={summary}>근거 {run.facts.length}<Icon name="fold" size={12} class="group-open/facts:rotate-180" /></summary>
        <ol class="mt-0.5 tabular-nums">
          {#each run.facts as f, i (f.id)}
            <li class="flex items-baseline gap-2.5 py-1">
              <span class="w-4 shrink-0 text-right">{i + 1}</span>
              <span class="min-w-0 flex-1"><span class="mr-1.5 text-foreground/85">{f.label}</span>{f.source}{(f.period || f.asOf) && ` ${f.period || f.asOf}`}</span>
              <span class="max-w-1/2 text-right font-medium text-foreground">{f.value}</span>
            </li>
          {/each}
        </ol>
        {#each bases as b (b)}<p class="mt-1 break-all">계산 기준: {b}</p>{/each}
      </details>
    {/if}
  {/if}
</article>

<style>
  .thinking {
    background: linear-gradient(90deg, var(--color-muted-foreground) 35%, var(--color-foreground) 50%, var(--color-muted-foreground) 65%) 100% 0 / 300% 100%;
    background-clip: text;
    color: transparent;
    animation: sweep 1.8s linear infinite;
  }
  @keyframes sweep {
    to {
      background-position: 0 0;
    }
  }
</style>
