<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { api } from '$lib/api/client';
  import { auth } from '$lib/stores';

  interface RequestStats {
    serverUptimeMs: number;
    totals: number;
    currentWindow: {
      at: number;
      total: number;
      byRoute: Record<string, number>;
      byStatus: Record<string, number>;
      avgMs: number;
      slowestMs: number;
    };
    recent: Array<{ ts: number; method: string; route: string; status: number; ms: number; user: string }>;
    history: Array<{ at: number; total: number; byStatus: Record<string, number>; avgMs: number }>;
  }

  let stats: RequestStats | null = $state(null);
  let error = $state('');
  let loading = $state(true);

  async function load(showLoading = false) {
    if (showLoading) loading = true;
    try {
      error = '';
      stats = await api.get<RequestStats>('/requests');
    } catch (e) {
      error = e instanceof Error ? e.message : 'Failed to load request stats';
    } finally {
      loading = false;
    }
  }

  let timer: ReturnType<typeof setInterval> | undefined;
  onMount(() => {
    if ($auth.user?.role !== 'admin') {
      goto('/dashboard');
      return;
    }
    load(true);
    timer = setInterval(() => load(), 5000);
  });
  onDestroy(() => clearInterval(timer));

  const fmtTime = (ts: number) =>
    new Date(ts).toLocaleTimeString([], { hour12: false });
  const fmtDur = (ms: number) => (ms < 1000 ? `${ms.toFixed(0)}ms` : `${(ms / 1000).toFixed(1)}s`);
  const fmtUptime = (ms: number) => {
    const s = Math.floor(ms / 1000);
    return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`;
  };

  let routeRows = $derived.by(() =>
    stats?.currentWindow.byRoute
      ? Object.entries(stats.currentWindow.byRoute).sort((a, b) => b[1] - a[1])
      : []
  );
</script>

<div class="page">
  <div class="page-header">
    <div>
      <h1>Requests</h1>
      <p class="page-subtitle">Live API request monitor (updates every 5s)</p>
    </div>
    <button class="btn btn-outline" onclick={() => load(true)} disabled={loading}>
      {loading ? 'Loading…' : 'Refresh'}
    </button>
  </div>

  {#if error}
    <div class="alert" style="margin-bottom:16px;">{error} — make sure you're logged in.</div>
  {/if}

  {#if stats}
    <div class="stats-grid">
      <div class="card stat-card">
        <div class="stat-label">Total requests</div>
        <div class="stat-value">{stats.totals}</div>
        <div class="stat-sub">since server boot</div>
      </div>
      <div class="card stat-card">
        <div class="stat-label">Current minute</div>
        <div class="stat-value">{stats.currentWindow.total}</div>
        <div class="stat-sub">last 60s</div>
      </div>
      <div class="card stat-card">
        <div class="stat-label">Avg / slowest</div>
        <div class="stat-value">{fmtDur(stats.currentWindow.avgMs)}</div>
        <div class="stat-sub">slowest {fmtDur(stats.currentWindow.slowestMs)}</div>
      </div>
      <div class="card stat-card">
        <div class="stat-label">Uptime</div>
        <div class="stat-value">{fmtUptime(stats.serverUptimeMs)}</div>
        <div class="stat-sub">server running</div>
      </div>
    </div>

    <div class="card" style="margin-top:20px;">
      <div class="card-header">
        <h2 class="card-title">This minute by route</h2>
        <span class="status-tag">status: {Object.entries(stats.currentWindow.byStatus).map(([k, v]) => `${k}×${v}`).join(', ') || '—'}</span>
      </div>
      <table class="table">
        <thead>
          <tr><th>Endpoint</th><th style="text-align:right">Count</th></tr>
        </thead>
        <tbody>
          {#each routeRows as [route, count]}
            <tr>
              <td><code class="mono">{route}</code></td>
              <td style="text-align:right">{count}</td>
            </tr>
          {:else}
            <tr><td colspan="2">No requests in the current minute yet.</td></tr>
          {/each}
        </tbody>
      </table>
    </div>

    <div class="card" style="margin-top:20px;">
      <div class="card-header">
        <h2 class="card-title">Recent requests</h2>
      </div>
      <table class="table">
        <thead>
          <tr><th>Time</th><th>Method</th><th>Endpoint</th><th>Status</th><th style="text-align:right">Time</th><th>User</th></tr>
        </thead>
        <tbody>
          {#each stats.recent.slice().reverse() as r}
            <tr>
              <td>{fmtTime(r.ts)}</td>
              <td><span class={r.method === 'GET' ? 'tag' : 'tag tag-alt'}>{r.method}</span></td>
              <td><code class="mono">{r.route}</code></td>
              <td class:bad={r.status >= 400}>{r.status}</td>
              <td style="text-align:right">{fmtDur(r.ms)}</td>
              <td>{r.user}</td>
            </tr>
          {:else}
            <tr><td colspan="6">No requests yet.</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else if !error}
    <div class="loading"><span class="spinner"></span></div>
  {/if}
</div>

<style>
  .page-subtitle { color: var(--color-text-muted); font-size: 13px; margin-top: 2px; }
  .stats-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 14px;
  }
  .stat-card { display: flex; flex-direction: column; }
  .stat-label { font-size: 12px; color: var(--color-text-muted); text-transform: uppercase; letter-spacing: 0.5px; }
  .stat-value { font-size: 28px; font-weight: 700; margin: 6px 0 2px; }
  .stat-sub { font-size: 12px; color: var(--color-text-muted); }
  .card-title { font-size: 15px; margin: 0; }
  .mono { font-family: var(--font-mono, monospace); font-size: 12px; }
  .tag { font-size: 11px; padding: 2px 6px; border-radius: 6px; background: var(--color-accent-subtle); color: var(--color-accent); }
  .tag-alt { background: var(--color-warning-subtle); color: var(--color-warning); }
  .bad { color: var(--color-expense); font-weight: 600; }
  .status-tag { font-size: 12px; color: var(--color-text-muted); }
  .loading { display: flex; justify-content: center; padding: 60px 0; }
</style>