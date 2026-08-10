<script lang="ts">
  import { onMount } from 'svelte';
  import { get } from 'svelte/store';
  import { api } from '$lib/api/client';
  import type {
    Category,
    PaymentMethod,
    CategorySpending,
    PaymentMethodSpending,
    TrendData,
    Transaction,
    DailyData,
    Insight,
    Budget,
    RecurringBill,
  } from '$lib/api/client';
  import { toasts, formatCurrency, settings, autoConvert, activeTargetCurrency, locale } from '$lib/stores';
  import { categoryIconEmoji } from '$lib/components/ui/categoryIcons';
  import StatCard from '$lib/components/ui/StatCard.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import Chart from '$lib/components/charts/Chart.svelte';
  import AreaChart from '$lib/components/charts/AreaChart.svelte';
  import DonutChart from '$lib/components/charts/DonutChart.svelte';
  import SankeyDiagram from '$lib/components/charts/SankeyDiagram.svelte';
  import SegmentedControl from '$lib/components/ui/SegmentedControl.svelte';

  const PALETTE = ['#818CF8', '#34D399', '#FBBF24', '#F87171', '#38BDF8', '#A78BFA', '#F472B6', '#2DD4BF', '#FB923C', '#94A3B8'];

  let loading = $state(true);

  const periodOptions = [
    { value: 'this_month', label: 'This Month' },
    { value: 'last_month', label: 'Last Month' },
    { value: 'quarterly', label: 'This Quarter' },
    { value: 'yearly', label: 'This Year' },
    { value: 'all', label: 'All Time' },
    { value: 'custom', label: 'Custom Dates' },
  ];

  let datePreset = $state('this_month');
  let filterType = $state<'all' | 'expense' | 'income'>('all');
  let filterCategory = $state('');
  let filterPaymentMethod = $state('');
  let filterTag = $state('');
  let filterFrom = $state('');
  let filterTo = $state('');

  let categoriesList = $state<Category[]>([]);
  let paymentMethodsList = $state<PaymentMethod[]>([]);

  let trendData = $state<TrendData[]>([]);
  let categoryData = $state<CategorySpending[]>([]);
  let paymentMethodData = $state<PaymentMethodSpending[]>([]);
  let sankeyData = $state<{
    sources: { categoryId?: string | null; name: string; color: string; amount: number; percentage: number }[];
    destinations: { categoryId?: string | null; name: string; color: string; amount: number; percentage: number }[];
    currency: string;
  } | null>(null);
  let dailyData = $state<DailyData[]>([]);
  let insights = $state<Insight[]>([]);
  let budgetsList = $state<Budget[]>([]);
  let billsList = $state<RecurringBill[]>([]);
  let filteredTx = $state<Transaction[]>([]);

  let primaryCurrency = $state('USD');

  let activeFilterCount = $derived.by(() => {
    let cnt = 0;
    if (datePreset !== 'this_month') cnt++;
    if (filterType !== 'all') cnt++;
    if (filterCategory) cnt++;
    if (filterPaymentMethod) cnt++;
    if (filterTag) cnt++;
    if (filterFrom || filterTo) cnt++;
    return cnt;
  });

  function shortDate(s: string): string {
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (isNaN(dt.getTime())) return s;
    return dt.toLocaleDateString(get(locale), { month: 'short', day: 'numeric' });
  }

  function pctChange(current: number, prev: number): number | undefined {
    if (prev === 0) return undefined;
    return ((current - prev) / prev) * 100;
  }

  // KPI aggregations (respect active filters)
  let totalIncome = $derived.by(() => filteredTx.filter(t => t.type === 'income').reduce((s, t) => s + (t.amount || 0), 0));
  let totalExpense = $derived.by(() => filteredTx.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount || 0), 0));
  let netCashflow = $derived(totalIncome - totalExpense);
  let savingsRate = $derived.by(() => (totalIncome > 0 ? Math.max(0, Math.round((netCashflow / totalIncome) * 100)) : 0));
  let expenseCount = $derived(filteredTx.filter(t => t.type === 'expense').length);
  let avgExpenseSize = $derived(expenseCount > 0 ? totalExpense / expenseCount : 0);
  let dailyAvgSpend = $derived.by(() => {
    if (expenseCount === 0) return 0;
    const dates = new Set(filteredTx.filter(t => t.type === 'expense').map(t => t.date));
    return totalExpense / Math.max(1, dates.size);
  });

  // Month-over-month change indicators (from the trend series)
  let trendDeltas = $derived.by(() => {
    if (trendData.length < 2) return { income: undefined, expenses: undefined, net: undefined };
    const cur = trendData[trendData.length - 1];
    const prev = trendData[trendData.length - 2];
    return {
      income: pctChange(cur.income, prev.income),
      expenses: pctChange(cur.expenses, prev.expenses),
      net: prev.net !== 0 ? ((cur.net - prev.net) / Math.abs(prev.net)) * 100 : undefined,
    };
  });

  let busiestDay = $derived.by(() => {
    const exps = filteredTx.filter(t => t.type === 'expense');
    if (exps.length === 0) return null;
    const byDate = new Map<string, number>();
    for (const t of exps) byDate.set(t.date, (byDate.get(t.date) ?? 0) + t.amount);
    let best: string | null = null;
    let bestAmt = 0;
    for (const [d, v] of byDate) if (v > bestAmt) { bestAmt = v; best = d; }
    return best ? { date: best, total: bestAmt } : null;
  });

  let topCategoryName = $derived(categoryData[0]?.categoryName ?? '—');
  let topCategoryPct = $derived(categoryData[0]?.percentage ?? 0);
  let topPaymentMethodName = $derived(paymentMethodData[0]?.paymentMethodName ?? '—');

  // Chart data
  let trendPoints = $derived(
    trendData.map(t => ({ label: t.label, income: t.income, expenses: t.expenses, currency: t.currency || primaryCurrency }))
  );

  let categoryTotal = $derived(categoryData.reduce((s, c) => s + c.total, 0));
  let categorySegments = $derived.by(() =>
    categoryData.slice(0, 8).map((c, i) => ({
      label: c.categoryName ?? 'Uncategorized',
      value: c.total,
      color: c.categoryColor || PALETTE[i % PALETTE.length],
      percentage: c.percentage,
      count: c.count,
    }))
  );

  let paymentTotal = $derived(paymentMethodData.reduce((s, p) => s + p.total, 0));
  let paymentSegments = $derived.by(() =>
    paymentMethodData.slice(0, 8).map((p, i) => ({
      label: p.paymentMethodName,
      value: p.total,
      color: p.paymentMethodColor || PALETTE[i % PALETTE.length],
      percentage: p.percentage,
      count: p.count,
    }))
  );

  let dailyChartData = $derived.by(() => {
    $autoConvert; $activeTargetCurrency;
    const pts = dailyData.slice(-40);
    return {
      labels: pts.map(d => shortDate(d.date)),
      datasets: [
        { label: 'Income', data: pts.map(d => d.income), backgroundColor: 'rgba(16,185,129,0.72)', borderRadius: 4, maxBarThickness: 16 },
        { label: 'Expenses', data: pts.map(d => d.expenses), backgroundColor: 'rgba(239,68,68,0.72)', borderRadius: 4, maxBarThickness: 16 },
      ],
    };
  });

  let dailyChartOptions = $derived<any>({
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
        callbacks: { label: (ctx: any) => ` ${formatCurrency(ctx.parsed.y as number, $settings?.currency)}` },
      },
    },
    scales: {
      x: { grid: { color: '#1E1E2E' }, ticks: { color: '#8888A0', font: { size: 10 } }, border: { display: false } },
      y: {
        grid: { color: '#1E1E2E' },
        ticks: {
          color: '#8888A0',
          font: { size: 10 },
          callback: (v: any) => {
            const num = Number(v);
            if (isNaN(num)) return v;
            if (Math.abs(num) >= 1000) return `${$activeTargetCurrency || 'USD'} ${(num / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k`;
            return `${num}`;
          },
        },
        border: { display: false },
      },
    },
  });

  async function loadInitialOptions() {
    try {
      const [cats, pms] = await Promise.all([
        api.categories.list().catch(() => []),
        api.paymentMethods.list().catch(() => []),
      ]);
      categoriesList = cats;
      paymentMethodsList = pms;
    } catch {}
  }

  function computeDateRange() {
    let from = filterFrom;
    let to = filterTo;
    const now = new Date();
    if (datePreset === 'this_month') {
      from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
      to = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    } else if (datePreset === 'last_month') {
      from = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10);
      to = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10);
    } else if (datePreset === 'quarterly') {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      from = new Date(now.getFullYear(), qMonth, 1).toISOString().slice(0, 10);
      to = new Date(now.getFullYear(), qMonth + 3, 0).toISOString().slice(0, 10);
    } else if (datePreset === 'yearly') {
      from = `${now.getFullYear()}-01-01`;
      to = `${now.getFullYear()}-12-31`;
    } else if (datePreset === 'all') {
      from = '';
      to = '';
    }
    return { from, to };
  }

  async function fetchAnalytics() {
    loading = true;
    try {
      const { from, to } = computeDateRange();

      const queryParams: Record<string, string> = {};
      if (filterType !== 'all') queryParams.type = filterType;
      if (from) queryParams.from = from;
      if (to) queryParams.to = to;
      if (filterCategory) queryParams.categoryId = filterCategory;
      if (filterPaymentMethod) queryParams.paymentMethodId = filterPaymentMethod;
      if (filterTag) queryParams.tag = filterTag;
      queryParams.limit = '200';

      const periodForSummary = datePreset === 'quarterly' ? 'quarterly' : datePreset === 'yearly' ? 'yearly' : 'monthly';
      const expenseTypeParam = filterType === 'all' ? 'expense' : filterType;

      const [sumRes, trendRes, catRes, pmRes, snkRes, dailyRes, txRes, insRes, bRes, bdRes] = await Promise.all([
        api.analytics.summary(periodForSummary),
        api.analytics.trends(12),
        api.analytics.spendingByCategory({ ...queryParams, type: expenseTypeParam }),
        api.analytics.spendingByPaymentMethod({ ...queryParams, type: expenseTypeParam }),
        api.analytics.sankey(periodForSummary).catch(() => null),
        api.analytics.daily(from || undefined, to || undefined).catch(() => []),
        api.transactions.list(queryParams as any).catch(() => ({ data: [], pagination: { total: 0 } as any })),
        api.analytics.insights().catch(() => []),
        api.budgets.list().catch(() => []),
        api.bills.list().catch(() => []),
      ]);

      trendData = trendRes ?? [];
      categoryData = catRes.data ?? [];
      paymentMethodData = pmRes.data ?? [];
      sankeyData = snkRes;
      dailyData = dailyRes ?? [];
      filteredTx = txRes.data ?? [];
      insights = insRes ?? [];
      budgetsList = (bRes ?? []).filter(b => b.isActive);
      billsList = bdRes ?? [];
      primaryCurrency = sumRes.currency || $settings?.currency || 'USD';
    } catch (err: unknown) {
      toasts.error('Failed to load analytics', err instanceof Error ? err.message : '');
    } finally {
      loading = false;
    }
  }

  function handlePresetChange(newPreset: string) {
    datePreset = newPreset;
    if (newPreset !== 'custom') {
      filterFrom = '';
      filterTo = '';
    }
    fetchAnalytics();
  }

  function applyCategoryFilter(id: string) {
    filterCategory = filterCategory === id ? '' : id;
    fetchAnalytics();
  }

  function applyPaymentFilter(id: string) {
    filterPaymentMethod = filterPaymentMethod === id ? '' : id;
    fetchAnalytics();
  }

  function resetAllFilters() {
    datePreset = 'this_month';
    filterType = 'all';
    filterCategory = '';
    filterPaymentMethod = '';
    filterTag = '';
    filterFrom = '';
    filterTo = '';
    fetchAnalytics();
  }

  function categoryIdFor(label: string): string | null {
    return categoriesList.find(c => c.name === label)?.id ?? null;
  }

  function paymentIdFor(label: string): string | null {
    return paymentMethodsList.find(p => p.name === label)?.id ?? null;
  }

  function exportCSV() {
    if (filteredTx.length === 0) {
      toasts.info('No transactions to export');
      return;
    }
    const headers = ['ID', 'Date', 'Type', 'Amount', 'Currency', 'Category', 'Payment Method', 'Description', 'Tags'];
    const rows = filteredTx.map(t => [
      t.id, t.date, t.type, t.amount, t.currency,
      `"${(t.categoryName || '').replace(/"/g, '""')}"`,
      `"${(t.paymentMethodName || '').replace(/"/g, '""')}"`,
      `"${(t.description || '').replace(/"/g, '""')}"`,
      `"${(t.tags || []).join(', ')}"`,
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `financial-analytics-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toasts.success('CSV Export downloaded');
  }

  let activeBillsTotal = $derived(billsList.filter(b => b.isActive).reduce((s, b) => s + b.amount, 0));
  let billsDueSoon = $derived.by(() => {
    if (billsList.length === 0) return [];
    const today = new Date().toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    return billsList.filter(b => b.isActive && b.nextDueDate >= today && b.nextDueDate <= nextWeek);
  });

  onMount(async () => {
    await loadInitialOptions();
    await fetchAnalytics();
  });
</script>

<div class="page">
  <div class="page-header">
    <div>
      <h1 class="page-title">Analytics & Insights</h1>
      <p class="text-muted text-sm">Deep dive into your cash flow, spending behaviour and financial trends.</p>
    </div>
    <div class="page-actions">
      <button type="button" class="btn btn-secondary" onclick={exportCSV} title="Export current filtered view to CSV">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Export CSV
      </button>
      {#if activeFilterCount > 0}
        <button type="button" class="btn btn-ghost" onclick={resetAllFilters}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
          Reset ({activeFilterCount})
        </button>
      {/if}
    </div>
  </div>

  <div class="mb-4">
    <SegmentedControl options={periodOptions} bind:value={datePreset} onchange={handlePresetChange} scrollable={true} />
  </div>

  <div class="card filter-card mb-6">
    <div class="filter-grid">
      <div class="filter-group">
        <label class="filter-label" for="an-type">Flow Type</label>
        <select id="an-type" class="form-input" bind:value={filterType} onchange={() => fetchAnalytics()}>
          <option value="all">All Cash Flows</option>
          <option value="expense">Expenses Only</option>
          <option value="income">Income Only</option>
        </select>
      </div>
      <div class="filter-group">
        <label class="filter-label" for="an-category">Category</label>
        <select id="an-category" class="form-input" bind:value={filterCategory} onchange={() => fetchAnalytics()}>
          <option value="">All Categories</option>
          {#each categoriesList as cat}
            <option value={cat.id}>{cat.name}</option>
          {/each}
        </select>
      </div>
      <div class="filter-group">
        <label class="filter-label" for="an-pm">Payment Method</label>
        <select id="an-pm" class="form-input" bind:value={filterPaymentMethod} onchange={() => fetchAnalytics()}>
          <option value="">All Payment Methods</option>
          {#each paymentMethodsList as pm}
            <option value={pm.id}>{pm.name}</option>
          {/each}
        </select>
      </div>
      <div class="filter-group">
        <label class="filter-label" for="an-tag">Tag</label>
        <input id="an-tag" type="text" class="form-input" placeholder="e.g. tax, vacation" bind:value={filterTag} onchange={() => fetchAnalytics()} />
      </div>
      {#if datePreset === 'custom'}
        <div class="filter-group">
          <label class="filter-label" for="an-from">From Date</label>
          <input id="an-from" type="date" class="form-input" bind:value={filterFrom} onchange={() => fetchAnalytics()} />
        </div>
        <div class="filter-group">
          <label class="filter-label" for="an-to">To Date</label>
          <input id="an-to" type="date" class="form-input" bind:value={filterTo} onchange={() => fetchAnalytics()} />
        </div>
      {/if}
    </div>
    {#if activeFilterCount > 0}
      <div class="active-hint">
        <span class="badge badge-info">Viewing filtered data</span>
        <span class="text-xs text-muted">Charts & figures below reflect the active filters.</span>
      </div>
    {/if}
  </div>

  {#if loading}
    <div class="loading-box">
      <LoadingSpinner size={36} />
    </div>
  {:else}
    {#if insights.length > 0}
      <div class="insight-strip mb-6">
        {#each insights as insight}
          <div class="insight-tile {insight.type}" style="grid-column: span {insights.length === 1 ? 3 : insights.length === 2 ? 2 : 1};">
            <div class="insight-icon">
              {#if insight.type === 'positive'}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--color-income);"><polyline points="20 6 9 17 4 12" /></svg>
              {:else if insight.type === 'warning'}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--color-warning);"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" /></svg>
              {:else}
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--color-accent);"><circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" /></svg>
              {/if}
            </div>
            <div class="insight-body">
              <div class="insight-title">{insight.title}</div>
              <div class="insight-message">{insight.message}</div>
            </div>
          </div>
        {/each}
      </div>
    {/if}

    <div class="grid-4 mb-6">
      <StatCard label="Total Income" value={formatCurrency(totalIncome, primaryCurrency)} accent="var(--color-income)" change={trendDeltas.income} changeLabel="vs last month" />
      <StatCard label="Total Expenses" value={formatCurrency(totalExpense, primaryCurrency)} accent="var(--color-expense)" change={trendDeltas.expenses} changeLabel="vs last month" />
      <StatCard label="Net Cashflow" value={formatCurrency(netCashflow, primaryCurrency)} accent="var(--color-accent)" change={trendDeltas.net} changeLabel="vs last month" />
      <StatCard label="Savings Rate" value={`${savingsRate}%`} accent="var(--color-warning)" />
    </div>

    <div class="metric-band mb-6">
      <div class="metric-item">
        <span class="metric-label">Transactions</span>
        <span class="metric-value">{filteredTx.length}</span>
        <span class="metric-sub">{expenseCount} expenses</span>
      </div>
      <div class="metric-item">
        <span class="metric-label">Avg Expense</span>
        <span class="metric-value">{avgExpenseSize ? formatCurrency(avgExpenseSize, primaryCurrency) : '—'}</span>
        <span class="metric-sub">per transaction</span>
      </div>
      <div class="metric-item">
        <span class="metric-label">Daily Spend</span>
        <span class="metric-value">{dailyAvgSpend ? formatCurrency(dailyAvgSpend, primaryCurrency) : '—'}</span>
        <span class="metric-sub">per active day</span>
      </div>
      <div class="metric-item">
        <span class="metric-label">Top Category</span>
        <span class="metric-value truncate">{topCategoryName}</span>
        <span class="metric-sub">{topCategoryPct}% of spend</span>
      </div>
      <div class="metric-item">
        <span class="metric-label">Top Method</span>
        <span class="metric-value truncate">{topPaymentMethodName}</span>
        <span class="metric-sub">highest spend</span>
      </div>
      <div class="metric-item">
        <span class="metric-label">Busiest Day</span>
        <span class="metric-value">{busiestDay ? formatCurrency(busiestDay.total, primaryCurrency) : '—'}</span>
        <span class="metric-sub">{busiestDay ? shortDate(busiestDay.date) : 'no expenses'}</span>
      </div>
    </div>

    <div class="analytics-row mb-6">
      <div class="card p-5" style="flex:1.6;">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Cash Flow Trend</h3>
            <p class="text-xs text-muted">Last {trendPoints.length} months · income vs expenses</p>
          </div>
        </div>
        {#if trendPoints.length < 2}
          <p class="text-sm text-muted text-center py-12">Not enough data to draw a trend yet.</p>
        {:else}
          <AreaChart data={trendPoints} height={240} />
        {/if}
      </div>

      <div class="card p-5" style="flex:1;">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Daily Cash Flow</h3>
            <p class="text-xs text-muted">Day-by-day income vs expenses{datePreset === 'all' ? ' · recent 40 days' : ''}</p>
          </div>
        </div>
        {#if dailyData.length === 0}
          <p class="text-sm text-muted text-center py-12">No daily data in this period.</p>
        {:else}
          <div style="height:240px;">
            <Chart type="bar" data={dailyChartData} options={dailyChartOptions} />
          </div>
        {/if}
      </div>
    </div>

    <div class="analytics-row mb-6">
      <div class="card p-5" style="flex:1;">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Spending by Category</h3>
            <p class="text-xs text-muted">Click a slice to filter by category</p>
          </div>
        </div>
        {#if categorySegments.length === 0}
          <p class="text-sm text-muted text-center py-12">No category data matching the current filters.</p>
        {:else}
          <DonutChart
            segments={categorySegments}
            total={categoryTotal}
            currency={primaryCurrency}
            title="Total Spend"
            size={190}
            strokeWidth={24}
            onSelect={(label) => { const id = categoryIdFor(label); if (id) applyCategoryFilter(id); }}
          />
        {/if}
      </div>

      <div class="card p-5" style="flex:1;">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Category Leaderboard</h3>
            <p class="text-xs text-muted">Top categories by total spend · click to filter</p>
          </div>
        </div>
        {#if categoryData.length === 0}
          <p class="text-sm text-muted text-center py-12">No category data matching the current filters.</p>
        {:else}
          <div class="leaderboard">
            {#each categoryData.slice(0, 8) as cat}
              {@const color = cat.categoryColor || PALETTE[categoryData.indexOf(cat) % PALETTE.length]}
              <button type="button" class="leader-row" onclick={() => applyCategoryFilter(cat.categoryId ?? '')}>
                <span class="leader-badge" style="background:{color}1f;color:{color};">
                  {#if categoryIconEmoji(cat.categoryIcon)}
                    <span class="leader-emoji">{categoryIconEmoji(cat.categoryIcon)}</span>
                  {:else}
                    <span class="leader-dot-inline" style="background:{color};"></span>
                  {/if}
                </span>
                <span class="leader-name truncate">{cat.categoryName ?? 'Uncategorized'}</span>
                <span class="leader-lane">
                  <span class="lane-fill" style="width:{Math.max(2, cat.percentage)}%;background:{color};"></span>
                </span>
                <span class="leader-amount">{formatCurrency(cat.total, primaryCurrency)}</span>
                <span class="leader-pct">{cat.percentage}%</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    </div>

    <div class="analytics-row mb-6">
      <div class="card p-5" style="flex:1;">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Payment Methods</h3>
            <p class="text-xs text-muted">Where your money flows through · click to filter</p>
          </div>
        </div>
        {#if paymentSegments.length === 0}
          <p class="text-sm text-muted text-center py-12">No payment method data matching the current filters.</p>
        {:else}
          <DonutChart
            segments={paymentSegments}
            total={paymentTotal}
            currency={primaryCurrency}
            title="Total Spend"
            size={180}
            strokeWidth={22}
            onSelect={(label) => { const id = paymentIdFor(label); if (id) applyPaymentFilter(id); }}
          />
        {/if}
      </div>

      <div class="card p-5" style="flex:1;">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Method Details</h3>
            <p class="text-xs text-muted">Spend, transactions & share of wallet</p>
          </div>
        </div>
        {#if paymentMethodData.length === 0}
          <p class="text-sm text-muted text-center py-12">No payment method data.</p>
        {:else}
          <div class="method-list">
            {#each paymentMethodData.slice(0, 6) as pm, i}
              {@const color = pm.paymentMethodColor || PALETTE[i % PALETTE.length]}
              <button type="button" class="method-row" onclick={() => applyPaymentFilter(pm.paymentMethodId ?? '')}>
                <span class="leader-badge" style="background:{color}1f;color:{color};">
                  <span class="leader-dot-inline" style="background:{color};"></span>
                </span>
                <span class="leader-name truncate">{pm.paymentMethodName}</span>
                <span class="method-count text-xs text-muted">{pm.count} tx</span>
                <span class="leader-amount">{formatCurrency(pm.total, primaryCurrency)}</span>
                <span class="leader-pct">{pm.percentage}%</span>
              </button>
            {/each}
          </div>
        {/if}

        <div class="commitments mt-5">
          <div class="commitment-block">
            <span class="metric-label">Active commitments</span>
            <span class="commitment-value">{billsList.filter(b => b.isActive).length}</span>
            <span class="text-xs text-muted">recurring bills</span>
          </div>
          <div class="commitment-block">
            <span class="metric-label">Monthly baseline</span>
            <span class="commitment-value">{activeBillsTotal ? formatCurrency(activeBillsTotal, primaryCurrency) : '—'}</span>
            <span class="text-xs text-muted">if all due this month</span>
          </div>
          <div class="commitment-block">
            <span class="metric-label">Due in 7 days</span>
            <span class="commitment-value">{billsDueSoon.length}</span>
            <span class="text-xs text-muted">bills approaching</span>
          </div>
        </div>
      </div>
    </div>

    {#if budgetsList.length > 0}
      <div class="card p-5 mb-6">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Budget Utilization</h3>
            <p class="text-xs text-muted">Active budgets vs actual spending</p>
          </div>
        </div>
        <div class="budget-list">
          {#each [...budgetsList].sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0)) as budget}
            {@const pct = Math.min(100, budget.percentage ?? 0)}
            {@const over = (budget.percentage ?? 0) > 100}
            {@const color = budget.categoryColor || 'var(--color-accent)'}
            <div class="budget-row">
              <div class="budget-left">
                <span class="leader-badge" style="background:{color}1f;color:{color};">
                  {#if categoryIconEmoji(budget.categoryIcon)}
                    <span class="leader-emoji">{categoryIconEmoji(budget.categoryIcon)}</span>
                  {:else}
                    <span class="leader-dot-inline" style="background:{color};"></span>
                  {/if}
                </span>
                <div class="min-w-0">
                  <div class="budget-name truncate">{budget.name}</div>
                  <div class="text-xs text-muted">{budget.categoryName ?? 'General'}</div>
                </div>
              </div>
              <div class="budget-lane-wrap">
                <div class="budget-lane">
                  <span class="lane-fill" class:over style="width:{pct}%;background:{over ? 'var(--color-expense)' : color};"></span>
                </div>
                <span class="text-xs {over ? 'text-expense' : 'text-muted'}">{budget.percentage ?? 0}%</span>
              </div>
              <div class="budget-amounts">
                <span class="font-semibold">{formatCurrency(budget.spent ?? 0, primaryCurrency)}</span>
                <span class="text-xs text-muted">of {formatCurrency(budget.amount, primaryCurrency)}</span>
              </div>
              {#if over}
                <span class="badge badge-warning">over budget</span>
              {:else if (budget.remaining ?? 0) > 0}
                <span class="text-xs text-income">{formatCurrency(budget.remaining ?? 0, primaryCurrency)} left</span>
              {/if}
            </div>
          {/each}
        </div>
      </div>
    {/if}

    {#if sankeyData && (sankeyData.sources.length > 0 || sankeyData.destinations.length > 0)}
      <div class="card p-5 mb-6">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Money Flow Diagram</h3>
            <p class="text-xs text-muted">How income flows into your spending categories</p>
          </div>
        </div>
        <SankeyDiagram data={sankeyData as any} />
      </div>
    {/if}

    <div class="card p-5">
      <div class="flex-between mb-4">
        <div>
          <h3 class="text-base font-semibold">Transactions Explorer ({filteredTx.length})</h3>
          <p class="text-xs text-muted">Records matching the current filters</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick={exportCSV}>Download CSV</button>
      </div>

      {#if filteredTx.length === 0}
        <p class="text-sm text-muted text-center py-8">No transactions found matching your current filter criteria.</p>
      {:else}
        <div class="table-container" style="max-height: 420px; overflow-y: auto;">
          <table class="table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Description</th>
                <th>Category</th>
                <th>Payment Method</th>
                <th>Tags</th>
                <th style="text-align: right;">Amount</th>
              </tr>
            </thead>
            <tbody>
              {#each filteredTx as tx}
                <tr>
                  <td class="text-xs text-muted" style="white-space: nowrap;">{tx.date}</td>
                  <td class="font-medium">{tx.description}</td>
                  <td>
                    {#if tx.categoryName}
                      <span class="badge badge-default" style="border-color:{tx.categoryColor || '#6366F1'}40;background:{tx.categoryColor || '#6366F1'}15;color:var(--color-text-primary);">
                        {#if categoryIconEmoji(tx.categoryIcon)}<span class="badge-emoji">{categoryIconEmoji(tx.categoryIcon)}</span>{/if}
                        {tx.categoryName}
                      </span>
                    {:else}
                      <span class="text-muted text-xs">—</span>
                    {/if}
                  </td>
                  <td>
                    {#if tx.paymentMethodName}
                      <span class="badge badge-default" style="border-color:{tx.paymentMethodColor || '#3B82F6'}40;background:{tx.paymentMethodColor || '#3B82F6'}15;color:var(--color-text-primary);display:inline-flex;align-items:center;gap:4px;">
                        <span class="leader-dot-inline" style="background:{tx.paymentMethodColor || '#3B82F6'};"></span>
                        {tx.paymentMethodName}
                      </span>
                    {:else}
                      <span class="text-muted text-xs">—</span>
                    {/if}
                  </td>
                  <td>
                    {#if tx.tags && tx.tags.length > 0}
                      <div class="flex gap-1 flex-wrap">
                        {#each tx.tags as tag}
                          <span class="text-xs text-muted">#{tag}</span>
                        {/each}
                      </div>
                    {:else}
                      <span class="text-muted text-xs">—</span>
                    {/if}
                  </td>
                  <td style="text-align: right; font-weight: 600;" class="{tx.type === 'income' ? 'text-income' : ''}">
                    {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount, tx.currency)}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .filter-card {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
  }

  .filter-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
    gap: 12px;
  }

  .filter-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .filter-label {
    font-size: 0.78rem;
    font-weight: 500;
    color: var(--color-text-muted);
  }

  .active-hint {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px dashed var(--color-border);
  }

  .loading-box {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 80px;
  }

  .insight-strip {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 12px;
  }

  .insight-tile {
    display: flex;
    gap: 12px;
    padding: 14px 16px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    border-left-width: 3px;
  }
  .insight-tile.positive { border-left-color: var(--color-income); }
  .insight-tile.warning { border-left-color: var(--color-warning); }
  .insight-tile.info { border-left-color: var(--color-accent); }

  .insight-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--color-bg-elevated);
  }

  .insight-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .insight-title { font-size: 0.836rem; font-weight: 600; color: var(--color-text-primary); }
  .insight-message { font-size: 0.786rem; color: var(--color-text-secondary); }

  .metric-band {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 10px;
  }

  .metric-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 14px 16px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    min-width: 0;
  }

  .metric-label {
    font-size: 0.72rem;
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-text-muted);
  }

  .metric-value {
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--color-text-primary);
    letter-spacing: -0.01em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .metric-sub { font-size: 0.72rem; color: var(--color-text-muted); }

  .analytics-row {
    display: flex;
    gap: 16px;
  }

  .analytics-row > .card { min-width: 0; }

  .leaderboard {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .leader-row, .method-row {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    padding: 9px 10px;
    background: var(--color-bg-hover);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    cursor: pointer;
    text-align: left;
    color: inherit;
    font: inherit;
    transition: border-color 0.15s ease, transform 0.15s ease, background 0.15s ease;
  }

  .leader-row:hover, .method-row:hover {
    border-color: var(--color-accent);
    transform: translateX(2px);
    background: var(--color-bg-elevated);
  }

  .leader-badge {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    flex-shrink: 0;
    font-size: 0.95rem;
  }

  .leader-emoji { line-height: 1; }
  .leader-dot-inline { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex-shrink: 0; }

  .leader-name {
    font-size: 0.87rem;
    font-weight: 500;
    color: var(--color-text-primary);
    flex: 1;
    min-width: 0;
  }

  .leader-lane {
    flex: 0 0 30%;
    height: 7px;
    border-radius: 999px;
    background: var(--color-bg-elevated);
    overflow: hidden;
  }

  .lane-fill {
    display: block;
    height: 100%;
    border-radius: 999px;
    transition: width 0.4s var(--ease-ios);
  }
  .lane-fill.over { background: var(--color-expense) !important; }

  .leader-amount {
    font-size: 0.85rem;
    font-weight: 600;
    color: var(--color-text-primary);
    white-space: nowrap;
  }

  .leader-pct {
    font-size: 0.75rem;
    font-weight: 600;
    color: var(--color-text-muted);
    min-width: 38px;
    text-align: right;
  }

  .method-count { white-space: nowrap; }

  .commitments {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    padding-top: 14px;
    border-top: 1px dashed var(--color-border);
  }

  .commitment-block {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 12px;
    background: var(--color-bg-hover);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }

  .commitment-value {
    font-size: 1.05rem;
    font-weight: 700;
    color: var(--color-text-primary);
  }

  .budget-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .budget-row {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 14px;
    background: var(--color-bg-hover);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }

  .budget-left {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1;
    min-width: 0;
  }

  .budget-name { font-size: 0.9rem; font-weight: 600; color: var(--color-text-primary); }

  .budget-lane-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1.4;
    min-width: 120px;
  }

  .budget-lane {
    flex: 1;
    height: 8px;
    border-radius: 999px;
    background: var(--color-bg-elevated);
    overflow: hidden;
  }

  .budget-amounts {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    white-space: nowrap;
  }

  .badge-emoji { margin-right: 2px; }

  @media (max-width: 1200px) {
    .metric-band { grid-template-columns: repeat(3, 1fr); }
    .insight-strip { grid-template-columns: 1fr 1fr; }
  }

  @media (max-width: 1024px) {
    .analytics-row { flex-direction: column; }
  }

  @media (max-width: 640px) {
    .metric-band { grid-template-columns: 1fr 1fr; }
    .insight-strip { grid-template-columns: 1fr; }
    .insight-tile { grid-column: span 1 !important; }
    .budget-row { flex-direction: column; align-items: stretch; }
    .budget-lane-wrap { min-width: 0; }
    .budget-amounts { align-items: flex-start; }
    .commitments { grid-template-columns: 1fr; }
    .leader-lane { flex-basis: 22%; }
  }
</style>