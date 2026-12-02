// Shared Leaflet bits for the Map page and the mini maps in transaction details.

// OpenStreetMap's standard tiles: free, no API key (CARTO's basemaps now require
// one). Their usage policy asks for visible attribution and light, interactive
// use — fine for a personal app. There is no official dark style, so dark mode
// recolours the same tiles with a CSS filter (see .map-tiles-dark in app.css).
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

export function tileOptions(theme: 'light' | 'dark') {
  return {
    maxZoom: 19,
    className: theme === 'dark' ? 'map-tiles-dark' : 'map-tiles-light',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
  };
}

export function safeColor(c: string | null | undefined, fallback: string) {
  return c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : fallback;
}

export function cssVar(name: string, fallback: string) {
  if (typeof document === 'undefined') return fallback;
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

/** Teardrop pin, 28×38, tip at the bottom centre. */
export function pinSvg(color: string, ring: string) {
  return `<svg width="28" height="38" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 1.5C7.1 1.5 1.5 6.9 1.5 13.6c0 9.1 12.5 22.9 12.5 22.9s12.5-13.8 12.5-22.9C26.5 6.9 20.9 1.5 14 1.5z" fill="${color}" stroke="${ring}" stroke-width="2"/><circle cx="14" cy="13.6" r="4.6" fill="${ring}"/></svg>`;
}

export function appleMapsUrl(lat: number, lng: number, label?: string | null) {
  return `https://maps.apple.com/?ll=${lat},${lng}&q=${encodeURIComponent(label || 'Transaction')}`;
}

export async function loadLeaflet(): Promise<typeof import('leaflet')> {
  const mod = await import('leaflet');
  return (mod as unknown as { default?: typeof import('leaflet') }).default ?? (mod as typeof import('leaflet'));
}
