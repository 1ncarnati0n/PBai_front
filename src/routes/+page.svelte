<script lang="ts">
  import { onMount } from 'svelte';
  import { createApi, type Api, type Health } from '#lib/api/client.ts';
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
  import Workspace from '#lib/workspace/Workspace.svelte';

  let api = $state<Api | null>(null);
  let health = $state<Health | null>(null);
  let formError = $state('');
  let busy = $state(false);
  let layoutStatus = $state('');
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
      if (api) return;
      token = saved.token; // the address may have moved; do not ask for the token again
    }
    await offerSameOrigin();
  });
</script>

{#if api && health}
  <div class="flex h-full flex-col">
    <header class="flex h-9 shrink-0 items-center gap-3 border-b border-zinc-800 px-3 text-xs">
      <span class="font-semibold text-zinc-100">PBai</span>
      <span
        data-testid="source"
        class="rounded px-1.5 py-0.5 font-semibold {health.source === 'live'
          ? 'bg-red-500/20 text-red-300'
          : 'bg-amber-500/20 text-amber-200'}">{health.source.toUpperCase()}</span
      >
      <span class="text-zinc-400">서버 {health.version} · 스키마 {health.schemaVersion}</span>
      <span class="ml-auto text-zinc-400" data-testid="layout-status" aria-live="polite">{layoutStatus}</span>
      <button class="rounded px-2 py-1 text-zinc-300 hover:bg-zinc-800" onclick={disconnect}>연결 해제</button>
    </header>
    <main class="min-h-0 flex-1">
      <Workspace {api} onstatus={(s: string) => (layoutStatus = s)} />
    </main>
  </div>
{:else}
  <main class="flex h-full items-center justify-center p-6">
    <form class="flex w-full max-w-sm flex-col gap-4" onsubmit={submit}>
      <h1 class="text-lg font-semibold text-zinc-100">PBai 서버 연결</h1>
      <label class="flex flex-col gap-1 text-sm">
        <span class="text-zinc-300">서버 주소</span>
        <input
          name="baseUrl"
          bind:value={baseUrl}
          required
          class="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-zinc-400 focus:outline-none"
        />
      </label>
      <label class="flex flex-col gap-1 text-sm">
        <span class="text-zinc-300">API 토큰 (서버의 PBAI_API_TOKEN)</span>
        <input
          name="token"
          type="password"
          autocomplete="off"
          bind:value={token}
          required
          class="rounded border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-zinc-400 focus:outline-none"
        />
      </label>
      {#if formError}<p role="alert" class="text-sm text-red-300">{formError}</p>{/if}
      <button
        type="submit"
        disabled={busy}
        class="rounded bg-zinc-100 px-3 py-2 text-sm font-medium text-zinc-900 hover:bg-white disabled:opacity-50"
        >{busy ? '연결 중…' : '연결'}</button
      >
    </form>
  </main>
{/if}
