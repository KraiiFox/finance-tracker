<script lang="ts">
  const css = (v: string) => typeof document === 'undefined' ? '#888' : getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  import { sankey, sankeyLinkHorizontal } from 'd3-sankey';
  import { fade } from 'svelte/transition';
  import { formatCurrency } from '$lib/stores';
  import type { SankeyData, SankeyNode } from '$lib/api/client';

  let { data }: { data: SankeyData } = $props();

  // Selected category for in-diagram itemized transaction expansion
  let selectedCategory = $state<string | null>(null);

  // Hover states for focus & tooltip
  let hoveredNodeId = $state<string | null>(null);
  let hoveredLinkKey = $state<string | null>(null);
  let tooltip = $state<{
    title: string;
    subTitle?: string;
    amount: number;
    percentage?: number;
    color: string;
    x: number;
    y: number;
  } | null>(null);

  let wrapperRef = $state<HTMLDivElement | null>(null);
  let svgRef = $state<SVGSVGElement | null>(null);

  // Layout Dimensions & Margins
  const width = 960;
  let margin = $derived(selectedCategory
    ? { top: 24, right: 240, bottom: 24, left: 190 }
    : { top: 24, right: 180, bottom: 24, left: 160 }
  );

  // Dynamic height based on view mode and node count
  let height = $derived.by(() => {
    if (!data) return 360;
    if (selectedCategory) {
      const cat = data.destinations.find(d => d.name === selectedCategory);
      const itemCount = cat?.items?.length || 1;
      return Math.max(260, itemCount * 46 + margin.top + margin.bottom);
    } else {
      const sourceCount = data.sources.length || 1;
      const destCount = data.destinations.length || 1;
      const maxNodes = Math.max(sourceCount, destCount, 3);
      return Math.max(340, maxNodes * 46 + margin.top + margin.bottom);
    }
  });

  // Compute d3-sankey layout
  let sankeyGraph = $derived.by(() => {
    if (!data || (!data.sources.length && !data.destinations.length)) return null;

    interface NodeItem {
      id: string;
      name: string;
      color: string;
      amount: number;
      type: 'source' | 'pool' | 'category' | 'transaction';
      percentage?: number;
      subText?: string;
    }

    interface LinkItem {
      source: number;
      target: number;
      value: number;
      color: string;
      name: string;
      key: string;
    }

    const nodes: NodeItem[] = [];
    const links: LinkItem[] = [];

    if (!selectedCategory) {
      // -------------------------------------------------------------------
      // MODE A: Full Cash Flow Overview (Income Sources -> Pool -> Categories)
      // -------------------------------------------------------------------
      data.sources.forEach((s, idx) => {
        nodes.push({
          id: `src-${idx}`,
          name: s.name,
          color: s.color || css('--color-income'),
          amount: s.amount,
          type: 'source',
          percentage: s.percentage,
        });
      });

      const poolIndex = nodes.length;
      nodes.push({
        id: 'pool',
        name: 'Total Income',
        color: css('--color-accent'),
        amount: data.totalIncome,
        type: 'pool',
        percentage: 100,
      });

      data.sources.forEach((s, idx) => {
        if (s.amount > 0) {
          links.push({
            source: idx,
            target: poolIndex,
            value: s.amount,
            color: s.color || css('--color-income'),
            name: `${s.name} → Total Income`,
            key: `src-${idx}-pool`,
          });
        }
      });

      const destOffset = nodes.length;
      data.destinations.forEach((d, idx) => {
        nodes.push({
          id: `dst-${idx}`,
          name: d.name,
          color: d.color || css('--color-expense'),
          amount: d.amount,
          type: 'category',
          percentage: d.percentage,
        });

        if (d.amount > 0) {
          links.push({
            source: poolIndex,
            target: destOffset + idx,
            value: d.amount,
            color: d.color || css('--color-expense'),
            name: `Total Income → ${d.name}`,
            key: `pool-dst-${idx}`,
          });
        }
      });
    } else {
      // -------------------------------------------------------------------
      // MODE B: Focused Category Drill-Down (Category -> Itemized Transactions ONLY)
      // -------------------------------------------------------------------
      const targetCat = data.destinations.find(d => d.name === selectedCategory);
      if (targetCat) {
        // Column 0: Selected Category Node ONLY
        const catIdx = 0;
        nodes.push({
          id: `cat-${targetCat.name}`,
          name: targetCat.name,
          color: targetCat.color || css('--color-expense'),
          amount: targetCat.amount,
          type: 'category',
          percentage: targetCat.percentage,
          subText: `${targetCat.items?.length || 0} transactions`,
        });

        // Column 1: Itemized Transactions
        if (targetCat.items && targetCat.items.length > 0) {
          targetCat.items.forEach((tx, idx) => {
            if (tx.amount > 0) {
              const txDesc = tx.description || 'Transaction';
              const txIndex = nodes.length;
              nodes.push({
                id: `tx-${tx.id}`,
                name: txDesc,
                color: targetCat.color || css('--color-expense'),
                amount: tx.amount,
                type: 'transaction',
                percentage: targetCat.amount > 0 ? Math.round((tx.amount / targetCat.amount) * 100) : 0,
                subText: tx.date,
              });

              links.push({
                source: catIdx,
                target: txIndex,
                value: tx.amount,
                color: targetCat.color || css('--color-expense'),
                name: `${targetCat.name} → ${txDesc}`,
                key: `cat-tx-${tx.id}`,
              });
            }
          });
        }
      }
    }

    if (links.length === 0) return null;

    const layout = sankey<any, any>()
      .nodeWidth(14)
      .nodePadding(22)
      .extent([
        [margin.left, margin.top],
        [width - margin.right, height - margin.bottom],
      ]);

    try {
      const graph = layout({
        nodes: nodes.map(d => ({ ...d })),
        links: links.map(d => ({ ...d })),
      });

      adjustLabelPositions(graph.nodes, margin.top, height - margin.bottom);
      return graph;
    } catch (e) {
      console.error('d3-sankey layout error:', e);
      return null;
    }
  });

  // Vertical anti-collision label positioner
  function adjustLabelPositions(nodes: any[], minY: number, maxY: number) {
    const columns: Record<number, any[]> = {};
    nodes.forEach(n => {
      const colKey = Math.round(n.x0);
      if (!columns[colKey]) columns[colKey] = [];
      columns[colKey].push(n);
    });

    Object.values(columns).forEach(colNodes => {
      colNodes.sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
      const minGap = 24;

      for (let i = 0; i < colNodes.length; i++) {
        const n = colNodes[i];
        n.labelY = (n.y0 + n.y1) / 2;
      }

      for (let i = 1; i < colNodes.length; i++) {
        if (colNodes[i].labelY < colNodes[i - 1].labelY + minGap) {
          colNodes[i].labelY = colNodes[i - 1].labelY + minGap;
        }
      }

      if (colNodes.length > 0 && colNodes[colNodes.length - 1].labelY > maxY) {
        colNodes[colNodes.length - 1].labelY = maxY;
        for (let i = colNodes.length - 2; i >= 0; i--) {
          if (colNodes[i].labelY > colNodes[i + 1].labelY - minGap) {
            colNodes[i].labelY = colNodes[i + 1].labelY - minGap;
          }
        }
      }
    });
  }

  const pathGenerator = sankeyLinkHorizontal();

  // Highlight logic
  function isLinkActive(link: any): boolean {
    if (!hoveredNodeId && !hoveredLinkKey) return false;
    if (hoveredLinkKey && link.key === hoveredLinkKey) return true;
    if (hoveredNodeId) {
      return link.source.id === hoveredNodeId || link.target.id === hoveredNodeId;
    }
    return false;
  }

  function isLinkDimmed(link: any): boolean {
    if (!hoveredNodeId && !hoveredLinkKey) return false;
    return !isLinkActive(link);
  }

  function isNodeActive(node: any): boolean {
    if (!hoveredNodeId && !hoveredLinkKey) return false;
    if (hoveredNodeId && node.id === hoveredNodeId) return true;
    if (hoveredLinkKey && sankeyGraph) {
      const activeLink = sankeyGraph.links.find((l: any) => l.key === hoveredLinkKey);
      if (activeLink) {
        return node.id === activeLink.source.id || node.id === activeLink.target.id;
      }
    }
    if (hoveredNodeId && sankeyGraph) {
      return sankeyGraph.links.some((l: any) =>
        (l.source.id === hoveredNodeId && l.target.id === node.id) ||
        (l.target.id === hoveredNodeId && l.source.id === node.id)
      );
    }
    return false;
  }

  function isNodeDimmed(node: any): boolean {
    if (!hoveredNodeId && !hoveredLinkKey) return false;
    return !isNodeActive(node);
  }

  function handleMouseMove(e: MouseEvent) {
    if (!wrapperRef || !tooltip) return;
    const rect = wrapperRef.getBoundingClientRect();
    tooltip = {
      ...tooltip,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function exportPNG() {
    if (!svgRef) return;

    const clone = svgRef.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', `${width * 2}`);
    clone.setAttribute('height', `${height * 2}`);

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = `
      text { font-family: Inter, -apple-system, sans-serif; }
      .lbl-title { fill: ${css('--color-text-primary')}; font-size: 11px; font-weight: 500; }
      .lbl-val { fill: ${css('--color-text-secondary')}; font-size: 10px; font-variant-numeric: tabular-nums; }
      .lbl-pool { fill: ${css('--color-accent')}; font-size: 12px; font-weight: 600; }
    `;
    defs.appendChild(style);
    clone.insertBefore(defs, clone.firstChild);

    const xml = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = css('--color-bg-card');
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const a = document.createElement('a');
        a.download = `cashflow-${selectedCategory ? selectedCategory.toLowerCase().replace(/\s+/g, '-') : 'sankey'}-${new Date().toISOString().slice(0, 10)}.png`;
        a.href = canvas.toDataURL('image/png');
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }
</script>

<div class="sankey-root" bind:this={wrapperRef} onmousemove={handleMouseMove} role="region" aria-label="Cash flow Sankey diagram">
  <!-- Minimal Top Toolbar -->
  <div class="sankey-toolbar">
    <div class="toolbar-left">
      {#if selectedCategory}
        <button
          type="button"
          class="btn-link animate-fade-in"
          onclick={() => selectedCategory = null}
        >
          ← Back to All Categories
        </button>
        <span class="active-badge animate-slide-in">Category: {selectedCategory}</span>
      {:else}
        <span class="hint-text">Click any expense category to inspect individual transactions</span>
      {/if}
    </div>

    <button type="button" class="btn-export" onclick={exportPNG} title="Export image PNG">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
      Export PNG
    </button>
  </div>

  <!-- Main SVG Canvas with Smooth View State Transition -->
  {#if sankeyGraph}
    <div class="svg-container" transition:fade={{ duration: 220 }}>
      {#key selectedCategory}
        <svg
          bind:this={svgRef}
          viewBox="0 0 {width} {height}"
          class="sankey-svg animate-fade-in"
        >
          <!-- Flow Links -->
          <g class="links">
            {#each sankeyGraph.links as link, idx}
              {@const active = isLinkActive(link)}
              {@const dimmed = isLinkDimmed(link)}
              <path
                d={pathGenerator(link) || ''}
                fill="none"
                stroke={link.color}
                stroke-width={Math.max(2, link.width)}
                stroke-opacity={active ? 0.85 : dimmed ? 0.08 : 0.38}
                class="sankey-link"
                style="animation-delay: {idx * 30}ms;"
                role="img"
                aria-label={`Flow: ${link.name}`}
                onmouseenter={(e) => {
                  hoveredLinkKey = link.key;
                  const rect = wrapperRef?.getBoundingClientRect() || { left: 0, top: 0 };
                  tooltip = {
                    title: link.name,
                    amount: link.value,
                    color: link.color,
                    percentage: data?.totalIncome ? Math.round((link.value / data.totalIncome) * 100) : undefined,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                  };
                }}
                onmouseleave={() => {
                  hoveredLinkKey = null;
                  tooltip = null;
                }}
              />
            {/each}
          </g>

          <!-- Nodes & Labels -->
          <g class="nodes">
            {#each sankeyGraph.nodes as node, idx}
              {@const active = isNodeActive(node)}
              {@const dimmed = isNodeDimmed(node)}
              {@const labelY = node.labelY ?? (node.y0 + node.y1) / 2}

              <g
                class="sankey-node"
                class:is-clickable={node.type === 'category' && !selectedCategory}
                class:is-dimmed={dimmed}
                class:is-active={active}
                style="animation-delay: {idx * 40}ms;"
                role="button"
                tabindex={node.type === 'category' && !selectedCategory ? 0 : -1}
                aria-label={node.name}
                onmouseenter={(e) => {
                  hoveredNodeId = node.id;
                  const rect = wrapperRef?.getBoundingClientRect() || { left: 0, top: 0 };
                  tooltip = {
                    title: node.name,
                    subTitle: node.type === 'category' && !selectedCategory ? 'Click to inspect transactions' : undefined,
                    amount: node.value || node.amount,
                    color: node.color,
                    percentage: node.percentage,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                  };
                }}
                onmouseleave={() => {
                  hoveredNodeId = null;
                  tooltip = null;
                }}
                onclick={() => {
                  if (node.type === 'category' && !selectedCategory) {
                    selectedCategory = node.name;
                  }
                }}
                onkeydown={(e) => {
                  if (node.type === 'category' && !selectedCategory && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    selectedCategory = node.name;
                  }
                }}
              >
                <!-- Node Rect -->
                <rect
                  x={node.x0}
                  y={node.y0}
                  width={Math.max(4, node.x1 - node.x0)}
                  height={Math.max(4, node.y1 - node.y0)}
                  fill={node.color}
                  rx="3"
                  class="node-bar"
                />

                <!-- Text Labels -->
                {#if node.type === 'source' || (selectedCategory && node.type === 'category')}
                  <text
                    x={node.x0 - 10}
                    y={labelY - 5}
                    text-anchor="end"
                    dominant-baseline="middle"
                    class="lbl-title"
                  >
                    {node.name.length > 22 ? node.name.slice(0, 20) + '…' : node.name}
                  </text>
                  <text
                    x={node.x0 - 10}
                    y={labelY + 9}
                    text-anchor="end"
                    dominant-baseline="middle"
                    class="lbl-val font-mono"
                  >
                    {formatCurrency(node.value || node.amount)}
                    {#if node.subText}
                      <tspan fill="var(--color-text-muted)" dx="4">({node.subText})</tspan>
                    {/if}
                  </text>

                {:else if node.type === 'category' || node.type === 'transaction'}
                  <text
                    x={node.x1 + 10}
                    y={labelY - 5}
                    text-anchor="start"
                    dominant-baseline="middle"
                    class="lbl-title"
                  >
                    {node.name.length > 26 ? node.name.slice(0, 24) + '…' : node.name}
                    {node.type === 'category' ? ' 🔍' : ''}
                  </text>
                  <text
                    x={node.x1 + 10}
                    y={labelY + 9}
                    text-anchor="start"
                    dominant-baseline="middle"
                    class="lbl-val font-mono"
                  >
                    {formatCurrency(node.value || node.amount)}
                    {#if node.percentage !== undefined}
                      <tspan fill="var(--color-text-muted)" dx="4">({node.percentage}%)</tspan>
                    {/if}
                    {#if node.subText}
                      <tspan fill="var(--color-text-muted)" dx="6">{node.subText}</tspan>
                    {/if}
                  </text>

                {:else}
                  <!-- Total Income Central Pool -->
                  <text
                    x={(node.x0 + node.x1) / 2}
                    y={node.y0 - 12}
                    text-anchor="middle"
                    class="lbl-pool"
                  >
                    {node.name}
                  </text>
                  <text
                    x={(node.x0 + node.x1) / 2}
                    y={node.y1 + 14}
                    text-anchor="middle"
                    class="lbl-val font-mono"
                    style="font-weight: 600;"
                  >
                    {formatCurrency(node.value || node.amount)}
                  </text>
                {/if}
              </g>
            {/each}
          </g>
        </svg>
      {/key}
    </div>
  {:else}
    <div class="empty-state">
      <p class="text-muted text-xs">No flow data available for selected period.</p>
    </div>
  {/if}

  <!-- Chart.js Styled Floating Tooltip -->
  {#if tooltip}
    <div
      class="chart-tooltip animate-scale-in"
      style="left: {tooltip.x + 14}px; top: {tooltip.y - 10}px;"
    >
      <div class="tooltip-row">
        <span class="tooltip-dot" style="background: {tooltip.color};"></span>
        <span class="tooltip-title">{tooltip.title}</span>
      </div>
      <div class="tooltip-value font-mono">
        {formatCurrency(tooltip.amount)}
        {#if tooltip.percentage !== undefined}
          <span class="tooltip-pct">({tooltip.percentage}%)</span>
        {/if}
      </div>
      {#if tooltip.subTitle}
        <div class="tooltip-sub">{tooltip.subTitle}</div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .sankey-root {
    position: relative;
    width: 100%;
    padding: 4px 0 12px;
  }

  .sankey-toolbar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
    padding: 0 2px;
  }

  .toolbar-left {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .hint-text {
    font-size: 0.786rem;
    color: var(--color-text-muted);
  }

  .active-badge {
    font-size: 0.786rem;
    font-weight: 600;
    color: var(--color-accent);
    padding: 2px 8px;
    border-radius: var(--radius-full);
    background: var(--color-accent-subtle);
  }

  .btn-link {
    font-size: 0.786rem;
    font-weight: 500;
    color: var(--color-text-secondary);
    transition: color var(--transition);
  }
  .btn-link:hover {
    color: var(--color-text-primary);
  }

  .btn-export {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--color-border);
    background: var(--color-bg-elevated);
    color: var(--color-text-secondary);
    font-size: 0.75rem;
    font-weight: 500;
    transition: var(--transition);
  }
  .btn-export:hover {
    color: var(--color-text-primary);
    border-color: var(--color-border-strong);
    background: var(--color-bg-hover);
  }

  .svg-container {
    width: 100%;
    overflow-x: auto;
  }

  .sankey-svg {
    width: 100%;
    height: auto;
    display: block;
    overflow: visible;
  }

  /* Links */
  .sankey-link {
    transition: stroke-opacity var(--transition), stroke-width var(--transition);
    cursor: pointer;
    animation: fadeIn 0.3s ease both;
  }
  .sankey-link:hover {
    stroke-opacity: 0.85 !important;
  }

  .svg-container {
    width: 100%;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
    padding-bottom: 8px;
  }
  .sankey-svg {
    min-width: 680px;
    width: 100%;
    height: auto;
  }

  /* Nodes */
  .sankey-node {
    transition: opacity var(--transition), transform var(--transition);
    animation: fadeIn 0.35s ease both;
  }
  .sankey-node.is-clickable {
    cursor: pointer;
  }
  .sankey-node.is-dimmed {
    opacity: 0.2;
  }

  .node-bar {
    transition: filter var(--transition), opacity var(--transition);
  }
  .sankey-node.is-clickable:hover .node-bar {
    filter: brightness(1.3);
  }

  /* SVG Labels */
  .lbl-title {
    font-size: 0.821rem;
    font-weight: 500;
    fill: var(--color-text-primary);
  }

  .lbl-val {
    font-size: 0.72rem;
    fill: var(--color-text-muted);
  }

  .lbl-pool {
    font-size: 0.84rem;
    font-weight: 600;
    fill: var(--color-accent);
  }

  /* Tooltip (matches Chart.js site tooltips) */
  .chart-tooltip {
    position: absolute;
    pointer-events: none;
    z-index: 50;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-sm);
    padding: 8px 12px;
    box-shadow: var(--shadow-lg);
    display: flex;
    flex-direction: column;
    gap: 4px;
    animation: scaleIn 0.15s ease;
  }

  .tooltip-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .tooltip-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
  }

  .tooltip-title {
    font-size: 0.786rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  .tooltip-value {
    font-size: 0.84rem;
    font-weight: 700;
    color: var(--color-text-primary);
  }

  .tooltip-pct {
    font-size: 0.75rem;
    font-weight: 400;
    color: var(--color-text-secondary);
    margin-left: 4px;
  }

  .tooltip-sub {
    font-size: 0.72rem;
    color: var(--color-text-secondary);
    margin-top: 2px;
  }

  .empty-state {
    padding: 40px;
    text-align: center;
  }
</style>
