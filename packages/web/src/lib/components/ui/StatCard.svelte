<script lang="ts">
  interface Props {
    label: string;
    value: string;
    change?: number;
    changeLabel?: string;
    accent?: string;
    loading?: boolean;
  }
  let { label, value, change, changeLabel, accent, loading = false }: Props = $props();
</script>

<div class="stat-card">
  <div class="stat-label">
    {#if accent}<span class="stat-dot" style="background: {accent}"></span>{/if}
    {label}
  </div>
  {#if loading}
    <div class="skeleton" style="height: 28px; width: 60%;"></div>
  {:else}
    {#key value}
      <div class="stat-value value-in">{value}</div>
    {/key}
  {/if}
  {#if change !== undefined && !loading}
    <div class="stat-change" class:positive={change >= 0} class:negative={change < 0}>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        {#if change >= 0}
          <polyline points="18 15 12 9 6 15" />
        {:else}
          <polyline points="6 9 12 15 18 9" />
        {/if}
      </svg>
      {Math.abs(change).toFixed(1)}% <span class="change-label">{changeLabel ?? 'vs last period'}</span>
    </div>
  {/if}
</div>

<style>
  .stat-label {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 0.821rem;
    font-weight: 500;
    color: var(--color-text-secondary);
  }
  .stat-dot { width: 7px; height: 7px; border-radius: 2px; flex-shrink: 0; }

  .stat-value {
    font-size: clamp(1.1rem, 4.5vw, 1.643rem);
    font-weight: 600;
    color: var(--color-text-primary);
    letter-spacing: -0.025em;
    line-height: 1.15;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    font-variant-numeric: tabular-nums;
  }

  .stat-change { display: flex; align-items: center; gap: 4px; font-size: 0.786rem; font-weight: 500; }
  .stat-change.positive { color: var(--color-income); }
  .stat-change.negative { color: var(--color-expense); }
  .change-label { color: var(--color-text-muted); font-weight: 400; }
</style>
