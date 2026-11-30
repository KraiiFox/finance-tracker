<script lang="ts">
  import { formatCurrency } from '$lib/stores';

  interface TrendPoint {
    label: string;
    income: number;
    expenses: number;
    currency: string;
  }

  interface Props {
    data: TrendPoint[];
    height?: number;
  }

  let { data = [], height = 220 }: Props = $props();

  let activeIndex = $state<number | null>(null);

  const padding = { top: 20, right: 20, bottom: 30, left: 20 };
  const width = 600;

  let maxVal = $derived.by(() => {
    let max = 1;
    for (const d of data) {
      if (d.income > max) max = d.income;
      if (d.expenses > max) max = d.expenses;
    }
    return max * 1.1; // 10% padding on top
  });

  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  function getX(index: number): number {
    if (data.length <= 1) return width / 2;
    return padding.left + (index / (data.length - 1)) * chartWidth;
  }

  function getY(value: number): number {
    return padding.top + chartHeight - (value / maxVal) * chartHeight;
  }

  let incomePath = $derived.by(() => {
    if (data.length === 0) return '';
    return data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d.income)}`).join(' ');
  });

  let incomeArea = $derived.by(() => {
    if (data.length === 0) return '';
    const firstX = getX(0);
    const lastX = getX(data.length - 1);
    const bottomY = getY(0);
    return `${incomePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  });

  let expensePath = $derived.by(() => {
    if (data.length === 0) return '';
    return data.map((d, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(d.expenses)}`).join(' ');
  });

  let expenseArea = $derived.by(() => {
    if (data.length === 0) return '';
    const firstX = getX(0);
    const lastX = getX(data.length - 1);
    const bottomY = getY(0);
    return `${expensePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  });

  let activePoint = $derived(activeIndex !== null ? data[activeIndex] : null);
</script>

<div class="area-chart-container">
  <!-- Interactive Header Callout -->
  {#if activePoint}
    <div class="chart-tooltip-header">
      <span class="tooltip-period font-semibold">{activePoint.label}</span>
      <div class="tooltip-values">
        <span class="text-income font-medium">Income: {formatCurrency(activePoint.income, activePoint.currency)}</span>
        <span class="text-expense font-medium">Expenses: {formatCurrency(activePoint.expenses, activePoint.currency)}</span>
        <span class="text-accent font-semibold">Net: {formatCurrency(activePoint.income - activePoint.expenses, activePoint.currency)}</span>
      </div>
    </div>
  {:else}
    <div class="chart-tooltip-header text-muted text-xs">
      <span>Hover over points to inspect exact monthly cashflow trajectories</span>
    </div>
  {/if}

  <div class="svg-responsive-wrapper">
    <svg viewBox="0 0 {width} {height}" class="chart-svg" preserveAspectRatio="none">
      <defs>
        <linearGradient id="incomeAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--color-income)" stop-opacity="0.35" />
          <stop offset="100%" stop-color="var(--color-income)" stop-opacity="0.0" />
        </linearGradient>
        <linearGradient id="expenseAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--color-expense)" stop-opacity="0.35" />
          <stop offset="100%" stop-color="var(--color-expense)" stop-opacity="0.0" />
        </linearGradient>
      </defs>

      <!-- Horizontal Grid Lines -->
      {#each [0, 0.25, 0.5, 0.75, 1] as ratio}
        {@const y = getY(maxVal * ratio)}
        <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="color-mix(in srgb, var(--color-text-primary) 4%, transparent)" stroke-dasharray="3 3" />
      {/each}

      <!-- Income Filled Area & Line -->
      <path d={incomeArea} fill="url(#incomeAreaGrad)" />
      <path d={incomePath} fill="none" stroke="var(--color-income)" stroke-width="2.5" stroke-linejoin="round" />

      <!-- Expense Filled Area & Line -->
      <path d={expenseArea} fill="url(#expenseAreaGrad)" />
      <path d={expensePath} fill="none" stroke="var(--color-expense)" stroke-width="2.5" stroke-linejoin="round" />

      <!-- Hover Data Points & Vertical Guide Line -->
      {#if activeIndex !== null}
        {@const x = getX(activeIndex)}
        <line x1={x} y1={padding.top} x2={x} y2={height - padding.bottom} stroke="color-mix(in srgb, var(--color-text-primary) 25%, transparent)" stroke-dasharray="2 2" />
      {/if}

      {#each data as d, i}
        {@const cx = getX(i)}
        {@const cyInc = getY(d.income)}
        {@const cyExp = getY(d.expenses)}

        <!-- Interactive Invisible Column Touch Target -->
        <rect
          x={cx - (chartWidth / Math.max(1, data.length)) / 2}
          y={padding.top}
          width={chartWidth / Math.max(1, data.length)}
          height={chartHeight}
          fill="transparent"
          class="column-hitbox"
          onmouseenter={() => activeIndex = i}
          onmouseleave={() => activeIndex = null}
        />

        <!-- Income Circle Dot -->
        <circle
          cx={cx}
          cy={cyInc}
          r={activeIndex === i ? 6 : 4}
          fill="var(--color-income)"
          style:stroke="var(--color-bg-card)"
          stroke-width="2"
        />

        <!-- Expense Circle Dot -->
        <circle
          cx={cx}
          cy={cyExp}
          r={activeIndex === i ? 6 : 4}
          fill="var(--color-expense)"
          style:stroke="var(--color-bg-card)"
          stroke-width="2"
        />
      {/each}

      <!-- X-Axis Labels -->
      {#each data as d, i}
        <text
          x={getX(i)}
          y={height - 8}
          text-anchor="middle"
          fill="color-mix(in srgb, var(--color-text-primary) 45%, transparent)"
          font-size="11"
        >
          {d.label}
        </text>
      {/each}
    </svg>
  </div>
</div>

<style>
  .area-chart-container {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
  }

  .chart-tooltip-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 24px;
    padding: 6px 12px;
    background: color-mix(in srgb, var(--color-text-primary) 3%, transparent);
    border-radius: 6px;
    border: 1px solid color-mix(in srgb, var(--color-text-primary) 5%, transparent);
  }

  .tooltip-values {
    display: flex;
    gap: 12px;
    font-size: 0.8rem;
  }

  .svg-responsive-wrapper {
    width: 100%;
    overflow: hidden;
  }

  .chart-svg {
    width: 100%;
    height: auto;
    display: block;
  }

  .column-hitbox {
    cursor: pointer;
  }

  .text-income { color: var(--color-income); }
  .text-expense { color: var(--color-expense); }
  .text-accent { color: var(--color-accent); }
</style>
