import { LineStyle } from 'lightweight-charts';
import type { Theme } from '#lib/theme.svelte.ts';

// The chart paints on a canvas, which cannot read the CSS tokens.
// Red up and blue down in both themes; The six indicator colours are
// checked for colour blindness next to each other, and each has a dash as well (studies.ts).
// The last price is written in white on `upLabel` or `downLabel`, which are deep enough for it in both themes.
export const COLORS: Record<Theme, { up: string; down: string; upLabel: string; downLabel: string; lines: string[]; volume: string; accent: string; line: string; back: string; text: string; grid: string; edge: string }> = {
  dark: {
    up: '#f87171',
    down: '#60a5fa',
    upLabel: '#dc2626',
    downLabel: '#2563eb',
    lines: ['#c98500', '#199e70', '#9085e9', '#d55181', '#0891b2', '#7a9a01'],
    volume: '#71717a',
    accent: '#e1e1e1',
    line: '#dadada',
    back: '#191919',
    text: '#b3b3b3',
    grid: 'rgba(255,255,255,0.06)',
    edge: 'rgba(255,255,255,0.1)'
  },
  light: {
    up: '#dc2626',
    down: '#2563eb',
    upLabel: '#dc2626',
    downLabel: '#2563eb',
    lines: ['#b45309', '#059669', '#7c3aed', '#be185d', '#0284b0', '#4d7c0f'],
    volume: '#8a8a92',
    accent: '#343434',
    line: '#1c1c1c',
    back: '#ffffff',
    text: '#636363',
    grid: 'rgba(0,0,0,0.06)',
    edge: 'rgba(0,0,0,0.14)'
  }
};

/** Black or white, whichever reads better on a colour; the library's own choice is too faint on most of `lines`. */
export function textOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.18 ? '#000000' : '#ffffff';
}

/** Lines never rest on colour alone. */
export const DASHES = [
  { id: 0, label: '실선', style: LineStyle.Solid, dash: '' },
  { id: 1, label: '긴 점선', style: LineStyle.Dashed, dash: '6 4' },
  { id: 2, label: '점선', style: LineStyle.Dotted, dash: '2 2' }
] as const;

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
