<script lang="ts" module>
  // Drawn for PBai on a 16px grid.
  const PATHS = {
    watchlist: 'M8 2.2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.4l-3.6 1.9.7-4L2.2 6.5l4-.6z',
    chart: 'M4.5 2v2.5M4.5 10.5V14M3 4.5h3v6H3zM11.5 2v4M11.5 12v2M10 6h3v6h-3z',
    holdings: 'M8 2a6 6 0 1 0 6 6H8zM10.5 1.9a6 6 0 0 1 3.6 3.6h-3.6z',
    classification: 'M2.5 2.5h5l6 6-5 5-6-6zM5.3 5.3v0',
    refresh: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9L13.5 5.7M13.5 2.5v3.2h-3.2',
    search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.7 10.7L14 14',
    close: 'M4 4l8 8M12 4l-8 8',
    alert: 'M8 2.2l6.2 11H1.8zM8 6.5v3M8 11.4v0'
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 16, class: extra = '' }: { name: IconName; size?: number; class?: string } = $props();
</script>

<svg class="shrink-0 {extra}" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
  ><path d={PATHS[name]} /></svg
>
