// Shared Leaflet bits for the Map page and the mini maps in transaction details.

export const TILE_URLS = {
  light: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
  dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
} as const;

export const TILE_OPTIONS = {
  subdomains: 'abcd',
  maxZoom: 20,
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
};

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
