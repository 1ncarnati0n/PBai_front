<script lang="ts">
  import type { PortfolioStore } from './store.svelte.ts';

  // The same words in every panel when the account cannot be read, and whether what they show is still the reading before.
  let { store }: { store: PortfolioStore } = $props();
</script>

{#if store.error}
  <p role="alert" class="mb-2 text-danger">계좌를 읽지 못했습니다{store.data ? '. 아래는 이전 값입니다' : ''}: {store.error}</p>
  {#if !store.data}<button class="btn btn-outline" onclick={() => store.open()}>다시 시도</button>{/if}
{/if}
