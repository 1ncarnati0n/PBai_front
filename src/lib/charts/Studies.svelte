<script lang="ts">
  import type { Indicator } from '#lib/api/client.ts';
  import { tick, type Snippet } from 'svelte';
  import { theme } from '#lib/theme.svelte.ts';
  import { moveChoice } from '#lib/ui/choices.ts';
  import { keepFocus } from '#lib/ui/focus.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import ChartMenu from './ChartMenu.svelte';
  import { COLORS, DASHES } from './colors.ts';
  import type { ChartStore } from './store.svelte.ts';
  import { add, bandTone, BOLLINGER, DEFAULTS, defOf, idOf, isMovingAverage, keyOf, label, LINE_NAMES, LINE_WIDTHS, lineLook, paramError, paramsOf, query, VOLUME, type Study } from './studies.ts';

  // The one place to add, tune, hide and remove indicators. Changes show on the chart at once.
  let { store, sample, disabled }: { store: ChartStore; sample: Snippet<[Indicator, Study, number]>; disabled: boolean } = $props();

  let menu: ChartMenu;
  let panel: HTMLDivElement;
  let search: HTMLInputElement;
  let list: HTMLDivElement;
  let find = $state('');
  let name = $state('');
  let selected = $state('');
  let styling = $state(-1);
  let detail = $state(false);
  let problem = $state<{ key: string; field: number; text: string } | null>(null);
  const studies = $derived(store.settings.studies);
  const count = $derived(query(store.settings).indicator.length);
  const full = $derived(count >= store.max);
  const fold = (s: string) => s.toLowerCase().replace(/\s/g, '');
  const intraday = $derived(!!store.settings.minutes); // the server computes none for minutes
  // In the order of the list, for the first is what opens.
  const shown = $derived(store.catalog.filter((d) => (!intraday || d === VOLUME) && [d.name, d.short, d.id].some((s) => fold(s).includes(fold(find)))).sort((a, b) => +(b.pane === 'price') - +(a.pane === 'price')));
  const current = $derived(shown.find((d) => d.id === selected) ?? shown[0]);
  const active = $derived(studies.filter((s) => idOf(s.key) === current?.id));
  let before = $state.raw<Study[] | null>(null); // what a whole new set took the place of, to put back
  function save(next: Study[]) {
    before = null;
    store.set({ studies: next });
  }
  function swap(next: Study[]) {
    const was = studies;
    save(next);
    before = was;
  }

  function reset() {
    find = name = '';
    before = null;
    problem = null;
    styling = -1;
    selected = idOf(studies[0]?.key ?? '');
    detail = false;
    store.loadCatalog();
    store.loadPresets();
  }

  async function select(id: string) {
    selected = id;
    problem = null;
    styling = -1;
    detail = true;
    await tick();
    panel.scrollTop = 0;
    if (!search.getClientRects().length) panel.querySelector('button')?.focus();
  }

  export async function open(key: string) {
    menu.open();
    find = '';
    await select(idOf(key));
    const row = panel.querySelector<HTMLElement>(`[data-key="${key}"]`);
    (row?.querySelector('input') ?? row?.querySelector('button'))?.focus();
  }

  function include(def: Indicator) {
    const next = add(studies, def, store.catalog);
    if (!next || full) return;
    save([...studies, next]);
    open(next.key);
  }

  function toggle(id: string, hide: boolean) {
    save(studies.map((s) => idOf(s.key) === id ? { ...s, hidden: hide } : s));
  }

  function studyLabel(study: Study) {
    const def = defOf(store.catalog, study.key);
    return def ? label(def, study.key) : study.key;
  }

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

<ChartMenu bind:this={menu} label="지표" icon="study" wide {disabled} onopen={reset}>
  {#snippet children(close)}
    <div class="flex min-h-0 w-full">
      <div class="w-48 shrink-0 flex-col border-border sm:flex sm:border-r max-sm:w-full {detail ? 'hidden' : 'flex'}">
        <label class="mx-2 flex h-11 shrink-0 items-center gap-2 border-b border-border px-2 text-muted-foreground focus-within:border-foreground">
          <Icon name="search" size={15} />
          <input bind:this={search} bind:value={find} aria-label="지표 찾기" placeholder="지표 검색" autocomplete="off"
            class="min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none!"
            oninput={() => { list.scrollTop = 0; selected = ''; styling = -1; problem = null; }}
            onkeydown={(e) => {
              if (e.key === 'Enter' && current) select(current.id);
              if (e.key === 'ArrowDown') list.querySelector('button')?.focus();
            }} />
        </label>
        <div bind:this={list} class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-width:thin]">
          {#if store.catalogError}
            <p role="alert" class="p-2 text-danger">{store.catalogError}</p>
            <button class="btn" onclick={() => store.loadCatalog()}>다시 시도</button>
          {:else if !shown.length}
            <p class="p-2 text-muted-foreground">{store.catalog.length ? '찾은 지표가 없습니다.' : '지표를 불러오는 중…'}</p>
          {/if}
          {#each ['상단 지표', '하단 지표'] as heading, index (heading)}
            {const defs = $derived(shown.filter((d) => (d.pane === 'price') === (index === 0)))}
            {#if defs.length}
              <h4 class="px-2 pt-3 pb-1.5 text-xs font-semibold text-muted-foreground">{heading}</h4>
              {#each defs as d (d.id)}
                {const entries = $derived(studies.filter((s) => idOf(s.key) === d.id))}
                {const visible = $derived(entries.some((s) => !s.hidden))}
                <div class="flex items-center rounded-lg hover:bg-muted/70 {selected !== 'presets' && current === d ? 'bg-muted' : ''}">
                  <button class="min-h-10 min-w-0 flex-1 rounded-lg py-2 pl-2 text-left aria-pressed:font-semibold"
                    aria-pressed={selected !== 'presets' && current === d} onclick={() => select(d.id)}>{d.name}</button>
                  <button class="flex size-9 shrink-0 items-center justify-center rounded-lg disabled:opacity-40"
                    aria-label="{d.name} {entries.length ? visible ? '전체 숨기기' : '전체 보이기' : '추가'}"
                    aria-pressed={visible} disabled={!entries.length && full}
                    onclick={() => {
                      if (entries.length) { select(d.id); toggle(d.id, visible); }
                      else include(d);
                    }}>
                    <span class="grid size-4 place-items-center rounded-full border {visible ? 'border-foreground bg-foreground text-popover' : 'border-muted-foreground text-muted-foreground'}">
                      <Icon name={!entries.length ? 'plus' : visible ? 'check' : 'hidden'} size={11} />
                    </span>
                  </button>
                </div>
              {/each}
            {/if}
          {/each}
          {#if intraday}<p class="px-2 pt-3 text-xs text-muted-foreground">분봉에는 거래량만 그립니다. 다른 지표는 일봉부터 볼 수 있습니다.</p>{/if}
        </div>
        {#if !intraday}
          <button class="mx-2 flex min-h-11 items-center gap-2 border-t border-border px-2 font-medium hover:bg-muted aria-pressed:bg-muted"
            aria-pressed={selected === 'presets'} onclick={() => select('presets')}>
            <Icon name="study" size={14} />저장한 조합
            <span class="ml-auto text-xs text-muted-foreground">{store.presets?.length ?? 0}</span>
          </button>
        {/if}
      </div>

      <div bind:this={panel} class="min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 [scrollbar-width:thin] max-sm:px-3 {detail ? '' : 'max-sm:hidden'}">
        <div class="sticky top-0 z-10 flex min-h-11 items-center gap-1 bg-popover pt-1">
          <button class="btn -ml-1.5 px-1.5 sm:hidden" aria-label="지표 목록으로" onclick={async () => { detail = false; await tick(); search.focus(); }}>
            <Icon name="fold" class="rotate-90" />
          </button>
          <h3 class="flex-1 text-sm font-semibold">{selected === 'presets' ? '저장한 조합' : current?.name ?? '지표'}</h3>
          {#if !intraday}<span class="text-xs text-muted-foreground tabular-nums" title="현재 지표 수 / 최대 지표 수">{count} / {store.max}</span>{/if}
          <button class="btn -mr-1 px-1.5 text-muted-foreground" aria-label="지표 닫기" onclick={close}><Icon name="close" size={14} /></button>
        </div>
        {#if selected === 'presets'}
          <form class="mb-3 flex items-center gap-2" onsubmit={keep}>
            <input class="field min-w-0 flex-1" bind:value={name} maxlength="30" aria-label="조합 이름" placeholder="현재 조합 이름" autocomplete="off" />
            <button class="btn btn-primary" disabled={!name.trim() || !store.presets}>{store.presets?.some((p) => p.name === name.trim()) ? '바꿔 저장' : '저장'}</button>
          </form>
          {#if store.presetError}<p role="alert" class="mb-2 text-danger">{store.presetError}</p>{/if}
          <ul aria-label="저장한 조합" class="divide-y divide-border">
            {#each store.presets ?? [] as preset (preset.name)}
              <li class="flex items-center gap-1">
                <button class="min-w-0 flex-1 rounded-lg px-2 py-2 text-left hover:bg-muted" title="이 조합으로 바꾸기" onclick={() => swap(preset.studies)}>
                  <span class="block truncate font-medium">{preset.name}</span>
                  <span class="block truncate text-xs text-muted-foreground">{preset.studies.filter((s) => s.key !== VOLUME.id || !s.hidden).map((s) => studyLabel(s)).join(' · ') || '지표 없음'}</span>
                </button>
                <button class="btn px-2 text-muted-foreground" aria-label="{preset.name} 조합 지우기" onclick={() => store.savePresets((store.presets ?? []).filter((x) => x !== preset))}><Icon name="close" size={14} /></button>
              </li>
            {/each}
          </ul>
          {#if !store.presets?.length && !store.presetError}<p class="py-3 text-muted-foreground">저장한 조합이 없습니다.</p>{/if}
          <button class="btn mt-2 text-xs text-muted-foreground" data-default onclick={() => swap(DEFAULTS.studies)}><Icon name="refresh" size={13} />기본으로</button>
          <p role="status" class="mt-2 text-xs text-muted-foreground empty:hidden">
            {#if before}지표를 바꿨습니다. <button class="link" data-undo onclick={() => keepFocus(panel, save(before!), '[data-default]')}>되돌리기</button>{/if}
          </p>
        {:else if current}
          {#key current.id}
            {@render settings(current)}
          {/key}
        {/if}
      </div>
    </div>
  {/snippet}
</ChartMenu>

{#snippet settings(def: Indicator)}
  {const ma = $derived(isMovingAverage(def.id))}
  {const next = $derived(add(studies, def, store.catalog))}
  <p class="mb-3 text-xs leading-5 text-muted-foreground">{def.summary}</p>
  <!-- A period change changes the key. Keep the input and its focus in place. -->
  {#each active as s, index (index)}
    {const at = $derived(studies.indexOf(s))}
    <div class="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1.5 max-sm:gap-x-1 {ma ? '' : 'border-b border-border pb-3'}" data-key={s.key}>
      {#if ma}
        {const look = $derived(lineLook(def, s, 0))}
        <span class="min-w-11 flex-1 text-muted-foreground">기간 {index + 1}</span>
        <button class="btn btn-outline min-h-9 gap-1.5 px-2 tabular-nums aria-expanded:bg-muted"
          aria-label="{label(def, s.key)} 선 설정" aria-expanded={styling === at}
          onclick={() => styling = styling === at ? -1 : at}>
          {@render sample(def, s, 0)}{look.width}px<Icon name="fold" size={12} class="text-muted-foreground {styling === at ? 'rotate-180' : ''}" />
        </button>
      {:else}
        <span class="mr-auto flex items-center gap-2 text-xs text-muted-foreground">{@render sample(def, s, 0)}{label(def, s.key)}</span>
      {/if}
      {#snippet fields()}
        {#each def.params as param, i (param.label)}
          <label class="flex items-center justify-between gap-2 text-muted-foreground">
            <span class={ma ? 'sr-only' : ''}>{param.label}</span>
            <input type="number" class="field h-9 border-border px-2 tabular-nums {ma ? 'w-20 max-sm:w-16' : 'w-1/2'}"
              aria-invalid={problem?.key === s.key && problem.field === i}
              aria-describedby={problem?.key === s.key && problem.field === i ? 'study-error' : undefined}
              min={param.min} max={param.max} step={param.step} value={paramsOf(s.key)[i]}
              aria-label="{def.name} {param.label}" onchange={(e) => tune(s, i, e.currentTarget)} />
          </label>
        {/each}
      {/snippet}
      {#if ma}{@render fields()}{/if}
      <div class="flex">
        <button class="btn px-1.5 text-muted-foreground" title={s.hidden ? '보이기' : '숨기기'} aria-label="{def.name} {s.hidden ? '보이기' : '숨기기'}" onclick={() => save(studies.with(at, { ...s, hidden: !s.hidden }))}>
          <Icon name={s.hidden ? 'hidden' : 'eye'} size={15} />
        </button>
        {#if def !== VOLUME}
          <button class="btn px-1.5 text-muted-foreground hover:text-danger" aria-label="{label(def, s.key)} 빼기" title="빼기"
            onclick={() => { styling = -1; problem = null; save(studies.filter((x) => x !== s)); }}><Icon name="close" size={14} /></button>
        {/if}
      </div>
      {#if !ma}<div class="grid w-full gap-2">{@render fields()}</div>{/if}
      {#if problem?.key === s.key}<p id="study-error" role="alert" class="w-full text-right text-xs text-danger">{problem.text}</p>{/if}
      {#if ma && styling === at}
        {const look = $derived(lineLook(def, s, 0))}
        <div class="flex w-full flex-wrap items-center justify-center gap-2 rounded-lg bg-muted/40 px-1 py-2 text-xs">
          <div class="flex items-center gap-0.5 w-full justify-center" role="group" aria-label="{label(def, s.key)} 색상">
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
      {#if def.id === 'bb'}
        <div class="flex w-full flex-wrap items-center gap-1 text-xs" role="group" aria-label="{label(def, s.key)} 색상">
          <span class="w-full text-muted-foreground">밴드 색상</span>
          {#each BOLLINGER as tone, color (tone.label)}
            {const active = $derived(bandTone(s) === tone)}
            <button
              class="btn gap-1.5 px-1.5 max-sm:gap-1 max-sm:px-1 text-muted-foreground aria-pressed:bg-selected aria-pressed:text-foreground"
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
    </div>
  {/each}
  {#if full}
    <p class="mt-3 text-xs text-muted-foreground">지표는 최대 {store.max}개까지 추가할 수 있습니다.</p>
  {:else if next}
    <button class="btn mt-1 gap-2 px-1" aria-label="{active.length && ma ? '기간 추가' : '차트에 ' + def.name + ' 추가'}" onclick={() => include(def)}>
      <span class="grid size-5 place-items-center rounded-full bg-selected"><Icon name="plus" size={13} /></span>
      {active.length && ma ? '기간 추가' : label(def, next.key) + ' 추가'}
    </button>
  {/if}
{/snippet}
