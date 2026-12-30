<script lang="ts">
  import type { STYLES } from './studies.ts';

  let { type }: { type: keyof typeof STYLES } = $props();
  const bodies = [17, 11, 14, 7, 4];
  const smoothed = [19, 15, 12, 9, 5];
</script>

<svg width="48" height="30" viewBox="0 0 48 30" aria-hidden="true" fill="none" stroke-linejoin="round" class="shrink-0 text-accent">
  {#if type === 'area' || type === 'line' || type === 'step'}
    {#if type === 'area'}<path d="M2 23 12 12 22 17 32 8 38 11 46 4V28H2Z" fill="currentColor" fill-opacity=".18" />{/if}
    <path d={type === 'step' ? 'M2 23H12V12H22V17H32V8H38V11H46V4' : 'M2 23 12 12 22 17 32 8 38 11 46 4'} stroke="currentColor" stroke-width="2" />
  {:else}
    {#each type === 'heikin' ? smoothed : bodies as y, i (i)}
      {const up = $derived(type === 'heikin' || i !== 2)}
      <g transform="translate({6 + i * 9} {y})" stroke={up ? 'var(--color-up)' : 'var(--color-down)'} stroke-width="1.4">
        {#if type === 'bar'}
          <path d={up ? 'M0 -3V11M-3 8H0M0 0H3' : 'M0 -3V11M-3 0H0M0 8H3'} />
        {:else}
          <path d="M0 -3V0M0 7V10" />
          <rect x="-2.3" width="4.6" height="7" rx=".5" fill={type === 'candle' && up ? 'none' : up ? 'var(--color-up)' : 'var(--color-down)'} />
        {/if}
      </g>
    {/each}
  {/if}
</svg>
