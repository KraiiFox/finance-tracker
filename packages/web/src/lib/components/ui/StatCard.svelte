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

  let displayValue = $state('0');
  let animating = $state(false);

  $effect(() => {
    if (!loading && value) {
      animating = true;
      displayValue = value;
      setTimeout(() => animating = false, 600);
    }
  });
</script>

<div class="stat-card" style={accent ? `border-color: ${accent}20;` : ''}>
  {#if accent}
    <div class="accent-line" style="background: {accent}"></div>
  {/if}
  <div class="stat-label">{label}</div>
  {#if loading}
    <div class="skeleton" style="height: 32px; width: 140px;"></div>
  {:else}
    <div class="stat-value" class:animating>{value}</div>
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
      {Math.abs(change).toFixed(1)}% {changeLabel ?? 'vs last period'}
    </div>
  {/if}
</div>

<style>
  .stat-card {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 20px;
    position: relative;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 10px;
    transition: border-color var(--transition), transform var(--transition);
  }
  .stat-card:hover { transform: translateY(-1px); border-color: var(--color-border-strong); }

  .accent-line {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 2px;
  }

  .stat-label {
    font-size: 0.786rem;
    font-weight: 500;
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }

  .stat-value {
    font-size: clamp(1.05rem, 4.5vw, 1.857rem);
    font-weight: 700;
    color: var(--color-text-primary);
    letter-spacing: -0.02em;
    line-height: 1.15;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .stat-value.animating {
    animation: countUp 0.5s ease;
  }

  @keyframes countUp {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .stat-change {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 0.786rem;
    font-weight: 500;
  }

  .stat-change.positive { color: var(--color-income); }
  .stat-change.negative { color: var(--color-expense); }
</style>
