<script lang="ts">
  import { onMount } from 'svelte';
  import { createApi, type Api, type Health, type PrinciplesView, type ProfileView } from '#lib/api/client.ts';
  import {
    clearConnection,
    defaultBaseUrl,
    loadConnection,
    normalizeBaseUrl,
    normalizeToken,
    refusal,
    sameOriginApi,
    saveConnection,
    type Connection
  } from '#lib/api/connection.ts';
  import Alerts from '#lib/alerts/Alerts.svelte';
  import ClientPage from '#lib/client/ClientPage.svelte';
  import PrinciplesForm from '#lib/principles/PrinciplesForm.svelte';
  import { theme } from '#lib/theme.svelte.ts';
  import Icon from '#lib/ui/Icon.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Workspace from '#lib/workspace/Workspace.svelte';

  const THEMES = [
    { id: 'system', label: '시스템 설정 따르기', icon: 'system' },
    { id: 'light', label: '라이트 모드', icon: 'light' },
    { id: 'dark', label: '다크 모드', icon: 'dark' }
  ] as const;

  let api = $state<Api | null>(null);
  let health = $state<Health | null>(null);
  let formError = $state('');
  let busy = $state(false);
  let restoring = $state(!!loadConnection()); // a saved connection is being tried: no form to flash by
  let tabHost = $state<HTMLDivElement>();
  let actionsWidth = $state(0);
  let layoutStatus = $state('');
  /** null: could not be read, so the workspace opens without them. */
  let principles = $state.raw<PrinciplesView | null>(null);
  let profile = $state.raw<ProfileView | null>(null);
  let editing = $state(false);
  let baseUrl = $state(defaultBaseUrl(location));
  let token = $state('');

  async function connect(c: Connection) {
    busy = true;
    formError = '';
    const client = createApi(c);
    try {
      const { data, response } = await client.GET('/api/v1/health');
      const refused = data ? refusal(data.source, import.meta.env.BRANCH) : '';
      if (data && !refused) {
        saveConnection(c);
        await readClient(client);
        health = data;
        api = client;
      } else {
        formError = refused || (response.status === 401 ? '토큰이 맞지 않습니다.' : `서버가 ${response.status}로 응답했습니다.`);
      }
    } catch (err) {
      // The browser hides why a request failed, so at least say what was tried and from where.
      formError = `${c.baseUrl}에 연결할 수 없습니다. 주소, 서버 실행 여부, 서버의 PBAI_ALLOWED_ORIGINS에 ${location.origin}이 있는지 확인하세요. (${(err as Error).message})`;
    } finally {
      busy = false;
    }
  }

  async function readClient(client: Api) {
    try {
      // The cap needs the account; the first ever read records one, later ones do not.
      await client.GET('/api/v1/portfolio');
      principles = (await client.GET('/api/v1/principles')).data ?? null;
      profile = (await client.GET('/api/v1/profile')).data ?? null;
    } catch {
      principles = profile = null;
    }
  }

  async function edit() {
    if (api) await readClient(api);
    editing = !!principles && !!profile;
    if (!editing) layoutStatus = '클라이언트 정보를 읽지 못함';
  }

  function submit(e: SubmitEvent) {
    e.preventDefault();
    try {
      connect({ baseUrl: normalizeBaseUrl(baseUrl), token: normalizeToken(token) });
    } catch (err) {
      formError = (err as Error).message;
    }
  }

  function disconnect() {
    clearConnection();
    api = null;
    health = null;
    principles = profile = null;
    editing = false;
    token = '';
  }

  // When the page's own address also serves the API, offer that, unless the user has typed another.
  async function offerSameOrigin() {
    const offered = baseUrl;
    const found = await sameOriginApi(location.origin);
    if (found && !api && baseUrl === offered) baseUrl = found;
  }

  onMount(async () => {
    const saved = loadConnection();
    if (saved) {
      baseUrl = saved.baseUrl;
      token = saved.token; // the address may have moved; do not ask for the token again
      await connect(saved);
      // An embedded browser may refuse this host's second port, while the page's own address serves the API too.
      const own = !api && baseUrl === defaultBaseUrl(location) ? await sameOriginApi(location.origin) : null;
      if (own) await connect({ baseUrl: own, token });
      restoring = false;
      if (api) return;
    }
    await offerSameOrigin();
  });
</script>

{#if api && health}
  <div class="flex h-full flex-col">
    <header class="flex h-13 shrink-0 items-center gap-2 px-4 max-sm:gap-1 max-sm:px-2 text-[13px] max-lg:h-auto max-lg:flex-wrap max-lg:py-2 sm:max-lg:gap-y-1">
      <!-- Mirror the controls' width so the tab strip tracks the viewport center. -->
      <div class="contents sm:flex sm:min-w-0 sm:items-center sm:gap-2 sm:whitespace-nowrap" style:width="{actionsWidth}px">
        <span class="mr-1 inline-flex items-center gap-2 text-[17px] font-bold tracking-tight">
          <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
            <path d="M3 18V9M10 13V4M17 17V8" stroke="var(--color-brand)" stroke-width="4.5" stroke-linecap="round" />
            <path d="M3 20V8M10 16V1M17 19V5" stroke="var(--color-brand)" stroke-linecap="round" />
          </svg><span class="max-[420px]:sr-only">PBai</span>
        </span>
        <span class="badge {health.source === 'live' ? 'text-danger' : 'text-warn'}" title="{health.source === 'live' ? '실제 계좌 자료' : '모의 자료'} · 서버 {health.version} · 스키마 {health.schemaVersion}"
          ><span class="size-1.5 rounded-full bg-current" aria-hidden="true"></span><span data-testid="source">{health.source.toUpperCase()}</span></span
        >
        <span class="inline-flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground sm:ml-2 {layoutStatus.includes('실패') || layoutStatus.includes('못함') ? 'text-warn' : 'max-xl:sr-only'}" title={layoutStatus} data-testid="layout-status" aria-live="polite">
          {#if layoutStatus === '저장됨' || layoutStatus === '레이아웃 복원됨'}<Icon name="check" size={13} />{/if}
          <span class="truncate">{layoutStatus}</span>
        </span>
      </div>
      <div bind:this={tabHost} class="workspace-tabs dockview-theme-abyss-spaced {editing ? 'invisible' : ''}" inert={editing}></div>
      <span class="ml-auto sm:hidden"></span>
      <div bind:offsetWidth={actionsWidth} class="contents sm:flex sm:ml-auto sm:shrink-0 sm:items-center sm:gap-2 sm:whitespace-nowrap">
        {#if principles?.version !== 0}<Alerts {api} />{/if}
        {#if !editing && principles?.version !== 0}<button class="btn btn-outline max-sm:px-2" aria-label="클라이언트 관리" title="클라이언트 관리" onclick={edit}><Icon name="user" size={14} /><span class="max-[1400px]:hidden">클라이언트 관리</span></button>{/if}
        <Segmented label="화면 밝기" options={THEMES} bind:value={theme.choice} />
        <button class="btn text-muted-foreground hover:text-foreground max-sm:px-2" title="연결 해제" aria-label="연결 해제" onclick={disconnect}><Icon name="exit" size={15} /><span class="max-[1400px]:hidden">연결 해제</span></button>
      </div>
    </header>
    <main class="relative min-h-0 flex-1">
      <!-- Covered, not removed: taking the dock away would drop its unsaved layout. -->
      {#if principles?.version !== 0}
        <div class="h-full" inert={editing}><Workspace {api} {tabHost} onstatus={(s: string) => (layoutStatus = s)} /></div>
      {/if}
      {#if principles?.version === 0}
        <PrinciplesForm {api} view={principles} onsaved={(v) => (principles = v)} />
      {:else if editing && principles && profile}
        <div class="absolute inset-0 z-10 bg-background">
          <ClientPage {api} bind:principles bind:profile onclose={() => (editing = false)} />
        </div>
      {/if}
    </main>
  </div>
{:else if restoring}
  <main class="flex h-full items-center justify-center text-[13px] text-muted-foreground"><p role="status">서버에 연결하는 중…</p></main>
{:else}
  <main class="flex h-full items-center justify-center p-6">
    <form class="card flex w-full max-w-sm flex-col gap-4 rounded-2xl p-6" onsubmit={submit}>
      <h1 class="text-lg font-semibold tracking-tight">PBai 서버 연결</h1>
      <label class="flex flex-col gap-1 text-sm">
        <span class="text-foreground/85">서버 주소</span>
        <input
          name="baseUrl"
          bind:value={baseUrl}
          required
          class="field min-h-9 px-3"
        />
      </label>
      <label class="flex flex-col gap-1 text-sm">
        <span class="text-foreground/85">API 토큰 (서버의 PBAI_API_TOKEN)</span>
        <input
          name="token"
          type="password"
          autocomplete="off"
          bind:value={token}
          required
          class="field min-h-9 px-3"
        />
      </label>
      {#if formError}<p role="alert" class="text-sm text-danger">{formError}</p>{/if}
      <button
        type="submit"
        disabled={busy}
        class="btn btn-primary min-h-9 text-sm"
        >{busy ? '연결 중…' : '연결'}</button
      >
    </form>
  </main>
{/if}
