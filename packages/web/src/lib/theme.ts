import { writable, derived, get } from 'svelte/store';

/**
 * Theme handling.
 *  - Preference is 'light' | 'dark' | 'system', stored per-device in localStorage.
 *  - The resolved theme is written to <html data-theme="…"> so every CSS token
 *    in app.css flips in one place. app.html applies it before first paint.
 */
export type ThemePref = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const KEY = 'ft_theme';

function readPref(): ThemePref {
  if (typeof window === 'undefined') return 'light';
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch {}
  return 'light';
}

function systemTheme(): ResolvedTheme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resolve(p: ThemePref): ResolvedTheme {
  return p === 'system' ? systemTheme() : p;
}

export const themePref = writable<ThemePref>(readPref());
export const theme = writable<ResolvedTheme>(resolve(readPref()));

function apply(p: ThemePref, animate: boolean) {
  if (typeof document === 'undefined') return;
  const r = resolve(p);
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-transition');
    window.setTimeout(() => root.classList.remove('theme-transition'), 320);
  }
  root.dataset.theme = r;
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', r === 'dark' ? '#0D1312' : '#F3F1EC');
  theme.set(r);
}

if (typeof window !== 'undefined') {
  let first = true;
  themePref.subscribe((p) => {
    try { localStorage.setItem(KEY, p); } catch {}
    apply(p, !first);
    first = false;
  });
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (get(themePref) === 'system') apply('system', true);
  });
}

export function toggleTheme() {
  themePref.update((p) => (resolve(p) === 'dark' ? 'light' : 'dark'));
}

/* ── Chart palette ───────────────────────────────────────────
   Canvas charts can't read CSS variables, so they subscribe to this
   store and re-render whenever the theme changes.                */
export interface ChartTheme {
  text: string;
  textMuted: string;
  grid: string;
  border: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipTitle: string;
  tooltipBody: string;
  surface: string;
  accent: string;
  income: string;
  incomeFill: string;
  expense: string;
  expenseFill: string;
  warning: string;
  palette: string[];
}

const LIGHT: ChartTheme = {
  text: '#15201F',
  textMuted: '#7A8483',
  grid: '#F1EEE8',
  border: '#E9E5DD',
  tooltipBg: '#15201F',
  tooltipBorder: '#15201F',
  tooltipTitle: '#FFFFFF',
  tooltipBody: '#C9D2D0',
  surface: '#FFFFFF',
  accent: '#0E5E57',
  income: '#0E3B37',
  incomeFill: 'rgba(14, 59, 55, 0.08)',
  expense: '#FF7A59',
  expenseFill: 'rgba(255, 122, 89, 0.10)',
  warning: '#F5B942',
  palette: ['#0E3B37', '#FF7A59', '#F5B942', '#2FB38A', '#5B8DD6', '#B07AC9', '#8FB04A', '#9AA3A2', '#E46F9A', '#3AA6B9'],
};

const DARK: ChartTheme = {
  text: '#EEF2F1',
  textMuted: '#75837F',
  grid: '#1D2726',
  border: '#24302F',
  tooltipBg: '#EEF2F1',
  tooltipBorder: '#EEF2F1',
  tooltipTitle: '#0D1312',
  tooltipBody: '#4A5655',
  surface: '#151D1C',
  accent: '#5FD3B4',
  income: '#5FD3B4',
  incomeFill: 'rgba(95, 211, 180, 0.10)',
  expense: '#FF8A6B',
  expenseFill: 'rgba(255, 138, 107, 0.10)',
  warning: '#F5B942',
  palette: ['#5FD3B4', '#FF8A6B', '#F5B942', '#4CD3A2', '#7FAEEA', '#C69BDB', '#AFCB6A', '#8A9896', '#F08FB2', '#5CC3D6'],
};

export const chartTheme = derived(theme, ($t) => ($t === 'dark' ? DARK : LIGHT));

/** Shared Chart.js tooltip + scale styling, so every chart looks the same. */
export function baseTooltip(c: ChartTheme) {
  return {
    backgroundColor: c.tooltipBg,
    borderColor: c.tooltipBorder,
    borderWidth: 1,
    titleColor: c.tooltipTitle,
    bodyColor: c.tooltipBody,
    titleFont: { family: 'Manrope', size: 12, weight: 700 as const },
    bodyFont: { family: 'Manrope', size: 12, weight: 500 as const },
    padding: 10,
    cornerRadius: 10,
    boxPadding: 4,
    usePointStyle: true,
    caretSize: 5,
  };
}
