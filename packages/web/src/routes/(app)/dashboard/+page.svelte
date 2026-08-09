<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { AnalyticsSummary, TrendData, SpendingByCategoryResponse, Transaction, Insight, RecurringBill, SankeyData } from '$lib/api/client';
  import { toasts, formatCurrency, formatAmountWithConversion, selectedPeriod, settings, autoConvert, activeTargetCurrency } from '$lib/stores';
  import StatCard from '$lib/components/ui/StatCard.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import Chart from '$lib/components/charts/Chart.svelte';
  import SankeyDiagram from '$lib/components/charts/SankeyDiagram.svelte';
  import SegmentedControl from '$lib/components/ui/SegmentedControl.svelte';

  let loading = $state(true);
  let mounted = $state(false);
  let summary = $state<AnalyticsSummary | null>(null);
  let trends = $state<TrendData[]>([]);
  let categoryData = $state<SpendingByCategoryResponse | null>(null);
  let sankeyData = $state<SankeyData | null>(null);
  let recentTx = $state<Transaction[]>([]);
  let insights = $state<Insight[]>([]);
  let upcomingBills = $state<RecurringBill[]>([]);

  async function load() {
    loading = true;
    try {
      const [s, t, cat, snk, txRes, ins, bills] = await Promise.all([
        api.analytics.summary($selectedPeriod),
        api.analytics.trends(6),
        api.analytics.spendingByCategory({ period: $selectedPeriod }),
        api.analytics.sankey($selectedPeriod),
        api.transactions.list({ limit: '10' }),
        api.analytics.insights(),
        api.bills.list(),
      ]);
      summary = s;
      trends = t;
      categoryData = cat;
      sankeyData = snk;
      recentTx = txRes.data;
      insights = ins;
      const today = new Date().toISOString().slice(0, 10);
      const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
      upcomingBills = bills.filter(b => b.isActive && b.nextDueDate >= today && b.nextDueDate <= nextWeek);
    } catch (err: unknown) {
      toasts.error('Failed to load dashboard', err instanceof Error ? err.message : '');
    } finally {
      loading = false;
    }
  }

  onMount(() => { mounted = true; load(); });
  // Guard with `mounted` so this only fires on period *changes* after the initial mount,
  // not on first render (which would cause a redundant double load).
  $effect(() => { if (mounted) { $selectedPeriod; load(); } });

  // Chart data
  let trendChartData = $derived.by(() => {
    $autoConvert; $activeTargetCurrency;
    return {
      labels: trends.map(t => t.label),
      datasets: [
        {
          label: 'Income',
          data: trends.map(t => formatAmountWithConversion(t.income, t.currency || summary?.currency || $settings?.currency || 'USD').amount),
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.08)',
          fill: true,
          tension: 0.4,
          pointRadius: 4,
          pointBackgroundColor: '#10B981',
        },
        {
          label: 'Expenses',
          data: trends.map(t => formatAmountWithConversion(t.expenses, t.currency || summary?.currency || $settings?.currency || 'USD').amount),
          borderColor: '#EF4444',
          backgroundColor: 'rgba(239, 68, 68, 0.08)',
          fill: true,
          tension: 0.4,
          pointRadius: 4,
          pointBackgroundColor: '#EF4444',
        },
      ],
    };
  });

  let categoryChartData = $derived.by(() => {
    $autoConvert; $activeTargetCurrency;
    return {
      labels: categoryData?.data.slice(0, 8).map(c => c.categoryName ?? 'Other') ?? [],
      datasets: [{
        data: categoryData?.data.slice(0, 8).map(c => formatAmountWithConversion(c.total, categoryData?.currency || summary?.currency || $settings?.currency || 'USD').amount) ?? [],
        backgroundColor: ['#6366F1','#10B981','#F59E0B','#EF4444','#0EA5E9','#8B5CF6','#EC4899','#14B8A6'],
        borderWidth: 0,
        hoverOffset: 6,
      }],
    };
  });

  let chartOptions = $derived<any>({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#13131C',
        borderColor: '#1E1E2E',
        borderWidth: 1,
        titleColor: '#F0F0F8',
        bodyColor: '#8888A0',
        padding: 12,
        callbacks: {
          label: (ctx: any) => ` ${formatCurrency(ctx.parsed.y ?? ctx.parsed)}`
        }
      },
    },
    scales: {
      x: {
        grid: { color: '#1E1E2E' },
        ticks: { color: '#8888A0', font: { size: 11, family: 'Inter' } },
        border: { display: false },
      },
      y: {
        grid: { color: '#1E1E2E' },
        ticks: {
          color: '#8888A0',
          font: { size: 10, family: 'Inter' },
          callback: (v: any) => {
            const num = Number(v);
            if (isNaN(num)) return v;
            const code = $activeTargetCurrency || 'USD';
            if (Math.abs(num) >= 1000) {
              return `${code} ${(num / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k`;
            }
            return `${code} ${num}`;
          }
        },
        border: { display: false },
      }
    }
  });

  const doughnutOptions = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '70%',
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#13131C',
        borderColor: '#1E1E2E',
        borderWidth: 1,
        titleColor: '#F0F0F8',
        bodyColor: '#8888A0',
        padding: 12,
        callbacks: {
          label: (ctx: any) => ` ${ctx.label}: ${ctx.parsed.toFixed(1)}%`
        }
      },
    },
  };

  const periodLabels: Record<string, string> = { weekly: 'This Week', monthly: 'This Month', quarterly: 'This Quarter', yearly: 'This Year' };
  const periodOptions = [
    { value: 'weekly', label: 'Week' },
    { value: 'monthly', label: 'Month' },
    { value: 'quarterly', label: 'Quarter' },
    { value: 'yearly', label: 'Year' },
  ];

  // Derived formatted values
  let fmtIncome = $derived(
    summary && $autoConvert !== undefined && $activeTargetCurrency !== undefined
      ? formatCurrency(summary.totalIncome, summary.currency || $settings?.currency)
      : '$0.00'
  );
  let fmtExpenses = $derived(
    summary && $autoConvert !== undefined && $activeTargetCurrency !== undefined
      ? formatCurrency(summary.totalExpenses, summary.currency || $settings?.currency)
      : '$0.00'
  );
  let fmtSavings = $derived(
    summary && $autoConvert !== undefined && $activeTargetCurrency !== undefined
      ? formatCurrency(summary.netSavings, summary.currency || $settings?.currency)
      : '$0.00'
  );
</script>



<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Dashboard</h1>
      <p>Your financial overview at a glance</p>
    </div>
    <div class="page-actions">
      <SegmentedControl
        options={periodOptions}
        value={$selectedPeriod}
        onchange={(v) => selectedPeriod.set(v as any)}
        ariaLabel="Select period"
      />
    </div>
  </div>

  <!-- Mobile hero card (hidden on desktop) -->
  <div class="hero-card mobile-only animate-hero">
    <div class="hero-top">
      <span class="hero-label">{periodLabels[$selectedPeriod]}</span>
      <span class="hero-badge">Savings</span>
    </div>
    {#if loading}
      <div class="skeleton" style="height:35px;width:55%;border-radius:8px;"></div>
    {:else}
      <div class="hero-value font-mono">{fmtSavings}</div>
    {/if}
    <div class="hero-breakdown">
      <span class="hero-inc">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 5l7 9H5z"/></svg>
      {fmtIncome}
    </span>
    <span class="hero-exp">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 19l-7-9h14z"/></svg>
      {fmtExpenses}
    </span>
    </div>
  </div>

  <!-- Stat Cards -->
  <div class="grid-4 stagger">
    <StatCard
      label="Total Income"
      value={fmtIncome}
      accent="var(--color-income)"
      loading={loading}
    />
    <StatCard
      label="Total Expenses"
      value={fmtExpenses}
      accent="var(--color-expense)"
      loading={loading}
    />
    <StatCard
      label="Net Savings"
      value={fmtSavings}
      accent="var(--color-accent)"
      loading={loading}
    />
    <StatCard
      label="Savings Rate"
      value={summary ? `${summary.savingsRate}%` : '0%'}
      accent="var(--color-warning)"
      loading={loading}
    />
  </div>

  <!-- Charts row -->
  <div class="charts-row">
    <div class="card" style="flex: 2; min-height: 280px;">
      <div class="card-header">
        <h3>Income vs Expenses</h3>
        <span class="text-muted text-sm">6-month trend</span>
      </div>
      <div class="chart-container" style="height: 220px; margin-top: 16px;">
        {#if loading}
          <div class="skeleton" style="width:100%;height:100%;"></div>
        {:else}
          <Chart type="line" data={trendChartData} options={chartOptions} height="220px" />
        {/if}
      </div>
    </div>

    <div class="card" style="flex: 1; min-height: 280px;">
      <div class="card-header">
        <h3>Spending by Category</h3>
        <span class="text-muted text-sm">{periodLabels[$selectedPeriod]}</span>
      </div>
      {#if loading || !categoryData}
        <div class="skeleton" style="width:180px;height:180px;border-radius:50%;margin: 20px auto;"></div>
      {:else if categoryData.data.length === 0}
        <div class="empty-state">
          <p>No spending data</p>
        </div>
      {:else}
        <div class="doughnut-layout">
          <div class="doughnut-wrapper">
            <Chart type="doughnut" data={categoryChartData} options={doughnutOptions} height="160px" />
          </div>
          <div class="doughnut-legend">
            {#each categoryData.data.slice(0,6) as cat, i}
              <div class="cat-legend-item">
                <div class="color-dot" style="background:{['#6366F1','#10B981','#F59E0B','#EF4444','#0EA5E9','#8B5CF6'][i]};"></div>
                <span class="truncate text-sm" style="flex:1;">{cat.categoryName ?? 'Other'}</span>
                <span class="text-sm font-medium">{cat.percentage}%</span>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>

  <!-- Cash Flow Diagram -->
  {#if sankeyData}
    <div class="card" style="margin-top: 24px;">
      <div class="card-header">
        <h3>Cash Flow</h3>
        <span class="text-muted text-xs">Income & Expense Breakdown</span>
      </div>
      <SankeyDiagram data={sankeyData} />
    </div>
  {/if}

  <!-- Insights + Upcoming Bills -->
  <div class="bottom-row">
    <!-- Insights -->
    <div class="card" style="flex:1;">
      <div class="card-header" style="margin-bottom:16px;">
        <h3>Actionable Insights</h3>
      </div>
      {#if loading}
        {#each [1,2,3] as _}
          <div class="skeleton" style="height:60px;border-radius:10px;margin-bottom:8px;"></div>
        {/each}
      {:else if insights.length === 0}
        <div class="empty-state"><p>No insights yet. Add more transactions to get started.</p></div>
      {:else}
        <div class="flex-col gap-2 stagger">
          {#each insights as insight}
            <div class="insight-card {insight.type} animate-fade-in">
              <div class="insight-icon">
                {#if insight.type === 'positive'}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12" /></svg>
                {:else if insight.type === 'warning'}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
                {:else}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
                {/if}
              </div>
              <div style="flex:1;min-width:0;">
                <div style="font-size:0.836rem;font-weight:600;color:var(--color-text-primary);">{insight.title}</div>
                <div style="font-size:0.786rem;color:var(--color-text-secondary);margin-top:2px;">{insight.message}</div>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </div>

    <!-- Upcoming Bills -->
    <div class="card" style="flex:1;">
      <div class="card-header" style="margin-bottom:16px;">
        <h3>Due This Week</h3>
        <a href="/bills" class="text-sm text-accent">View all</a>
      </div>
      {#if loading}
        {#each [1,2] as _}
          <div class="skeleton" style="height:52px;border-radius:10px;margin-bottom:8px;"></div>
        {/each}
      {:else if upcomingBills.length === 0}
        <div class="empty-state"><p>No bills due this week.</p></div>
      {:else}
        <div class="flex-col gap-2">
          {#each upcomingBills as bill}
            <div class="bill-row">
              <div class="color-dot" style="background:{bill.categoryColor ?? 'var(--color-accent)'};"></div>
              <div style="flex:1;min-width:0;">
                <div class="truncate" style="font-size:0.886rem;font-weight:500;">{bill.name}</div>
                <div class="text-muted text-xs">Due {bill.nextDueDate}</div>
              </div>
              <div class="amount-expense">{formatCurrency(bill.amount, bill.currency)}</div>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>

  <!-- Recent Transactions -->
  <div class="card">
    <div class="card-header" style="margin-bottom:16px;">
      <h3>Recent Transactions</h3>
      <a href="/transactions" class="text-sm text-accent">View all</a>
    </div>
    {#if loading}
      {#each [1,2,3,4,5] as _}
        <div class="skeleton" style="height:44px;border-radius:8px;margin-bottom:6px;"></div>
      {/each}
    {:else if recentTx.length === 0}
      <div class="empty-state"><p>No transactions yet.</p></div>
    {:else}
      <div class="table-wrapper desktop-table-wrapper" style="border:none;">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Category</th>
              <th style="text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            {#each recentTx as tx}
              <tr>
                <td class="text-muted text-sm" style="white-space:nowrap;">{tx.date}</td>
                <td>
                  <div class="truncate" style="max-width:240px;">{tx.description}</div>
                </td>
                <td>
                  {#if tx.categoryName}
                    <span class="badge badge-default" style="border-color:{tx.categoryColor || '#6366F1'}40;background:{tx.categoryColor || '#6366F1'}15;color:var(--color-text-primary);">
                      <span class="color-dot" style="background:{tx.categoryColor ?? '#6366F1'};width:6px;height:6px;"></span>
                      {tx.categoryName}
                    </span>
                  {:else}
                    <span class="text-muted text-sm">Uncategorized</span>
                  {/if}
                </td>
                <td style="text-align:right;">
                  <span class="{tx.type === 'income' ? 'amount-income' : 'amount-expense'}">
                    {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount, tx.currency)}
                  </span>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <div class="mobile-tx-cards">
        {#each recentTx as tx}
          <div class="mobile-tx-card">
            <div class="mobile-tx-main">
              <div class="mobile-cat-pill" style="background:{tx.categoryColor ?? 'var(--color-accent)'}18;">
                <span class="color-dot" style="background:{tx.categoryColor ?? 'var(--color-accent)'};"></span>
              </div>
              <div class="mobile-tx-details min-w-0">
                <div class="mobile-tx-title truncate">{tx.description}</div>
                <div class="mobile-tx-sub">
                  <span>{tx.date}</span>
                  {#if tx.categoryName}
                    <span>•</span>
                    <span class="truncate">{tx.categoryName}</span>
                  {/if}
                </div>
              </div>
            </div>
            <div class="mobile-tx-amount {tx.type === 'income' ? 'amount-income' : 'amount-expense'}">
              {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount, tx.currency)}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>

<style>
  .card-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .mobile-only { display: none; }

  @media (max-width: 768px) {
    .mobile-only { display: block; }
  }

  .hero-card {
    background: linear-gradient(135deg, rgba(99, 102, 241, 0.16), rgba(99, 102, 241, 0.04) 55%, transparent);
    border: 1px solid rgba(99, 102, 241, 0.28);
    border-radius: 20px;
    padding: 18px 18px 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  @keyframes heroIn {
    from { opacity: 0; transform: translateY(10px) scale(0.985); }
    to   { opacity: 1; transform: translateY(0) scale(1); }
  }
  .animate-hero { animation: heroIn 320ms var(--ease-ios) both; }

  .hero-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .hero-label {
    font-size: 0.76rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-text-secondary);
  }
  .hero-badge {
    font-size: 0.68rem;
    font-weight: 600;
    padding: 3px 10px;
    border-radius: 100px;
    background: var(--color-accent-subtle);
    color: var(--color-accent);
  }
  .hero-value {
    font-size: 2rem;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: var(--color-text-primary);
    line-height: 1.1;
  }
  .hero-breakdown {
    display: flex;
    gap: 14px;
    font-size: 0.8rem;
    font-weight: 600;
  }
  .hero-inc { color: var(--color-income); }
  .hero-exp { color: var(--color-expense); }

  .charts-row {
    display: flex;
    gap: 16px;
  }

  @media (max-width: 1024px) {
    .charts-row { flex-direction: column; }
  }

  .bottom-row {
    display: flex;
    gap: 16px;
  }

  @media (max-width: 1024px) {
    .bottom-row { flex-direction: column; }
  }

  .cat-legend-item {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .bill-row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius);
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
  }

  .chart-container { position: relative; }

  .doughnut-layout {
    display: flex;
    gap: 24px;
    align-items: center;
    margin-top: 16px;
  }
  .doughnut-wrapper { width: 160px; height: 160px; flex-shrink: 0; }
  .doughnut-legend { flex: 1; display: flex; flex-direction: column; gap: 8px; min-width: 0; }

  .desktop-table-wrapper { display: block; }
  .mobile-tx-cards { display: none; }

  @media (max-width: 768px) {
    .desktop-table-wrapper { display: none; }
    .mobile-tx-cards {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 10px;
    }

    .mobile-tx-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      background: var(--color-bg-elevated);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
    }

    .mobile-tx-main {
      display: flex;
      align-items: center;
      gap: 12px;
      flex: 1;
      min-width: 0;
    }

    .mobile-cat-pill {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .mobile-tx-details {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .mobile-tx-title {
      font-size: 0.886rem;
      font-weight: 600;
      color: var(--color-text-primary);
    }

    .mobile-tx-sub {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.75rem;
      color: var(--color-text-muted);
    }

    .mobile-tx-amount {
      font-size: 0.929rem;
      font-weight: 700;
      flex-shrink: 0;
    }

    .page-header {
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
    }

    .page-header .page-actions {
      width: 100%;
      justify-content: center;
    }

    .page-header .page-actions :global(.segmented) {
      flex: 0 1 auto;
      min-width: 0;
      width: fit-content;
    }

    .doughnut-layout {
      flex-direction: column;
      align-items: center;
      gap: 16px;
    }

    .doughnut-legend {
      width: 100%;
    }

    .charts-row .card,
    .bottom-row .card {
      flex: 1 1 auto !important;
      width: 100%;
    }
  }

  @media (max-width: 420px) {
    .grid-4 {
      gap: 8px;
    }

    .doughnut-wrapper {
      width: 150px;
      height: 150px;
    }

    .stat-value {
      font-size: 1rem;
    }
  }
</style>
