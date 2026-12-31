<script lang="ts">
  import { onMount } from 'svelte';
  import type { Api, PrinciplesView, ProfileView } from '#lib/api/client.ts';
  import { when } from '#lib/format.ts';
  import AccountError from '#lib/portfolio/AccountError.svelte';
  import { PortfolioStore } from '#lib/portfolio/store.svelte.ts';
  import PrinciplesForm from '#lib/principles/PrinciplesForm.svelte';
  import Icon from '#lib/ui/Icon.svelte';
  import Segmented from '#lib/ui/Segmented.svelte';
  import Ledger from './Ledger.svelte';
  import ProfileForm from './ProfileForm.svelte';

  // Everything about the person rather than the market.
  const TABS = [{ id: 'profile', label: '유저 정보' }, { id: 'principles', label: '투자 원칙' }, { id: 'ledger', label: '계좌와 거래' }] as const;
  let { api, principles = $bindable(), profile = $bindable(), tab = 'profile', onclose }: { api: Api; principles: PrinciplesView; profile: ProfileView; /** The one it opens with. */ tab?: (typeof TABS)[number]['id']; onclose: () => void } = $props();

  let dirty = $state({ profile: false, principles: false });
  let note = $state('');
  // svelte-ignore state_referenced_locally
  const store = new PortfolioStore(api);
  let title: HTMLHeadingElement;
  onMount(() => {
    title.focus(); // the button that opened this is gone
    void store.open();
  });
</script>

<svelte:window onbeforeunload={(e) => { if (dirty.profile || dirty.principles) e.preventDefault(); }} />

<div class="flex h-full flex-col text-[13px]" data-testid="client-page">
  <header class="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
    <h1 bind:this={title} tabindex="-1" class="text-[15px] font-semibold tracking-tight outline-none">클라이언트 관리{profile.profile.name && ` · ${profile.profile.name}`}</h1>
    <Segmented label="클라이언트 정보" options={TABS} bind:value={tab} />
    <span class="text-xs text-muted-foreground" aria-live="polite" data-testid="client-note">{dirty.profile || dirty.principles ? '저장하지 않은 값이 있습니다' : note}</span>
    <button class="btn btn-outline ml-auto" onclick={onclose}>{dirty.profile || dirty.principles ? '고친 것 버리고 닫기' : '닫기'}</button>
  </header>
  <!-- The forms stay while another tab is open, so nothing typed is lost. -->
  <div class="min-h-0 flex-1 overflow-y-auto" hidden={tab !== 'profile'}>
    {#key profile.version}
      <ProfileForm {api} view={profile} ondirty={(d) => (dirty.profile = d)} onsaved={(v) => { profile = v; note = '유저 정보를 저장했습니다'; }} />
    {/key}
  </div>
  <div class="min-h-0 flex-1" hidden={tab !== 'principles'}>
    {#key principles.version}
      <PrinciplesForm {api} view={principles} ondirty={(d) => (dirty.principles = d)} onsaved={(v) => { principles = v; note = '투자 원칙을 저장했습니다'; }} />
    {/key}
  </div>
  {#if tab === 'ledger'}
    <div class="@container min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto max-w-5xl px-4 pt-6 pb-10">
        {#if store.data}
          <div class="mb-3 flex flex-wrap items-center gap-3">
            <p class="text-muted-foreground">토스증권 {store.data.accountMasked} · {when(store.data.asOf)} 기준</p>
            <button class="btn btn-outline ml-auto" onclick={() => store.capture()} disabled={store.busy}><Icon name="refresh" size={14} />{store.busy ? '받는 중…' : '계좌 새로 받기'}</button>
          </div>
        {/if}
        <AccountError {store} />
        {#if store.data}<Ledger {store} data={store.data} />{:else if !store.error}<p class="text-muted-foreground">불러오는 중…</p>{/if}
      </div>
    </div>
  {/if}
</div>
