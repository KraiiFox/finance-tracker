<script lang="ts">
  import 'leaflet/dist/leaflet.css';
  import { onMount, onDestroy, tick } from 'svelte';
  import type { Map as LMap, TileLayer, FeatureGroup, CircleMarker } from 'leaflet';
  import { api } from '$lib/api/client';
  import type { LocatedTransaction, Category, PaymentMethod, Transaction } from '$lib/api/client';
  import { toasts, formatCurrency, convertCurrency, activeTargetCurrency } from '$lib/stores';
  import { theme } from '$lib/theme';
  import SegmentedControl from '$lib/components/ui/SegmentedControl.svelte';
  import TransactionModal from '$lib/components/ui/TransactionModal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import CountUp from '$lib/components/ui/CountUp.svelte';
  import { categoryIconEmoji } from '$lib/components/ui/categoryIcons';

  // ── Filters ──
  type Period = '30d' | '90d' | 'ytd' | '12m' | 'all';
  let period = $state<Period>('90d');
  let typeFilter = $state<'expense' | 'income' | 'all'>('expense');
  let categoryId = $state('');
  let paymentMethodId = $state('');
  let search = $state('');
  let sortBy = $state<'spend' | 'visits' | 'recent'>('spend');

  const periodOptions = [
    { value: '30d', label: '30D' },
    { value: '90d', label: '3M' },
    { value: 'ytd', label: 'YTD' },
    { value: '12m', label: '1Y' },
    { value: 'all', label: 'All' },
  ];
  const typeOptions = [
    { value: 'expense', label: 'Spending' },
    { value: 'income', label: 'Income' },
    { value: 'all', label: 'Both' },
  ];
  const sortOptions = [
    { value: 'spend', label: 'Amount' },
    { value: 'visits', label: 'Visits' },
    { value: 'recent', label: 'Recent' },
  ];

  // ── Data ──
  let loading = $state(true);
  let rows = $state<LocatedTransaction[]>([]);
  let totalInRange = $state(0);
  let unlocatedCount = $state(0);
  let categories = $state<Category[]>([]);
  let paymentMethodsList = $state<PaymentMethod[]>([]);
  let selectedKey = $state<string | null>(null);
  let editingTx = $state<Transaction | null>(null);
  let showEdit = $state(false);

  function ymd(d: Date) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function rangeFor(p: Period): { from?: string; to?: string } {
    const now = new Date();
    const to = ymd(now);
    if (p === 'all') return {};
    if (p === 'ytd') return { from: `${now.getFullYear()}-01-01`, to };
    const days = p === '30d' ? 30 : p === '90d' ? 90 : 365;
    const from = new Date(now);
    from.setDate(from.getDate() - days + 1);
    return { from: ymd(from), to };
  }

  let loadSeq = 0;
  async function load(fit = true) {
    const seq = ++loadSeq;
    loading = true;
    try {
      const params: Record<string, string> = {};
      const r = rangeFor(period);
      if (r.from) params.from = r.from;
      if (r.to) params.to = r.to;
      if (typeFilter !== 'all') params.type = typeFilter;
      if (categoryId) params.categoryId = categoryId;
      if (paymentMethodId) params.paymentMethodId = paymentMethodId;
      if (search.trim()) params.search = search.trim();
      const res = await api.transactions.locations(params);
      if (seq !== loadSeq) return;
      rows = res.data;
      totalInRange = res.totalInRange;
      unlocatedCount = res.unlocatedCount;
      if (selectedKey && !places.some((p) => p.key === selectedKey)) selectedKey = null;
      needsFit = fit;
    } catch (err: unknown) {
      toasts.error('Failed to load map data', err instanceof Error ? err.message : '');
    } finally {
      if (seq === loadSeq) loading = false;
    }
  }

  let searchTimer: ReturnType<typeof setTimeout>;
  function onSearchInput() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => load(), 300);
  }

  function resetFilters() {
    categoryId = '';
    paymentMethodId = '';
    search = '';
    typeFilter = 'expense';
    period = '90d';
    load();
  }

  let hasExtraFilters = $derived(!!(categoryId || paymentMethodId || search.trim() || typeFilter !== 'expense' || period !== '90d'));

  // ── Aggregation into places ──
  interface Place {
    key: string;
    name: string;
    address: string | null;
    lat: number;
    lng: number;
    total: number;
    count: number;
    first: string;
    last: string;
    color: string;
    topCategory: string | null;
    txs: LocatedTransaction[];
  }

  let target = $derived($activeTargetCurrency || 'USD');

  function toTarget(amount: number, cur: string) {
    return convertCurrency(amount, cur, target) ?? amount;
  }

  // Visits within this distance of each other (and with the same name) count as one place.
  const SAME_PLACE_METERS = 150;

  function metersBetween(lat1: number, lng1: number, lat2: number, lng2: number) {
    const R = 6371000;
    const toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad;
    const dLng = (lng2 - lng1) * toRad;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  let places = $derived.by<Place[]>(() => {
    type Acc = Place & { catTotals: Map<string, { total: number; color: string; name: string }>; sumLat: number; sumLng: number };
    const byName = new Map<string, Acc[]>();
    const all: Acc[] = [];
    for (const t of rows) {
      const name = (t.locationName || t.description || 'Unnamed place').trim();
      const nameKey = name.toLowerCase();
      const candidates = byName.get(nameKey) ?? [];
      let p = candidates.find((c) => metersBetween(c.lat, c.lng, t.latitude, t.longitude) <= SAME_PLACE_METERS);
      if (!p) {
        p = {
          key: `${nameKey}|${t.latitude.toFixed(4)}|${t.longitude.toFixed(4)}`,
          name, address: t.locationAddress, lat: t.latitude, lng: t.longitude,
          total: 0, count: 0, first: t.date, last: t.date, color: '', topCategory: null, txs: [],
          catTotals: new Map(), sumLat: 0, sumLng: 0,
        };
        candidates.push(p);
        byName.set(nameKey, candidates);
        all.push(p);
      }
      const v = toTarget(t.amount, t.currency);
      p.total += v;
      p.count += 1;
      p.txs.push(t);
      p.sumLat += t.latitude;
      p.sumLng += t.longitude;
      p.lat = p.sumLat / p.count;
      p.lng = p.sumLng / p.count;
      if (t.date < p.first) p.first = t.date;
      if (t.date > p.last) p.last = t.date;
      if (!p.address && t.locationAddress) p.address = t.locationAddress;
      const ck = t.categoryId ?? '_none';
      const c = p.catTotals.get(ck) ?? { total: 0, color: t.categoryColor ?? '', name: t.categoryName ?? 'Uncategorized' };
      c.total += v;
      p.catTotals.set(ck, c);
    }
    return all.map(({ catTotals, sumLat, sumLng, ...p }) => {
      const top = [...catTotals.values()].sort((a, b) => b.total - a.total)[0];
      return { ...p, color: top?.color || '', topCategory: top?.name ?? null };
    });
  });

  let sortedPlaces = $derived.by(() => {
    const list = [...places];
    if (sortBy === 'visits') list.sort((a, b) => b.count - a.count || b.total - a.total);
    else if (sortBy === 'recent') list.sort((a, b) => b.last.localeCompare(a.last));
    else list.sort((a, b) => b.total - a.total);
    return list;
  });

  let maxTotal = $derived(Math.max(1, ...places.map((p) => p.total)));
  let grandTotal = $derived(places.reduce((s, p) => s + p.total, 0));
  let visitCount = $derived(rows.length);
  let topBySpend = $derived([...places].sort((a, b) => b.total - a.total)[0] ?? null);
  let topByVisits = $derived([...places].sort((a, b) => b.count - a.count)[0] ?? null);
  let coverage = $derived(totalInRange > 0 ? Math.round((rows.length / totalInRange) * 100) : 0);
  let selected = $derived(places.find((p) => p.key === selectedKey) ?? null);

  // Legend: categories present on the map, by amount
  let legend = $derived.by(() => {
    const m = new Map<string, { id: string; name: string; color: string; total: number }>();
    for (const t of rows) {
      const id = t.categoryId ?? '';
      if (!id) continue;
      const e = m.get(id) ?? { id, name: t.categoryName ?? '', color: t.categoryColor ?? '', total: 0 };
      e.total += toTarget(t.amount, t.currency);
      m.set(id, e);
    }
    return [...m.values()].sort((a, b) => b.total - a.total).slice(0, 6);
  });

  const money = (v: number) => formatCurrency(v, target);
  const fmtDate = (d: string) =>
    new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' });

  let totalLabel = $derived(typeFilter === 'income' ? 'Received' : typeFilter === 'all' ? 'Moved' : 'Spent');

  // ── Leaflet ──
  let L: typeof import('leaflet') | null = null;
  let mapEl: HTMLDivElement | undefined = $state();
  let map: LMap | null = null;
  let tiles: TileLayer | null = null;
  let markerLayer: FeatureGroup | null = null;
  let markers = new Map<string, CircleMarker>();
  let mapReady = $state(false);
  let needsFit = $state(true);
  let resizeObs: ResizeObserver | null = null;

  const TILE = {
    light: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    dark: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  };

  function cssVar(name: string, fallback: string) {
    if (typeof document === 'undefined') return fallback;
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  }

  function setTiles(t: 'light' | 'dark') {
    if (!L || !map) return;
    tiles?.remove();
    tiles = L.tileLayer(TILE[t], {
      subdomains: 'abcd',
      maxZoom: 20,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
    }).addTo(map);
  }

  function esc(s: string) {
    return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
  }

  function radiusFor(total: number) {
    return 8 + Math.sqrt(total / maxTotal) * 20;
  }

  function drawMarkers() {
    if (!L || !map || !markerLayer) return;
    markerLayer.clearLayers();
    markers.clear();
    const accent = cssVar('--color-accent', '#0E5E57');
    const ring = cssVar('--color-bg-card', '#FFFFFF');
    // Draw large bubbles first so small ones stay clickable on top
    for (const p of [...places].sort((a, b) => b.total - a.total)) {
      const isSel = p.key === selectedKey;
      const color = p.color || accent;
      const m = L.circleMarker([p.lat, p.lng], {
        radius: radiusFor(p.total),
        color: isSel ? ring : color,
        weight: isSel ? 3 : 1.5,
        fillColor: color,
        fillOpacity: isSel ? 0.92 : selectedKey ? 0.35 : 0.6,
        className: isSel ? 'place-marker selected' : 'place-marker',
      });
      m.bindTooltip(
        `<div class="mt-name">${esc(p.name)}</div><div class="mt-meta">${esc(money(p.total))} · ${p.count} ${p.count === 1 ? 'visit' : 'visits'}</div>`,
        { direction: 'top', offset: [0, -radiusFor(p.total) + 2], className: 'map-tip', opacity: 1 }
      );
      m.on('click', () => selectPlace(p.key, false));
      m.addTo(markerLayer);
      markers.set(p.key, m);
    }
    markers.get(selectedKey ?? '')?.bringToFront();
  }

  function fitAll(animate = true) {
    if (!map || !markerLayer || places.length === 0) return;
    if (places.length === 1) {
      map.setView([places[0].lat, places[0].lng], 15, { animate });
    } else {
      map.fitBounds(markerLayer.getBounds(), { padding: [48, 48], maxZoom: 15, animate });
    }
  }

  async function selectPlace(key: string | null, fly = true) {
    selectedKey = key;
    if (!key || !map) return;
    const p = places.find((x) => x.key === key);
    if (p && fly) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 15), { duration: 0.8 });
    await tick();
    document.getElementById(`place-${cssId(key)}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function cssId(key: string) {
    let h = 0;
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function locateMe() {
    if (!navigator.geolocation || !map) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => map?.flyTo([pos.coords.latitude, pos.coords.longitude], 14, { duration: 0.8 }),
      (err) => toasts.error('Could not get your location', err.message),
      { timeout: 10000 }
    );
  }

  async function openTx(id: string) {
    try {
      editingTx = await api.transactions.get(id);
      showEdit = true;
    } catch (err: unknown) {
      toasts.error('Could not open transaction', err instanceof Error ? err.message : '');
    }
  }

  function mapsUrl(p: Place) {
    return `https://maps.apple.com/?ll=${p.lat},${p.lng}&q=${encodeURIComponent(p.name)}`;
  }

  // Redraw markers when data or selection changes
  $effect(() => {
    void places; void selectedKey; void maxTotal;
    if (!mapReady) return;
    drawMarkers();
    if (needsFit) {
      fitAll(false);
      needsFit = false;
    }
  });

  // Swap basemap with the app theme
  $effect(() => {
    const t = $theme;
    if (mapReady) {
      setTiles(t);
      drawMarkers();
    }
  });

  onMount(async () => {
    const [mod, cats, pms] = await Promise.all([
      import('leaflet'),
      api.categories.list().catch(() => [] as Category[]),
      api.paymentMethods.list().catch(() => [] as PaymentMethod[]),
    ]);
    categories = cats;
    paymentMethodsList = pms;
    L = (mod as unknown as { default?: typeof import('leaflet') }).default ?? (mod as typeof import('leaflet'));
    if (!mapEl) return;
    map = L.map(mapEl, { zoomControl: false, worldCopyJump: true, minZoom: 2 }).setView([25, 0], 2);
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    map.attributionControl.setPrefix(false);
    markerLayer = L.featureGroup().addTo(map);
    map.on('click', () => { selectedKey = null; });
    setTiles($theme);
    resizeObs = new ResizeObserver(() => map?.invalidateSize());
    resizeObs.observe(mapEl);
    mapReady = true;
    await load();
  });

  onDestroy(() => {
    clearTimeout(searchTimer);
    resizeObs?.disconnect();
    map?.remove();
    map = null;
  });
</script>

<svelte:head><title>Map · Finance</title></svelte:head>

<div class="page map-page">
  <header class="page-header">
    <div class="page-title">
      <h1>Map</h1>
      <p>Where your money goes, place by place.</p>
    </div>
    <div class="page-actions">
      <SegmentedControl options={periodOptions} bind:value={period} ariaLabel="Time period" onchange={() => load()} />
    </div>
  </header>

  <!-- Summary -->
  <section class="hero-card map-hero" class:dim={loading && rows.length > 0}>
    <div class="hero-main">
      <div class="hero-label">{totalLabel} across {places.length} {places.length === 1 ? 'place' : 'places'}</div>
      <div class="hero-figure"><CountUp value={grandTotal} format={money} duration={700} /></div>
      {#if topByVisits && topByVisits.count > 1}
        <div class="hero-chip">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>
          Your regular: {topByVisits.name} · {topByVisits.count} visits
        </div>
      {:else}
        <div class="hero-chip">{rows.length === 0 ? 'No mapped transactions in this period' : 'Mapped from your transactions'}</div>
      {/if}
      <dl class="hero-facts">
        <div><dt>Visits</dt><dd>{visitCount}</dd></div>
        <div><dt>Avg per visit</dt><dd>{visitCount ? money(grandTotal / visitCount) : '—'}</dd></div>
        <div class="wide"><dt>Biggest place</dt><dd class="truncate">{topBySpend ? topBySpend.name : '—'}</dd></div>
        <div><dt>On the map</dt><dd>{totalInRange ? `${coverage}%` : '—'}</dd></div>
      </dl>
    </div>
  </section>

  <!-- Filters -->
  <div class="map-toolbar">
    <div class="input-wrapper filter-search">
      <svg class="input-icon-left" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
      <input class="form-input has-icon-left" placeholder="Search places or descriptions..." bind:value={search} oninput={onSearchInput} aria-label="Search places" />
    </div>
    <SegmentedControl options={typeOptions} bind:value={typeFilter} ariaLabel="Transaction type" onchange={() => load()} />
    <select class="form-input filter-select" bind:value={categoryId} onchange={() => load()} aria-label="Category">
      <option value="">All categories</option>
      {#each categories as cat (cat.id)}
        <option value={cat.id}>{categoryIconEmoji(cat.icon) ? categoryIconEmoji(cat.icon) + ' ' : ''}{cat.name}</option>
      {/each}
    </select>
    <select class="form-input filter-select" bind:value={paymentMethodId} onchange={() => load()} aria-label="Payment method">
      <option value="">All payment methods</option>
      {#each paymentMethodsList as pm (pm.id)}
        <option value={pm.id}>{pm.name}</option>
      {/each}
    </select>
    {#if hasExtraFilters}
      <button class="btn btn-ghost reset-btn" onclick={resetFilters}>Reset</button>
    {/if}
  </div>

  <div class="map-layout">
    <!-- Map -->
    <section class="map-card">
      <div class="map-canvas" bind:this={mapEl}></div>

      {#if legend.length > 0}
        <div class="map-legend" aria-label="Categories on the map">
          {#each legend as c (c.id)}
            <button
              class="legend-chip"
              class:on={categoryId === c.id}
              onclick={() => { categoryId = categoryId === c.id ? '' : c.id; load(); }}
              title={categoryId === c.id ? 'Show all categories' : `Only ${c.name}`}
            >
              <span class="legend-dot" style="background:{c.color || 'var(--color-accent)'}"></span>{c.name}
            </button>
          {/each}
        </div>
      {/if}

      <div class="map-tools">
        <button class="map-tool" onclick={() => fitAll()} title="Fit all places" aria-label="Fit all places" disabled={places.length === 0}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>
        </button>
        <button class="map-tool" onclick={locateMe} title="Go to my location" aria-label="Go to my location">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>
        </button>
      </div>

      {#if selected}
        <div class="map-selection">
          <span class="sel-dot" style="background:{selected.color || 'var(--color-accent)'}"></span>
          <div class="min-w-0">
            <div class="sel-name truncate">{selected.name}</div>
            <div class="sel-meta">{money(selected.total)} · {selected.count} {selected.count === 1 ? 'visit' : 'visits'}</div>
          </div>
          <button class="icon-close" onclick={() => (selectedKey = null)} aria-label="Clear selection">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      {/if}

      {#if loading}
        <div class="map-loading"><LoadingSpinner size={22} /></div>
      {:else if rows.length === 0}
        <div class="map-empty">
          <div class="empty-card">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>
            <h3>No places to show</h3>
            {#if totalInRange > 0}
              <p>{totalInRange} {totalInRange === 1 ? 'transaction matches' : 'transactions match'}, but none have coordinates yet. Send <code>latitude</code>/<code>longitude</code> from your Shortcut, or use “Use current location” when editing a transaction.</p>
            {:else}
              <p>Nothing matches these filters. Try a longer period or reset the filters.</p>
            {/if}
            {#if hasExtraFilters}<button class="btn btn-secondary btn-sm" onclick={resetFilters}>Reset filters</button>{/if}
          </div>
        </div>
      {/if}
    </section>

    <!-- Side panel -->
    <aside class="card places-panel">
      {#if selected}
        <div class="detail">
          <button class="back-btn" onclick={() => (selectedKey = null)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="15 18 9 12 15 6"/></svg>
            All places
          </button>
          <div class="detail-head">
            <span class="detail-avatar" style="--c:{selected.color || 'var(--color-accent)'}">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>
            </span>
            <div class="min-w-0">
              <h2 class="detail-name">{selected.name}</h2>
              {#if selected.address && selected.address !== selected.name}<p class="detail-address">{selected.address}</p>{/if}
            </div>
          </div>

          <div class="detail-stats">
            <div><span>Total</span><strong>{money(selected.total)}</strong></div>
            <div><span>Visits</span><strong>{selected.count}</strong></div>
            <div><span>Average</span><strong>{money(selected.total / selected.count)}</strong></div>
          </div>
          <div class="detail-dates">
            {#if selected.count > 1}First {fmtDate(selected.first)} · last {fmtDate(selected.last)}{:else}Visited {fmtDate(selected.last)}{/if}
            {#if selected.topCategory} · mostly {selected.topCategory}{/if}
          </div>

          <a class="btn btn-secondary btn-sm maps-btn" href={mapsUrl(selected)} target="_blank" rel="noopener noreferrer">
            Open in Maps
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
          </a>

          <div class="panel-sub">Transactions</div>
          <ul class="tx-list">
            {#each selected.txs as t (t.id)}
              <li>
                <button class="tx-item" onclick={() => openTx(t.id)}>
                  <span class="tx-cat" style="--c:{t.categoryColor ?? 'var(--color-text-muted)'}"></span>
                  <span class="min-w-0 tx-main">
                    <span class="tx-desc truncate">{t.description}</span>
                    <span class="tx-sub truncate">{fmtDate(t.date)}{t.categoryName ? ` · ${t.categoryName}` : ''}{t.paymentMethodName ? ` · ${t.paymentMethodName}` : ''}</span>
                  </span>
                  <span class="tx-amt" class:income={t.type === 'income'}>{t.type === 'income' ? '+' : ''}{formatCurrency(t.amount, t.currency)}</span>
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {:else}
        <div class="panel-head list-head">
          <h2>Places</h2>
          <SegmentedControl options={sortOptions} bind:value={sortBy} ariaLabel="Sort places" />
        </div>
        {#if loading && rows.length === 0}
          {#each [1, 2, 3, 4, 5] as _}<div class="skeleton place-skel"></div>{/each}
        {:else if sortedPlaces.length === 0}
          <p class="text-muted empty-list">Places you pay at will show up here.</p>
        {:else}
          <ol class="place-list">
            {#each sortedPlaces as p, i (p.key)}
              <li id="place-{cssId(p.key)}">
                <button class="place-item" onclick={() => selectPlace(p.key)}>
                  <span class="place-rank">{i + 1}</span>
                  <span class="min-w-0 place-main">
                    <span class="place-row">
                      <span class="place-name truncate">{p.name}</span>
                      <span class="place-total">{money(p.total)}</span>
                    </span>
                    <span class="place-bar"><span style="width:{Math.max(3, (p.total / maxTotal) * 100)}%;background:{p.color || 'var(--color-accent)'}"></span></span>
                    <span class="place-sub">{p.count} {p.count === 1 ? 'visit' : 'visits'} · last {fmtDate(p.last)}</span>
                  </span>
                </button>
              </li>
            {/each}
          </ol>
        {/if}
      {/if}
    </aside>
  </div>

  {#if !loading && unlocatedCount > 0 && rows.length > 0}
    <p class="coverage-note">
      {unlocatedCount} {unlocatedCount === 1 ? 'transaction' : 'transactions'} in this view {unlocatedCount === 1 ? 'has' : 'have'} no coordinates and {unlocatedCount === 1 ? "isn't" : "aren't"} on the map.
      <a href="/transactions">Review transactions</a>
    </p>
  {/if}
</div>

<TransactionModal
  open={showEdit}
  transactionToEdit={editingTx}
  onclose={() => { showEdit = false; editingTx = null; }}
  onSuccess={() => load(false)}
/>

<style>
  /* ── Summary ── */
  .map-hero { transition: opacity var(--transition); }
  .map-hero.dim { opacity: 0.7; }
  .hero-main { min-width: 0; max-width: min(720px, 100%); position: relative; }
  .hero-facts { display: flex; flex-wrap: wrap; gap: 14px 36px; margin: 26px 0 0; }
  .hero-facts div { min-width: 0; }
  .hero-facts dt { font-size: 0.857rem; font-weight: 600; opacity: 0.7; }
  .hero-facts dd { margin: 2px 0 0; font-size: 1.286rem; font-weight: 800; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
  .hero-facts .wide dd { max-width: 240px; }

  /* ── Toolbar ── */
  .map-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .filter-search { flex: 1 1 240px; min-width: 200px; }
  .filter-select { width: auto; min-width: 160px; flex: 0 1 200px; }
  .reset-btn { margin-left: auto; }

  /* ── Layout ── */
  .map-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 360px;
    gap: 20px;
    align-items: stretch;
  }
  .map-card {
    position: relative;
    isolation: isolate; /* keep Leaflet's z-indexes inside the card */
    height: 620px;
    border-radius: var(--radius-panel);
    overflow: hidden;
    background: var(--color-bg-elevated);
    box-shadow: var(--shadow-xs);
  }
  .map-canvas { position: absolute; inset: 0; background: var(--color-bg-elevated); }

  .map-legend {
    position: absolute;
    top: 14px;
    left: 14px;
    right: 70px;
    z-index: 500;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    pointer-events: none;
  }
  .legend-chip {
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 11px 5px 9px;
    border-radius: 999px;
    border: 1px solid transparent;
    background: color-mix(in srgb, var(--color-bg-card) 92%, transparent);
    backdrop-filter: blur(8px);
    box-shadow: var(--shadow-sm);
    color: var(--color-text-secondary);
    font-size: 0.821rem;
    font-weight: 600;
    cursor: pointer;
    transition: transform var(--transition), border-color var(--transition), color var(--transition);
  }
  .legend-chip:hover { color: var(--color-text-primary); transform: translateY(-1px); }
  .legend-chip.on { border-color: var(--color-accent); color: var(--color-text-primary); }
  .legend-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; }

  .map-tools {
    position: absolute;
    top: 14px;
    right: 14px;
    z-index: 500;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .map-tool {
    width: 38px;
    height: 38px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 12px;
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    box-shadow: var(--shadow-sm);
    cursor: pointer;
    transition: background var(--transition), transform var(--transition);
  }
  .map-tool:hover { background: var(--color-bg-hover); }
  .map-tool:active { transform: scale(0.94); }
  .map-tool:disabled { opacity: 0.5; cursor: default; }

  .map-selection {
    position: absolute;
    left: 14px;
    bottom: 14px;
    z-index: 500;
    max-width: min(360px, calc(100% - 80px));
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 10px 10px 14px;
    border-radius: 16px;
    background: var(--color-bg-card);
    box-shadow: var(--shadow-md);
    animation: selIn 0.22s var(--ease-out) both;
  }
  @keyframes selIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  .sel-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  .sel-name { font-weight: 700; }
  .sel-meta { font-size: 0.821rem; color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
  .icon-close {
    flex-shrink: 0;
    width: 28px; height: 28px;
    display: grid; place-items: center;
    border: 0; border-radius: 9px;
    background: transparent; color: var(--color-text-muted);
    cursor: pointer;
  }
  .icon-close:hover { background: var(--color-bg-active); color: var(--color-text-primary); }

  .map-loading {
    position: absolute;
    top: 14px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 600;
    padding: 8px;
    border-radius: 999px;
    background: var(--color-bg-card);
    box-shadow: var(--shadow-sm);
    display: grid;
    place-items: center;
  }
  .map-empty {
    position: absolute;
    inset: 0;
    z-index: 550;
    display: grid;
    place-items: center;
    padding: 20px;
    background: color-mix(in srgb, var(--color-bg) 45%, transparent);
  }
  .empty-card {
    max-width: 380px;
    text-align: center;
    padding: 28px 26px;
    border-radius: var(--radius-xl);
    background: var(--color-bg-card);
    box-shadow: var(--shadow-md);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    color: var(--color-text-muted);
  }
  .empty-card h3 { color: var(--color-text-primary); font-size: 1.143rem; font-weight: 800; letter-spacing: -0.02em; }
  .empty-card p { font-size: 0.893rem; line-height: 1.5; }
  .empty-card code { font-size: 0.82em; padding: 1px 5px; border-radius: 6px; background: var(--color-bg-active); }

  /* ── Places panel ── */
  .places-panel {
    height: 620px;
    display: flex;
    flex-direction: column;
    padding: 20px;
    overflow: hidden;
  }
  .list-head { align-items: center; margin-bottom: 12px; }
  .place-list, .tx-list { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; min-height: 0; margin-right: -8px; padding-right: 4px; }
  .place-item {
    width: 100%;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 11px 10px;
    border: 0;
    border-radius: 14px;
    background: transparent;
    color: inherit;
    text-align: left;
    cursor: pointer;
    transition: background var(--transition);
  }
  .place-item:hover { background: var(--color-bg-hover); }
  .place-rank {
    flex-shrink: 0;
    width: 24px; height: 24px;
    display: grid; place-items: center;
    border-radius: 8px;
    background: var(--color-bg-active);
    color: var(--color-text-secondary);
    font-size: 0.75rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    margin-top: 1px;
  }
  .place-main { flex: 1; display: flex; flex-direction: column; gap: 6px; }
  .place-row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
  .place-name { font-weight: 650; }
  .place-total { font-weight: 700; font-variant-numeric: tabular-nums; flex-shrink: 0; }
  .place-bar { display: block; height: 5px; border-radius: 99px; background: var(--color-bg-active); overflow: hidden; }
  .place-bar span { display: block; height: 100%; border-radius: inherit; transition: width 0.5s var(--ease-out); }
  .place-sub { font-size: 0.786rem; color: var(--color-text-muted); }
  .place-skel { height: 58px; border-radius: 14px; margin-bottom: 8px; }
  .empty-list { padding: 12px 4px; font-size: 0.893rem; }

  .detail { display: flex; flex-direction: column; min-height: 0; flex: 1; animation: selIn 0.22s var(--ease-out) both; }
  .back-btn {
    align-self: flex-start;
    display: inline-flex; align-items: center; gap: 4px;
    border: 0; background: transparent;
    color: var(--color-accent);
    font-weight: 650; font-size: 0.857rem;
    padding: 4px 6px 4px 2px;
    margin: -4px 0 10px;
    cursor: pointer;
  }
  .back-btn:hover { text-decoration: underline; }
  .detail-head { display: flex; gap: 12px; align-items: flex-start; }
  .detail-avatar {
    flex-shrink: 0;
    width: 40px; height: 40px;
    display: grid; place-items: center;
    border-radius: 13px;
    color: var(--c);
    background: color-mix(in srgb, var(--c) 16%, transparent);
  }
  .detail-name { font-size: 1.286rem; font-weight: 800; letter-spacing: -0.025em; line-height: 1.2; }
  .detail-address { font-size: 0.857rem; color: var(--color-text-muted); margin-top: 3px; line-height: 1.4; }
  .detail-stats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 8px;
    margin-top: 16px;
  }
  .detail-stats div {
    background: var(--color-bg-elevated);
    border-radius: 14px;
    padding: 10px 12px;
    display: flex; flex-direction: column; gap: 2px;
    min-width: 0;
  }
  .detail-stats span { font-size: 0.75rem; font-weight: 600; color: var(--color-text-muted); }
  .detail-stats strong { font-size: 1rem; font-weight: 750; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .detail-dates { font-size: 0.821rem; color: var(--color-text-muted); margin-top: 10px; }
  .maps-btn { align-self: flex-start; margin-top: 12px; gap: 6px; text-decoration: none; }
  .panel-sub {
    margin: 18px 0 6px;
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-text-muted);
  }
  .tx-item {
    width: 100%;
    display: flex; align-items: center; gap: 10px;
    padding: 9px 8px;
    border: 0; border-radius: 12px;
    background: transparent; color: inherit;
    text-align: left; cursor: pointer;
    transition: background var(--transition);
  }
  .tx-item:hover { background: var(--color-bg-hover); }
  .tx-cat { width: 8px; height: 8px; border-radius: 50%; background: var(--c); flex-shrink: 0; }
  .tx-main { flex: 1; display: flex; flex-direction: column; gap: 1px; }
  .tx-desc { font-weight: 600; font-size: 0.929rem; }
  .tx-sub { font-size: 0.786rem; color: var(--color-text-muted); }
  .tx-amt { font-weight: 700; font-variant-numeric: tabular-nums; flex-shrink: 0; font-size: 0.929rem; }
  .tx-amt.income { color: var(--color-income); }

  .coverage-note { font-size: 0.857rem; color: var(--color-text-muted); margin-top: -8px; }
  .coverage-note a { color: var(--color-accent); font-weight: 600; }

  /* ── Leaflet theming ── */
  .map-card :global(.leaflet-container) { font: inherit; background: var(--color-bg-elevated); }
  .map-card :global(.leaflet-bar) { border: 0; box-shadow: var(--shadow-sm); border-radius: 12px; overflow: hidden; }
  .map-card :global(.leaflet-bar a) {
    width: 38px; height: 38px; line-height: 38px;
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    border-color: var(--color-border);
  }
  .map-card :global(.leaflet-bar a:hover) { background: var(--color-bg-hover); }
  .map-card :global(.leaflet-control-zoom) { margin: 0 14px 14px 0; }
  .map-card :global(.leaflet-control-attribution) {
    background: color-mix(in srgb, var(--color-bg-card) 80%, transparent);
    color: var(--color-text-muted);
    font-size: 10px;
    border-top-left-radius: 8px;
  }
  .map-card :global(.leaflet-control-attribution a) { color: var(--color-text-secondary); }
  .map-card :global(.leaflet-bottom.leaflet-right) { display: flex; flex-direction: column; align-items: flex-end; }
  .map-card :global(.place-marker) { cursor: pointer; transition: fill-opacity 0.2s ease; }
  .map-card :global(.map-tip) {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    border: 0;
    border-radius: 12px;
    box-shadow: var(--shadow-md);
    padding: 8px 12px;
  }
  .map-card :global(.map-tip::before) { border-top-color: var(--color-bg-card); }
  .map-card :global(.mt-name) { font-weight: 700; font-size: 0.893rem; }
  .map-card :global(.mt-meta) { font-size: 0.786rem; color: var(--color-text-muted); font-variant-numeric: tabular-nums; }

  /* ── Responsive ── */
  @media (max-width: 1100px) {
    .map-layout { grid-template-columns: minmax(0, 1fr) 320px; }
  }
  @media (max-width: 900px) {
    .map-layout { grid-template-columns: 1fr; }
    .map-card { height: 56vh; min-height: 340px; }
    .places-panel { height: auto; max-height: 560px; }
  }
  @media (max-width: 640px) {
    .map-page .page-header { flex-direction: column; align-items: stretch; }
    .map-page .page-actions { justify-content: flex-start; }
    .hero-facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 20px; }
    .hero-facts .wide dd { max-width: 100%; }
    .filter-select { flex: 1 1 calc(50% - 5px); min-width: 0; }
    .map-legend { right: 64px; }
    .legend-chip:nth-child(n + 4) { display: none; }
    .map-card { border-radius: var(--radius-xl); }
  }
</style>
