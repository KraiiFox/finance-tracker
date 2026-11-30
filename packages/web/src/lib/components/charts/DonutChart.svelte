<script lang="ts">
  import { formatCurrency } from '$lib/stores';

  interface Segment {
    label: string;
    value: number;
    color: string;
    percentage: number;
    count?: number;
  }

  interface Props {
    segments: Segment[];
    total: number;
    currency: string;
    title?: string;
    size?: number;
    strokeWidth?: number;
    onSelect?: (label: string) => void;
  }

  let {
    segments = [],
    total = 0,
    currency = 'USD',
    title = 'Total',
    size = 200,
    strokeWidth = 26,
    onSelect,
  }: Props = $props();

  let activeIndex = $state<number | null>(null);

  const radius = $derived((size - strokeWidth) / 2);
  const circumference = $derived(2 * Math.PI * radius);
  const center = $derived(size / 2);

  let slices = $derived.by(() => {
    let currentOffset = 0;
    return segments.map((seg, i) => {
      const pct = total > 0 ? seg.value / total : 0;
      const strokeDasharray = `${pct * circumference} ${circumference}`;
      const strokeDashoffset = -currentOffset * circumference;
      currentOffset += pct;
      return {
        ...seg,
        strokeDasharray,
        strokeDashoffset,
        index: i,
      };
    });
  });

  let hoveredSegment = $derived(activeIndex !== null ? segments[activeIndex] : null);
</script>

<div class="donut-chart-container">
  <div class="donut-svg-wrapper" style="width: {size}px; height: {size}px;">
    <svg width={size} height={size} viewBox="0 0 {size} {size}">
      <!-- Background Ring -->
      <circle
        cx={center}
        cy={center}
        r={radius}
        fill="none"
        stroke="color-mix(in srgb, var(--color-text-primary) 5%, transparent)"
        stroke-width={strokeWidth}
      />

      <!-- Segment Slices -->
      {#each slices as slice}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={slice.color || 'var(--color-accent)'}
          stroke-width={activeIndex === slice.index ? strokeWidth + 4 : strokeWidth}
          stroke-dasharray={slice.strokeDasharray}
          stroke-dashoffset={slice.strokeDashoffset}
          stroke-linecap="round"
          class="donut-segment"
          class:active={activeIndex === slice.index}
          onmouseenter={() => activeIndex = slice.index}
          onmouseleave={() => activeIndex = null}
          onclick={() => onSelect?.(slice.label)}
          role="button"
          tabindex="0"
          aria-label="{slice.label}: {slice.percentage}%"
        />
      {/each}
    </svg>

    <!-- Donut Center Label -->
    <div class="donut-center-info">
      {#if hoveredSegment}
        <span class="donut-center-label">{hoveredSegment.label}</span>
        <span class="donut-center-value font-semibold">{formatCurrency(hoveredSegment.value, currency)}</span>
        <span class="donut-center-sub">{hoveredSegment.percentage}% of total</span>
      {:else}
        <span class="donut-center-label">{title}</span>
        <span class="donut-center-value font-semibold">{formatCurrency(total, currency)}</span>
        <span class="donut-center-sub">{segments.length} items</span>
      {/if}
    </div>
  </div>

  <!-- Legend Grid -->
  <div class="donut-legend">
    {#each segments as seg, idx}
      <button
        type="button"
        class="legend-row"
        class:active={activeIndex === idx}
        onmouseenter={() => activeIndex = idx}
        onmouseleave={() => activeIndex = null}
        onclick={() => onSelect?.(seg.label)}
      >
        <div class="legend-left">
          <span class="legend-dot" style="background:{seg.color};"></span>
          <span class="legend-name truncate">{seg.label}</span>
        </div>
        <div class="legend-right">
          <span class="legend-val">{formatCurrency(seg.value, currency)}</span>
          <span class="legend-pct">{seg.percentage}%</span>
        </div>
      </button>
    {/each}
  </div>
</div>

<style>
  .donut-chart-container {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 20px;
    width: 100%;
  }

  .donut-svg-wrapper {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .donut-svg-wrapper svg {
    transform: rotate(-90deg);
    overflow: visible;
  }

  .donut-segment {
    transition: stroke-width 0.2s ease, opacity 0.2s ease, filter 0.2s ease;
    cursor: pointer;
  }

  .donut-segment:hover,
  .donut-segment.active {
    opacity: 1;
    filter: drop-shadow(0 0 6px currentColor);
  }

  .donut-center-info {
    position: absolute;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    pointer-events: none;
    padding: 10px;
  }

  .donut-center-label {
    font-size: 0.75rem;
    color: var(--color-text-muted, var(--color-text-secondary));
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .donut-center-value {
    font-size: 1.15rem;
    color: var(--color-text-primary, var(--color-text-primary));
    margin: 2px 0;
  }

  .donut-center-sub {
    font-size: 0.72rem;
    color: var(--color-accent, var(--color-accent));
  }

  .donut-legend {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
  }

  .legend-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 6px 10px;
    background: color-mix(in srgb, var(--color-text-primary) 2%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-text-primary) 5%, transparent);
    border-radius: 8px;
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
    text-align: left;
    color: inherit;
    font: inherit;
  }

  .legend-row:hover,
  .legend-row.active {
    background: color-mix(in srgb, var(--color-text-primary) 6%, transparent);
    border-color: color-mix(in srgb, var(--color-accent) 40%, transparent);
    transform: translateX(2px);
  }

  .legend-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  .legend-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .legend-name {
    font-size: 0.85rem;
    color: var(--color-text-primary, var(--color-text-primary));
  }

  .legend-right {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .legend-val {
    font-size: 0.85rem;
    font-weight: 600;
  }

  .legend-pct {
    font-size: 0.75rem;
    color: var(--color-text-muted, var(--color-text-secondary));
    min-width: 32px;
    text-align: right;
  }
</style>
