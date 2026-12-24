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
    system: 'M2 3h12v8H2zM6 14h4M8 11v3',
    light: 'M8 5.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6zM8 1.5v1.2M8 13.3v1.2M1.5 8h1.2M13.3 8h1.2M3.4 3.4l.8.8M11.8 11.8l.8.8M12.6 3.4l-.8.8M4.2 11.8l-.8.8',
    dark: 'M13.5 9.5A5.8 5.8 0 0 1 6.5 2.5a5.8 5.8 0 1 0 7 7z'
  } as const;
  export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
  let { name, size = 16, class: extra = '' }: { name: IconName; size?: number; class?: string } = $props();
</script>

<svg class="shrink-0 {extra}" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
  ><path d={PATHS[name]} /></svg
>
