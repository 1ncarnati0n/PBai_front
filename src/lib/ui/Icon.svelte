<script lang="ts" module>
  // Drawn for PBai on a 16px grid.
  const PATHS = {
    today: 'M1.8 7.1 8 1.8l6.2 5.3v6.8H9.8V9.5H6.2v4.4H1.8z',
    journal: 'M3 2h10v12H3zM1.8 5h2.4M1.8 8h2.4M1.8 11h2.4M6.5 5.5h4M6.5 8.5h3',
    check: 'M2.8 8.2l3.4 3.5L13.4 4',
    plus: 'M3 8h10M8 3v10',
    user: 'M5 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2.5 14a5.5 4 0 0 1 11 0',
    exit: 'M7 2.5H2.5v11H7M6 8h8M11 5l3 3-3 3',
    watchlist: 'M8 14S1.5 10 1.5 5.8a3.5 3.5 0 0 1 6.5-1.9 3.5 3.5 0 0 1 6.5 1.9C14.5 10 8 14 8 14Z',
    chart: 'M4.5 2v2.5M4.5 10.5V14M3 4.5h3v6H3zM11.5 2v4M11.5 12v2M10 6h3v6h-3z',
    solid: 'M4.5 2v12M3 4.5h3v6H3zM4.5 5v5M11.5 2v12M10 6h3v6h-3zM11.5 6v6',
    heikin: 'M3 8v6M1.7 9.5h2.6v3H1.7zM8 5v6M6.7 6h2.6v3H6.7zM13 1.5v6M11.7 3h2.6v3h-2.6z',
    step: 'M1 13h4V8h5V3h5',
    bars: 'M4.5 3v11M1.8 10h2.7M4.5 6h2.7M11.5 2v10M8.8 5h2.7M11.5 9h2.7',
    line: 'M1.5 12l4.2-6 3.6 3.5L14.5 3',
    area: 'M1.5 12l4.2-6 3.6 3.5L14.5 3v10.5h-13zM5 10v3M8 11.5V13M11.5 9v4',
    screener: 'M1.5 2.5h13L9.4 8.4v4.2L6.6 14V8.4z',
    compare: 'M2 12.5l3.5-5 3 2L14 3M2 4.5l4 2 3.5 5 4.5.5',
    measure: 'M2 3v10M14 3v10M4.5 8h7M6.5 6l-2 2 2 2M9.5 6l2 2-2 2',
    horizontal: 'M1.5 8h4.7M9.8 8h4.7M8 6.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z',
    trend: 'M4.6 11.4l6.8-6.8M3.3 11a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4zM12.7 1.6a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z',
    holdings: 'M8 2a6 6 0 1 0 6 6H8zM10.5 1.9a6 6 0 0 1 3.6 3.6h-3.6z',
    classification: 'M2.5 2.5h5l6 6-5 5-6-6zM5.3 5.3v0',
    backtest: 'M2.2 8a5.8 5.8 0 1 0 1.7-4.1L2.2 5.6M2.2 2.4v3.2h3.2M8 4.8V8l2.3 1.6',
    strategies: 'M3.5 14V2.5M3.5 3h8.5l-2 2.7 2 2.8H3.5',
    agent: 'M2.5 3h11v8H8l-3 2.8V11H2.5zM5.3 6h5.4M5.3 8.3h3.4',
    history: 'M8 2.2a5.8 5.8 0 1 0 0 11.6A5.8 5.8 0 0 0 8 2.2zM8 4.8V8l2.3 1.6',
    stop: 'M5 5h6v6H5z',
    learning: 'M8 4.2C6.6 3 4.6 2.7 2 2.8v9.4c2.6-.1 4.6.2 6 1.4 1.4-1.2 3.4-1.5 6-1.4V2.8c-2.6-.1-4.6.2-6 1.4zM8 4.2v9.4',
    bell: 'M4 11V7a4 4 0 0 1 8 0v4l1.2 1.5H2.8zM6.7 14.2h2.6',
    sort: 'M2 3.5h7M2 7.5h5M2 11.5h3M12 3v10M9.5 10.5L12 13l2.5-2.5',
    refresh: 'M13.5 8a5.5 5.5 0 1 1-1.6-3.9L13.5 5.7M13.5 2.5v3.2h-3.2',
    search: 'M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.7 10.7L14 14',
    study: 'M2 5h6.2M11.8 5H14M2 11h2.2M7.8 11H14M10 3.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM6 9.2a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z',
    eye: 'M1.5 8S4 3.8 8 3.8 14.5 8 14.5 8 12 12.2 8 12.2 1.5 8 1.5 8zM8 6.3a1.7 1.7 0 1 0 0 3.4 1.7 1.7 0 0 0 0-3.4z',
    hidden: 'M2 2l12 12M6.3 4.1A6.5 6.5 0 0 1 8 3.8C12 3.8 14.5 8 14.5 8a11 11 0 0 1-1.9 2.3M9.9 11.9A6.5 6.5 0 0 1 8 12.2C4 12.2 1.5 8 1.5 8a11 11 0 0 1 2.4-2.7',
    expand: 'M9.5 2.5h4v4M13.5 2.5L9 7M6.5 13.5h-4v-4M2.5 13.5L7 9',
    shrink: 'M13.5 6.5h-4v-4M9.5 6.5L14 2M2.5 9.5h4v4M6.5 9.5L2 14',
    aside: 'M2 3h12v10H2zM9.8 3v10',
    fold: 'M4 6l4 4 4-4',
    grip: 'M6 4v0M10 4v0M6 8v0M10 8v0M6 12v0M10 12v0',
    list: 'M2 3.5h.1M2 8h.1M2 12.5h.1M5 3.5h9M5 8h9M5 12.5h9',
    edit: 'M10.8 2.8l2.4 2.4-7.6 7.6-3 .6.6-3z',
    up: 'M8 13V3M4 7l4-4 4 4',
    down: 'M8 3v10M4 9l4 4 4-4',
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
