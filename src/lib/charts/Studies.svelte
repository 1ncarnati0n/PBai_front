<script lang="ts">
  import type { Indicator } from '#lib/api/client.ts';
  import type { Snippet } from 'svelte';
  import { theme } from '#lib/theme.svelte.ts';
  import { moveChoice } from '#lib/ui/choices.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import { COLORS, DASHES } from './colors.ts';
  import type { ChartStore } from './store.svelte.ts';
  import { add, bandTone, BOLLINGER, DEFAULTS, defOf, isMovingAverage, keyOf, label, LINE_NAMES, LINE_WIDTHS, lineLook, paramError, paramsOf, type Study } from './studies.ts';

  // The one place to add, tune, hide and remove indicators. Changes show on the chart at once.
  let { store, sample }: { store: ChartStore; sample: Snippet<[Indicator, Study, number]> } = $props();

  const GROUPS: [Indicator['group'], string][] = [
    ['trend', '추세'],
    ['band', '밴드 · 채널'],
    ['momentum', '모멘텀 · 강도'],
    ['volatility', '변동성'],
    ['volume', '거래량']
  ];

  let dialog: HTMLDialogElement;
  let find = $state('');
  let name = $state('');
  let problem = $state<{ key: string; field: number; text: string } | null>(null);
  const studies = $derived(store.settings.studies);
  const full = $derived(studies.length >= store.max);
  const fold = (s: string) => s.toLowerCase().replace(/\s/g, '');
  const shown = $derived(store.catalog.filter((d) => [d.name, d.short, d.id].some((s) => fold(s).includes(fold(find)))));

  /** Opens the window, at one indicator's numbers when a key is given. */
  export function open(key?: string) {
    find = '';
    problem = null;
    store.loadCatalog();
    store.loadPresets();
    name = '';
    dialog.showModal();
    if (!key) dialog.querySelector<HTMLElement>('[data-scroll]')!.scrollTop = 0;
    if (key) dialog.querySelector<HTMLElement>(`[data-key="${key}"] input, [data-key="${key}"] button`)?.focus();
  }

  const save = (next: Study[]) => store.set({ studies: next });

  function keep(e: SubmitEvent) {
    e.preventDefault();
    const title = name.trim();
    if (!title || !store.presets) return;
    // Saving under a name in use replaces that set.
    const next = { name: title, studies };
    const at = store.presets.findIndex((p) => p.name === title);
    store.savePresets(at < 0 ? [...store.presets, next] : store.presets.with(at, next));
    name = '';
  }

  function tune(study: Study, i: number, input: HTMLInputElement) {
    const def = defOf(store.catalog, study.key)!;
    const v = input.valueAsNumber;
    const params = paramsOf(study.key).map((p, j) => (j === i ? v : p));
    const key = keyOf(def.id, params);
    if (key === study.key) return (problem = null);
    let text = paramError(def.params[i]!, v);
    if (!text && studies.some((s) => s.key === key)) text = '같은 지표가 이미 있습니다';
    if (!text && def.id === 'macd' && params[0]! >= params[1]!) text = '단기가 장기보다 짧아야 합니다';
    if (text) return (problem = { key: study.key, field: i, text });
    problem = null;
    save(studies.map((s) => (s === study ? { ...s, key } : s)));
  }
</script>

<dialog
  bind:this={dialog}
  aria-label="지표"
  class="m-auto max-h-[min(720px,90vh)] w-[min(640px,94vw)] flex-col overflow-hidden rounded-[14px] border border-border bg-popover text-[13px] text-foreground/85 backdrop:bg-black/50 open:flex"
  onclick={(e) => e.target === dialog && dialog.close()}
>
  <header class="flex items-center gap-2 border-b border-border bg-card px-5 py-3">
    <Icon name="study" class="text-accent" size={18} />
    <h3 class="flex-1 text-[15px] font-semibold text-foreground">지표</h3>
    <button class="btn btn-outline text-xs" onclick={() => save(DEFAULTS.studies)}>기본으로</button>
    <button class="btn px-2" aria-label="닫기" onclick={() => dialog.close()}><Icon name="close" size={14} /></button>
  </header>
  <div data-scroll class="min-h-0 overflow-auto px-5 py-4 max-[380px]:px-2">
    <h4 class="mb-2 font-semibold text-foreground">차트에 있는 지표 <span class="badge ml-1 text-accent">{studies.length}/{store.max}</span></h4>
    {#if store.catalogError}
      <p role="alert" class="text-danger">지표 목록을 받지 못했습니다: {store.catalogError}</p>
      <button class="btn btn-outline mt-1" onclick={() => store.loadCatalog()}>다시 시도</button>
    {/if}
    <!-- Keyed by place: a changed number changes the key, and the field must keep its focus. -->
    <ul class="card mb-5 overflow-hidden" aria-label="차트에 있는 지표">
      {#each studies as s, at (at)}
        {const def = $derived(defOf(store.catalog, s.key))}
        {const title = $derived(def?.name ?? s.key)}
        <li class="flex scroll-mt-4 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-3 py-2 max-[380px]:gap-x-1 max-[380px]:px-2 last:border-b-0 hover:bg-muted/30 focus-within:bg-accent/5" data-key={s.key}>
          <span class="flex min-w-28 flex-1 items-center gap-2 font-medium max-[380px]:min-w-24 {s.hidden ? 'text-muted-foreground line-through' : 'text-foreground'}">
            {#if def?.lines.length}{@render sample(def, s, 0)}{/if}{title}
          </span>
          {#each def?.params ?? [] as p, i (p.label)}
            <label class="flex items-center gap-1.5 text-xs text-muted-foreground"
              >{p.label}
              <input
                type="number"
                class="field w-16 scroll-mt-8 tabular-nums {def && isMovingAverage(def.id) ? 'max-[380px]:w-14 max-[380px]:px-1' : ''}"
                aria-invalid={problem?.key === s.key && problem.field === i}
                aria-describedby={problem?.key === s.key && problem.field === i ? 'study-error' : undefined}
                min={p.min}
                max={p.max}
                step={p.step}
                value={paramsOf(s.key)[i]}
                aria-label="{title} {p.label}"
                onchange={(e) => tune(s, i, e.currentTarget)}
              /></label
            >
          {/each}
          <span class="flex">
            <button class="btn px-1.5" aria-label="{title} {s.hidden ? '보이기' : '숨기기'}" title={s.hidden ? '보이기' : '숨기기'} onclick={() => save(studies.with(at, { ...s, hidden: !s.hidden }))}
              ><Icon name={s.hidden ? 'hidden' : 'eye'} size={15} /></button
            >
            <button class="btn px-1.5 text-muted-foreground hover:text-danger" aria-label="{def ? label(def, s.key) : title} 빼기" title="빼기" onclick={() => save(studies.filter((x) => x !== s))}><Icon name="close" size={14} /></button>
          </span>
          {#if def && isMovingAverage(def.id)}
            {const look = $derived(lineLook(def, s, 0))}
            <div class="flex w-full flex-wrap items-center justify-between gap-1 text-xs max-sm:justify-center">
              <div class="flex items-center gap-0.5 max-sm:w-full max-sm:justify-center" role="group" aria-label="{label(def, s.key)} 색상">
                {#each LINE_NAMES as name, lineColor (name)}
                  {const active = $derived(lineColor === look.color)}
                  <button
                    class="flex size-7 items-center justify-center rounded-full hover:bg-muted max-sm:size-8"
                    title={name}
                    aria-label={name}
                    aria-pressed={active}
                    tabindex={active ? 0 : -1}
                    onkeydown={(e) => moveChoice(e, 'horizontal')}
                    onclick={() => save(studies.with(at, { ...s, lineColor }))}
                  >
                    <span
                      class="flex size-4 items-center justify-center rounded-full bg-current {active ? 'outline outline-offset-2' : ''}"
                      style:color={COLORS[theme.now].lines[lineColor]}
                    >
                      {#if active}<Icon name="check" size={12} class="text-white" />{/if}
                    </span>
                  </button>
                {/each}
              </div>
              <div class="flex rounded-lg bg-muted/70 p-0.5" role="group" aria-label="{label(def, s.key)} 굵기">
                {#each LINE_WIDTHS as lineWidth (lineWidth)}
                  <button
                    class="h-7 w-10 rounded-md tabular-nums text-muted-foreground hover:text-foreground aria-pressed:bg-popover aria-pressed:text-foreground aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-border max-sm:w-8"
                    aria-pressed={look.width === lineWidth}
                    tabindex={look.width === lineWidth ? 0 : -1}
                    onkeydown={(e) => moveChoice(e, 'horizontal')}
                    onclick={() => save(studies.with(at, { ...s, lineWidth }))}
                  >{lineWidth}px</button>
                {/each}
              </div>
              <div class="flex rounded-lg bg-muted/70 p-0.5" role="group" aria-label="{label(def, s.key)} 선 모양">
                {#each DASHES as option (option.id)}
                  <button
                    class="flex h-7 w-12 items-center justify-center rounded-md text-muted-foreground hover:text-foreground aria-pressed:bg-popover aria-pressed:text-foreground aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-border max-sm:w-9"
                    title={option.label}
                    aria-label={option.label}
                    aria-pressed={look.dash === option.id}
                    tabindex={look.dash === option.id ? 0 : -1}
                    onkeydown={(e) => moveChoice(e, 'horizontal')}
                    onclick={() => save(studies.with(at, { ...s, lineDash: option.id }))}
                  >
                    <svg width="26" height="8" aria-hidden="true">
                      <line x1="0" y1="4" x2="26" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray={option.dash} />
                    </svg>
                  </button>
                {/each}
              </div>
            </div>
          {/if}
          {#if def?.id === 'bb'}
            <div class="flex w-full flex-wrap items-center gap-1 text-xs" role="group" aria-label="{label(def, s.key)} 색상">
              <span class="mr-2 text-muted-foreground max-sm:sr-only">밴드 색상</span>
              {#each BOLLINGER as tone, color (tone.label)}
                {const active = $derived(bandTone(s) === tone)}
                <button
                  class="btn gap-1.5 px-2 max-sm:gap-1 max-sm:px-1 text-muted-foreground aria-pressed:bg-selected aria-pressed:text-foreground"
                  aria-pressed={active}
                  tabindex={active ? 0 : -1}
                  onkeydown={(e) => moveChoice(e, 'horizontal')}
                  onclick={() => save(studies.with(at, { ...s, color }))}
                >
                  <span class="size-3 rounded-full" style:background={tone[theme.now]}></span>{tone.label}
                  <Icon name="check" size={12} class={active ? '' : 'invisible max-sm:hidden'} />
                </button>
              {/each}
            </div>
          {/if}
          {#if problem?.key === s.key}<p id="study-error" role="alert" class="w-full text-right text-xs text-danger">{problem.text}</p>{/if}
        </li>
      {:else}
        <li class="px-3 py-3 text-muted-foreground">아직 없습니다. 아래에서 더하세요.</li>
      {/each}
    </ul>

    <h4 class="mb-2 font-semibold text-foreground">저장한 조합</h4>
    {#if store.presetError}<p role="alert" class="mb-1 text-danger">조합을 처리하지 못했습니다: {store.presetError}</p>{/if}
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <ul class="contents" aria-label="저장한 조합">
        {#each store.presets ?? [] as p (p.name)}
          <li class="flex items-center rounded-lg border border-border">
            <button class="btn" title="이 조합으로 바꾸기" onclick={() => save(p.studies)}>{p.name} <span class="font-normal text-muted-foreground">{p.studies.length}</span></button>
            <button class="btn px-1.5" aria-label="{p.name} 조합 지우기" title="지우기" onclick={() => store.savePresets((store.presets ?? []).filter((x) => x !== p))}><Icon name="close" size={12} /></button>
          </li>
        {/each}
      </ul>
      <form class="flex items-center gap-1.5" onsubmit={keep}>
        <input class="field w-40" bind:value={name} maxlength="30" aria-label="조합 이름" placeholder="지금 지표에 이름 붙이기" autocomplete="off" />
        <button class="btn btn-primary" disabled={!name.trim() || !store.presets}>{store.presets?.some((p) => p.name === name.trim()) ? '바꿔 저장' : '저장'}</button>
      </form>
    </div>

    <label class="field mb-2 flex min-h-9 items-center gap-2 rounded-[10px] px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
      <Icon name="search" size={14} class="text-muted-foreground" />
      <input bind:value={find} aria-label="지표 찾기" placeholder="더할 지표 찾기" autocomplete="off" class="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none!" />
    </label>
    {#if full}<p class="mb-2 text-warn">지표는 한 번에 {store.max}개까지입니다.</p>{/if}
    {#each GROUPS as [group, title] (group)}
      {const rows = $derived(shown.filter((d) => d.group === group))}
      {#if rows.length}
        <h4 class="mt-4 mb-1 border-t border-border pt-3 text-xs font-semibold text-accent">{title}</h4>
        <ul aria-label={title}>
          {#each rows as d (d.id)}
            {const next = $derived(add(studies, d, store.catalog))}
            <li class="flex items-start gap-3 rounded-[10px] px-2 py-1.5 hover:bg-muted/40">
              <span class="min-w-0 flex-1">
                <span class="font-medium text-foreground">{d.name}</span>
                <span class="block text-xs text-muted-foreground">{d.summary}</span>
              </span>
              <button class="btn btn-outline" aria-label="{d.name} 추가" disabled={!next || full} onclick={() => next && save([...studies, next])}><Icon name={next ? 'plus' : 'check'} size={13} />{next ? '추가' : '추가됨'}</button>
            </li>
          {/each}
        </ul>
      {/if}
    {/each}
    {#if store.catalog.length && !shown.length}<p class="py-3 text-muted-foreground">찾은 지표가 없습니다.</p>{/if}
  </div>
</dialog>
