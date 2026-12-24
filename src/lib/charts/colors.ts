import type { Theme } from '#lib/theme.svelte.ts';

// The chart paints on a canvas, which cannot read the CSS tokens.
// Red up and blue down in both themes; `averages` go with a dash of their own.
export const COLORS: Record<Theme, { up: string; down: string; averages: string[]; volume: string; line: string; text: string; grid: string; edge: string }> = {
  dark: {
    up: '#f87171',
    down: '#60a5fa',
    averages: ['#fbbf24', '#34d399', '#c4b5fd'],
    volume: '#71717a',
    line: '#e4e4e7',
    text: '#a1a1a1',
    grid: 'rgba(255,255,255,0.06)',
    edge: 'rgba(255,255,255,0.1)'
  },
  light: {
    up: '#dc2626',
    down: '#2563eb',
    averages: ['#b45309', '#047857', '#7c3aed'],
    volume: '#8a8a92',
    line: '#27272a',
    text: '#666666',
    grid: 'rgba(0,0,0,0.06)',
    edge: 'rgba(0,0,0,0.14)'
  }
};

/** Chart options that depend on the theme, for createChart and applyOptions. */
export const frame = (theme: Theme) => {
  const c = COLORS[theme];
  return {
    layout: { textColor: c.text, panes: { separatorColor: c.edge } },
    grid: { vertLines: { color: c.grid }, horzLines: { color: c.grid } },
    rightPriceScale: { borderColor: c.edge },
    timeScale: { borderColor: c.edge }
  };
};
