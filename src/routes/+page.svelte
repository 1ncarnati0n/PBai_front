<script lang="ts">
  import { onMount } from 'svelte';
  import { createApi, type Api, type Health, type PrinciplesView, type ProfileView } from '#lib/api/client.ts';
  import {
    clearConnection,
    defaultBaseUrl,
    loadConnection,
    normalizeBaseUrl,
    normalizeToken,
    sameOriginApi,
    saveConnection,
    type Connection
  } from '#lib/api/connection.ts';
  import Alerts from '#lib/alerts/Alerts.svelte';
  import ClientPage from '#lib/client/ClientPage.svelte';
  import PrinciplesForm from '#lib/principles/PrinciplesForm.svelte';
  import { theme } from '#lib/theme.svelte.ts';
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
      if (data) {
        saveConnection(c);
        await readClient(client);
        health = data;
        api = client;
      } else {
        formError = response.status === 401 ? '토큰이 맞지 않습니다.' : `서버가 ${response.status}로 응답했습니다.`;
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
      await connect(saved);
      restoring = false;
      if (api) return;
      token = saved.token; // the address may have moved; do not ask for the token again
    }
    await offerSameOrigin();
  });
</script>

{#if api && health}
  <div class="flex h-full flex-col">
    <header class="flex h-12 shrink-0 items-center gap-3 px-4 text-[13px] max-sm:h-auto max-sm:flex-wrap max-sm:gap-y-2 max-sm:py-2">
      <span class="text-[15px] font-semibold tracking-tight">PBai</span>
      <span class="badge {health.source === 'live' ? 'text-danger' : 'text-warn'}" title="{health.source === 'live' ? '실제 계좌 자료' : '모의 자료'} · 서버 {health.version} · 스키마 {health.schemaVersion}"
        ><span class="size-1.5 rounded-full bg-current" aria-hidden="true"></span><span data-testid="source">{health.source.toUpperCase()}</span></span
      >
      <span class="ml-auto text-xs text-muted-foreground" data-testid="layout-status" aria-live="polite">{layoutStatus}</span>
      {#if principles?.version !== 0}<Alerts {api} />{/if}
      <span class="w-full sm:hidden" aria-hidden="true"></span><!-- a phone gets the buttons on a second line -->
      {#if !editing && principles?.version !== 0}<button class="btn btn-outline" onclick={edit}>클라이언트 관리</button>{/if}
      <Segmented label="화면 밝기" options={THEMES} bind:value={theme.choice} />
      <button class="btn btn-outline" onclick={disconnect}>연결 해제</button>
    </header>
    <main class="relative min-h-0 flex-1">
      <!-- Covered, not removed: taking the dock away would drop its unsaved layout. -->
      {#if principles?.version !== 0}
        <div class="h-full" inert={editing}><Workspace {api} onstatus={(s: string) => (layoutStatus = s)} /></div>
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
