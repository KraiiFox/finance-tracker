<script lang="ts">
  import 'leaflet/dist/leaflet.css';
  import { onMount, onDestroy } from 'svelte';
  import type { Map as LMap, TileLayer, Marker } from 'leaflet';
  import { theme } from '$lib/theme';
  import { TILE_URLS, TILE_OPTIONS, safeColor, cssVar, pinSvg, loadLeaflet } from '$lib/map';

  interface Props {
    latitude: number;
    longitude: number;
    color?: string | null;
    label?: string;
    height?: number;
  }
  let { latitude, longitude, color = null, label = 'Location', height = 180 }: Props = $props();

  let el: HTMLDivElement | undefined = $state();
  let L: typeof import('leaflet') | null = null;
  let map: LMap | null = null;
  let tiles: TileLayer | null = null;
  let marker: Marker | null = null;
  let ready = $state(false);

  function draw() {
    if (!L || !map) return;
    const ring = cssVar('--color-bg-card', '#FFFFFF');
    const fill = safeColor(color, cssVar('--color-accent', '#0E5E57'));
    marker?.remove();
    marker = L.marker([latitude, longitude], {
      icon: L.divIcon({ className: 'mini-pin', iconSize: [28, 38], iconAnchor: [14, 37], html: pinSvg(fill, ring) }),
      interactive: false,
      keyboard: false,
    }).addTo(map);
    map.setView([latitude, longitude], 16, { animate: false });
  }

  onMount(async () => {
    L = await loadLeaflet();
    if (!el) return;
    // A glance, not a workspace: no drag/zoom so the sheet scrolls normally on touch
    map = L.map(el, {
      zoomControl: false,
      attributionControl: true,
      dragging: false,
      touchZoom: false,
      doubleClickZoom: false,
      scrollWheelZoom: false,
      boxZoom: false,
      keyboard: false,
    });
    map.attributionControl.setPrefix(false);
    tiles = L.tileLayer(TILE_URLS[$theme], TILE_OPTIONS).addTo(map);
    draw();
    ready = true;
    // The sheet animates in; re-measure once it has its final size
    setTimeout(() => map?.invalidateSize(), 260);
  });

  $effect(() => {
    void latitude; void longitude; void color;
    if (ready) draw();
  });

  $effect(() => {
    const t = $theme;
    if (!ready || !L || !map) return;
    tiles?.remove();
    tiles = L.tileLayer(TILE_URLS[t], TILE_OPTIONS).addTo(map);
    draw();
  });

  onDestroy(() => {
    map?.remove();
    map = null;
  });
</script>

<div class="mini-map" style="height:{height}px" bind:this={el} role="img" aria-label="Map showing {label}"></div>

<style>
  .mini-map {
    width: 100%;
    border-radius: var(--radius-lg);
    overflow: hidden;
    isolation: isolate;
    background: var(--color-bg-elevated);
  }
  .mini-map :global(.leaflet-container) { font: inherit; background: var(--color-bg-elevated); cursor: default; }
  .mini-map :global(.mini-pin) { background: none; border: 0; filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.28)); }
  .mini-map :global(.leaflet-control-attribution) {
    background: color-mix(in srgb, var(--color-bg-card) 80%, transparent);
    color: var(--color-text-muted);
    font-size: 9px;
    border-top-left-radius: 8px;
  }
  .mini-map :global(.leaflet-control-attribution a) { color: var(--color-text-secondary); }
</style>
