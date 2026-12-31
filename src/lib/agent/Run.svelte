<script lang="ts">
  import type { AgentRun } from '#lib/api/client.ts';
  import { usd } from '#lib/format.ts';

  // One question and its answer. Every figure in it was put there by the server.
  let { run, oncancel }: { run: AgentRun; oncancel: () => void } = $props();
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
</script>

<article class="mb-5" data-testid="agent-run">
  <h3 class="mb-2 rounded-lg bg-muted px-3 py-2 whitespace-pre-line text-foreground">{run.question}</h3>
  {#if run.state === 'running'}
    <p class="flex flex-wrap items-center gap-3 text-muted-foreground">
      <span role="status">답하는 중… {run.steps.length > 1 ? `${run.steps.at(-1)!.label} 읽음` : ''}</span>
      <button class="btn btn-outline" onclick={oncancel}>멈추기</button>
    </p>
  {:else if run.state === 'done'}
    <!-- One line, so that no space comes between a figure and what follows it. -->
    <p class="leading-relaxed whitespace-pre-line text-foreground" data-testid="agent-answer">{#each run.answer as s, i (i)}{#if s.kind === 'fact'}<span class="font-medium tabular-nums">{s.text}</span><sup class="ml-px text-muted-foreground" aria-label="근거 {number(s.fact)}">{number(s.fact)}</sup>{#if spans[i]}<span class="text-xs text-muted-foreground tabular-nums">({spans[i]})</span>{/if}{:else if s.kind === 'withheld'}<span class="rounded border border-border px-1 text-xs text-warn">문장 보류: {s.text}</span>{:else if s.kind === 'example'}<span class="tabular-nums">{s.text}</span><span class="text-xs text-muted-foreground">(예시)</span>{:else if s.kind === 'removed'}<span class="rounded border border-border px-1 text-xs text-warn">근거 없는 숫자 뺌</span>{:else}{s.text}{/if}{/each}</p>
    {#if removed}<p class="mt-2 text-xs text-warn">PBai가 계산하지 않은 숫자가 있어 뺐습니다. 그 문장은 믿지 마세요.</p>{/if}
  {:else}
    <p class={run.state === 'cancelled' ? 'text-muted-foreground' : 'text-warn'}>{run.reason}</p>
  {/if}
  {#if run.state !== 'running'}
    <div class="mt-2 text-xs text-muted-foreground">
      {#if run.facts.length}
        <details open>
          <summary class="min-h-6 cursor-pointer">근거 {run.facts.length}</summary>
          <ol class="mt-1 mb-2 list-decimal pl-6 tabular-nums">
            {#each run.facts as f (f.id)}<li class="py-0.5">{f.label} <span class="text-foreground">{f.value}</span> · {f.source}{(f.period || f.asOf) && ` ${f.period || f.asOf}`}</li>{/each}
          </ol>
          {#each bases as b (b)}<p class="mb-1 break-all">계산 기준: {b}</p>{/each}
        </details>
      {/if}
      <details>
        <summary class="min-h-6 cursor-pointer">AI에 보낸 것 {run.steps.length} · {run.costKnown ? '' : '최대 '}{usd(run.costUsd)}달러</summary>
        {#if run.model}<p class="mt-1">답한 모델: {run.model}</p>{/if}
        {#if !run.costKnown}<p class="mt-1">답을 받지 못한 호출이 있어, 가장 비쌀 때의 값으로 셌습니다.</p>{/if}
        {#each run.steps as s, i (i)}
          <p class="mt-2 text-foreground">{s.label}</p>
          <pre class="mt-1 max-h-60 overflow-auto rounded-lg border border-border p-2 font-sans whitespace-pre-wrap">{s.text}</pre>
        {/each}
      </details>
    </div>
  {/if}
</article>
