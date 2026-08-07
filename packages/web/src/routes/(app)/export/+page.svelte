<script lang="ts">
  import { api } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';

  let fromDate = $state('');
  let toDate = $state('');
  let exportingCsv = $state(false);
  let exportingJson = $state(false);

  async function exportCsv() {
    exportingCsv = true;
    try {
      await api.export.csv({ from: fromDate || undefined, to: toDate || undefined });
      toasts.success('CSV export started');
    } catch (err: unknown) {
      toasts.error('Export failed', err instanceof Error ? err.message : '');
    } finally { exportingCsv = false; }
  }

  async function exportJson() {
    exportingJson = true;
    try {
      await api.export.json({ from: fromDate || undefined, to: toDate || undefined });
      toasts.success('JSON export started');
    } catch (err: unknown) {
      toasts.error('Export failed', err instanceof Error ? err.message : '');
    } finally { exportingJson = false; }
  }
</script>

<svelte:head><title>Export — Finance Tracker</title></svelte:head>

<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Export Data</h1>
      <p>Download your financial data in various formats</p>
    </div>
  </div>

  <div class="card" style="max-width:600px;">
    <h3 style="margin-bottom:20px;">Export Transactions</h3>

    <div class="grid-2" style="margin-bottom:24px;">
      <div class="form-group">
        <label class="form-label">From Date (optional)</label>
        <input type="date" class="form-input" bind:value={fromDate} />
      </div>
      <div class="form-group">
        <label class="form-label">To Date (optional)</label>
        <input type="date" class="form-input" bind:value={toDate} />
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:12px;">
      <div class="export-option">
        <div class="export-info">
          <div class="export-icon" style="background:var(--color-income-subtle);color:var(--color-income);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>
          </div>
          <div>
            <div style="font-weight:600;">CSV Export</div>
            <div class="text-muted text-sm">Spreadsheet-compatible format. Works with Excel, Google Sheets.</div>
          </div>
        </div>
        <button class="btn btn-secondary" onclick={exportCsv} disabled={exportingCsv}>
          {#if exportingCsv}<LoadingSpinner size={14} />{:else}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          {/if}
          Export CSV
        </button>
      </div>

      <div class="export-option">
        <div class="export-info">
          <div class="export-icon" style="background:var(--color-info-subtle);color:var(--color-info);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
          </div>
          <div>
            <div style="font-weight:600;">JSON Export</div>
            <div class="text-muted text-sm">Machine-readable format. Ideal for IFTTT and automations.</div>
          </div>
        </div>
        <button class="btn btn-secondary" onclick={exportJson} disabled={exportingJson}>
          {#if exportingJson}<LoadingSpinner size={14} />{:else}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          {/if}
          Export JSON
        </button>
      </div>
    </div>
  </div>

  <div class="card" style="max-width:600px;">
    <h3 style="margin-bottom:12px;">REST API Integration</h3>
    <p class="text-sm" style="margin-bottom:16px;">Use the REST API for IFTTT automations and integrations. Create API keys in <a href="/settings" style="color:var(--color-accent);">Settings</a>.</p>
    <div class="api-endpoints">
      {#each [
        { method: 'GET', path: '/api/transactions', desc: 'List transactions' },
        { method: 'POST', path: '/api/transactions', desc: 'Create transaction' },
        { method: 'GET', path: '/api/analytics/summary', desc: 'Get financial summary' },
        { method: 'GET', path: '/api/export/json', desc: 'Export as JSON' },
        { method: 'GET', path: '/api/bills', desc: 'List recurring bills' },
      ] as ep}
        <div class="endpoint-row">
          <span class="method-badge method-{ep.method.toLowerCase()}">{ep.method}</span>
          <code class="font-mono text-sm" style="color:var(--color-text-secondary);">{ep.path}</code>
          <span class="text-muted text-sm">{ep.desc}</span>
        </div>
      {/each}
    </div>
    <p class="text-xs text-muted" style="margin-top:12px;">API docs: <a href="/api/docs" target="_blank" style="color:var(--color-accent);">localhost:3001/api/docs</a></p>
  </div>
</div>

<style>
  .export-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 16px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-bg-elevated);
  }
  .export-info { display: flex; align-items: center; gap: 14px; flex: 1; }
  .export-icon { width: 44px; height: 44px; border-radius: var(--radius); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .api-endpoints { display: flex; flex-direction: column; gap: 6px; }
  .endpoint-row { display: flex; align-items: center; gap: 12px; padding: 8px 10px; background: var(--color-bg-elevated); border-radius: var(--radius-sm); }
  .method-badge { padding: 2px 7px; border-radius: 4px; font-size: 0.714rem; font-weight: 600; font-family: monospace; }
  .method-get { background: var(--color-income-subtle); color: var(--color-income); }
  .method-post { background: var(--color-accent-subtle); color: var(--color-accent); }
</style>
