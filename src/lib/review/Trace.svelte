<script lang="ts">
  let { values, label }: { values: string[]; label: string } = $props();
  // Only map server values to SVG coordinates.
  const path = $derived.by(() => {
    const series = values.map(Number);
    if (series.length < 2) return '';
    const min = Math.min(...series);
    const max = Math.max(...series);
    return series.map((v, i) => {
      const x = i * 400 / (series.length - 1);
      const y = min === max ? 36 : 6 + (max - v) * 60 / (max - min);
      return `${i ? 'L' : 'M'}${x} ${y}`;
    }).join(' ');
  });
</script>

{#if values.length > 1}
  <svg viewBox="0 0 400 72" class="my-2 h-20 w-full" preserveAspectRatio="none" role="img" aria-label={label}>
    <path d="M0 6H400M0 36H400M0 66H400" stroke="var(--color-border)" stroke-dasharray="3 4" />
    <path d="{path} L400 72 H0 Z" fill="currentColor" opacity="0.05" />
    <path d={path} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
  </svg>
{/if}
