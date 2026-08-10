<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type {
    Category,
    PaymentMethod,
    CategorySpending,
    PaymentMethodSpending,
    AnalyticsSummary,
    TrendData,
    Transaction,
    SankeyData
  } from '$lib/api/client';
  import { toasts, formatCurrency, formatAmountWithConversion, settings, autoConvert, activeTargetCurrency } from '$lib/stores';
  import StatCard from '$lib/components/ui/StatCard.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import Chart from '$lib/components/charts/Chart.svelte';
  import SankeyDiagram from '$lib/components/charts/SankeyDiagram.svelte';
  import SegmentedControl from '$lib/components/ui/SegmentedControl.svelte';

  let loading = $state(true);
  let mounted = $state(false);

  // Time Horizon Presets
  const periodOptions = [
    { value: 'this_month', label: 'This Month' },
    { value: 'last_month', label: 'Last Month' },
    { value: 'quarterly', label: 'This Quarter' },
    { value: 'yearly', label: 'This Year' },
    { value: 'all', label: 'All Time' },
    { value: 'custom', label: 'Custom Date' },
  ];

  let datePreset = $state('this_month');
  let filterType = $state<'all' | 'expense' | 'income'>('all');
  let filterCategory = $state('');
  let filterPaymentMethod = $state('');
  let filterTag = $state('');
  let filterFrom = $state('');
  let filterTo = $state('');
  let minAmount = $state('');
  let maxAmount = $state('');
  let search = $state('');
  let sortBy = $state('date_desc');

  // Loaded Options
  let categoriesList = $state<Category[]>([]);
  let paymentMethodsList = $state<PaymentMethod[]>([]);

  // Response Data
  let summary = $state<AnalyticsSummary | null>(null);
  let trends = $state<TrendData[]>([]);
  let categoryData = $state<CategorySpending[]>([]);
  let paymentMethodData = $state<PaymentMethodSpending[]>([]);
  let sankeyData = $state<SankeyData | null>(null);
  let filteredTx = $state<Transaction[]>([]);

  let primaryCurrency = $state('USD');

  // Computed Active Filter Counter
  let activeFilterCount = $derived.by(() => {
    let cnt = 0;
    if (datePreset !== 'this_month') cnt++;
    if (filterType !== 'all') cnt++;
    if (filterCategory) cnt++;
    if (filterPaymentMethod) cnt++;
    if (filterTag) cnt++;
    if (filterFrom || filterTo) cnt++;
    if (minAmount || maxAmount) cnt++;
    if (search) cnt++;
    return cnt;
  });

  // Calculate totals from filtered transactions
  let totalIncome = $derived.by(() => {
    return filteredTx.filter(t => t.type === 'income').reduce((s, t) => s + (t.amount || 0), 0);
  });

  let totalExpense = $derived.by(() => {
    return filteredTx.filter(t => t.type === 'expense').reduce((s, t) => s + (t.amount || 0), 0);
  });

  let netCashflow = $derived(totalIncome - totalExpense);

  let savingsRate = $derived.by(() => {
    if (totalIncome <= 0) return 0;
    return Math.max(0, Math.round((netCashflow / totalIncome) * 100));
  });

  let avgExpenseSize = $derived.by(() => {
    const expenses = filteredTx.filter(t => t.type === 'expense');
    if (expenses.length === 0) return 0;
    return totalExpense / expenses.length;
  });

  let dailyAvgSpend = $derived.by(() => {
    const expenses = filteredTx.filter(t => t.type === 'expense');
    if (expenses.length === 0) return 0;
    const dates = new Set(expenses.map(t => t.date));
    return totalExpense / Math.max(1, dates.size);
  });

  let topSingleExpense = $derived.by(() => {
    const expenses = filteredTx.filter(t => t.type === 'expense');
    if (expenses.length === 0) return null;
    return expenses.reduce((prev, curr) => (curr.amount > prev.amount) ? curr : prev);
  });

  let topPaymentMethodName = $derived.by(() => {
    if (paymentMethodData.length === 0) return 'None';
    return paymentMethodData[0].paymentMethodName;
  });

  // Chart 1: 6-Month Cashflow Trend (Chart.js)
  let trendChartData = $derived.by(() => {
    $autoConvert; $activeTargetCurrency;
    return {
      labels: trends.map(t => t.label),
      datasets: [
        {
          label: 'Income',
          data: trends.map(t => formatAmountWithConversion(t.income, t.currency || summary?.currency || $settings?.currency || 'USD').amount),
          borderColor: '#10B981',
          backgroundColor: 'rgba(16, 185, 129, 0.12)',
          fill: true,
          tension: 0.4,
          pointRadius: 4,
          pointBackgroundColor: '#10B981',
        },
        {
          label: 'Expenses',
          data: trends.map(t => formatAmountWithConversion(t.expenses, t.currency || summary?.currency || $settings?.currency || 'USD').amount),
          borderColor: '#EF4444',
          backgroundColor: 'rgba(239, 68, 68, 0.12)',
          fill: true,
          tension: 0.4,
          pointRadius: 4,
          pointBackgroundColor: '#EF4444',
        },
      ],
    };
  });

  // Chart 2: Category Spending Doughnut (Chart.js)
  let categoryChartData = $derived.by(() => {
    $autoConvert; $activeTargetCurrency;
    const topCats = categoryData.slice(0, 8);
    return {
      labels: topCats.map(c => c.categoryName ?? 'Uncategorized'),
      datasets: [{
        data: topCats.map(c => formatAmountWithConversion(c.total, summary?.currency || $settings?.currency || 'USD').amount),
        backgroundColor: topCats.map((c, i) => c.categoryColor || ['#6366F1','#10B981','#F59E0B','#EF4444','#0EA5E9','#8B5CF6','#EC4899','#14B8A6'][i % 8]),
        borderWidth: 0,
        hoverOffset: 6,
      }],
    };
  });

  // Chart 3: Payment Method Horizontal Bar (Chart.js)
  let paymentMethodChartData = $derived.by(() => {
    $autoConvert; $activeTargetCurrency;
    const topPms = paymentMethodData.slice(0, 8);
    return {
      labels: topPms.map(pm => pm.paymentMethodName),
      datasets: [{
        label: 'Spending',
        data: topPms.map(pm => formatAmountWithConversion(pm.total, summary?.currency || $settings?.currency || 'USD').amount),
        backgroundColor: topPms.map((pm, i) => pm.paymentMethodColor || ['#3B82F6','#10B981','#8B5CF6','#F59E0B','#EF4444','#EC4899','#14B8A6','#6366F1'][i % 8]),
        borderRadius: 6,
      }],
    };
  });

  let lineChartOptions = $derived<any>({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top',
        labels: { color: '#94a3b8', font: { family: 'Inter', size: 12 }, usePointStyle: true, boxWidth: 8 },
      },
      tooltip: {
        backgroundColor: '#1e293b',
        titleColor: '#f8fafc',
        bodyColor: '#cbd5e1',
        borderColor: '#334155',
        borderWidth: 1,
        padding: 10,
      },
    },
    scales: {
      x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#64748b', font: { size: 11 } } },
      y: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#64748b', font: { size: 11 } } },
    },
  });

  let doughnutChartOptions = $derived<any>({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'right',
        labels: { color: '#94a3b8', font: { family: 'Inter', size: 12 }, usePointStyle: true, boxWidth: 8 },
      },
      tooltip: {
        backgroundColor: '#1e293b',
        titleColor: '#f8fafc',
        bodyColor: '#cbd5e1',
        borderColor: '#334155',
        borderWidth: 1,
        padding: 10,
      },
    },
    cutout: '68%',
  });

  let barChartOptions = $derived<any>({
    responsive: true,
    maintainAspectRatio: false,
    indexAxis: 'y',
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: '#1e293b',
        titleColor: '#f8fafc',
        bodyColor: '#cbd5e1',
        borderColor: '#334155',
        borderWidth: 1,
        padding: 10,
      },
    },
    scales: {
      x: { grid: { color: 'rgba(255,255,255,0.04)' }, ticks: { color: '#64748b', font: { size: 11 } } },
      y: { grid: { display: false }, ticks: { color: '#94a3b8', font: { size: 12 } } },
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
      if (search) queryParams.search = search;
      if (minAmount) queryParams.minAmount = minAmount;
      if (maxAmount) queryParams.maxAmount = maxAmount;
      if (sortBy) queryParams.sortBy = sortBy;
      queryParams.limit = '200'; // Maximum allowed limit by API schema

      const periodForSummary = datePreset === 'quarterly' ? 'quarterly' : datePreset === 'yearly' ? 'yearly' : 'monthly';

      const [sumRes, trendRes, catRes, pmRes, snkRes, txRes] = await Promise.all([
        api.analytics.summary(periodForSummary),
        api.analytics.trends(6),
        api.analytics.spendingByCategory({ ...queryParams, type: filterType === 'all' ? 'expense' : filterType }),
        api.analytics.spendingByPaymentMethod({ ...queryParams, type: filterType === 'all' ? 'expense' : filterType }),
        api.analytics.sankey(periodForSummary).catch(() => null),
        api.transactions.list(queryParams),
      ]);

      summary = sumRes;
      trends = trendRes ?? [];
      categoryData = catRes.data ?? [];
      paymentMethodData = pmRes.data ?? [];
      sankeyData = snkRes;
      filteredTx = txRes.data ?? [];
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

  function resetAllFilters() {
    datePreset = 'this_month';
    filterType = 'all';
    filterCategory = '';
    filterPaymentMethod = '';
    filterTag = '';
    filterFrom = '';
    filterTo = '';
    minAmount = '';
    maxAmount = '';
    search = '';
    sortBy = 'date_desc';
    fetchAnalytics();
  }

  function exportCSV() {
    if (filteredTx.length === 0) {
      toasts.info('No transactions to export');
      return;
    }
    const headers = ['ID', 'Date', 'Type', 'Amount', 'Currency', 'Category', 'Payment Method', 'Description', 'Tags'];
    const rows = filteredTx.map(t => [
      t.id,
      t.date,
      t.type,
      t.amount,
      t.currency,
      `"${(t.categoryName || '').replace(/"/g, '""')}"`,
      `"${(t.paymentMethodName || '').replace(/"/g, '""')}"`,
      `"${(t.description || '').replace(/"/g, '""')}"`,
      `"${(t.tags || []).join(', ')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `financial-analytics-${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toasts.success('CSV Export downloaded');
  }

  onMount(async () => {
    mounted = true;
    await loadInitialOptions();
    await fetchAnalytics();
  });
</script>

<div class="page">
  <!-- Page Header -->
  <div class="page-header">
    <div>
      <h1 class="page-title">Analytics & Insights</h1>
      <p class="text-muted text-sm">Comprehensive overview of cash flows, category spending, payment method distribution, and trends.</p>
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

  <!-- Time Horizon Segmented Control -->
  <div class="mb-4">
    <SegmentedControl
      options={periodOptions}
      bind:value={datePreset}
      onchange={handlePresetChange}
      scrollable={true}
    />
  </div>

  <!-- Comprehensive Filters Toolbar Card -->
  <div class="card p-4 mb-6 filter-card">
    <div class="filter-grid">
      <!-- Flow Type -->
      <div class="filter-group">
        <label class="filter-label" for="an-type">Flow Type</label>
        <select id="an-type" class="form-input" bind:value={filterType} onchange={() => fetchAnalytics()}>
          <option value="all">All Cash Flows</option>
          <option value="expense">Expenses Only</option>
          <option value="income">Income Only</option>
        </select>
      </div>

      <!-- Category -->
      <div class="filter-group">
        <label class="filter-label" for="an-category">Category</label>
        <select id="an-category" class="form-input" bind:value={filterCategory} onchange={() => fetchAnalytics()}>
          <option value="">All Categories</option>
          {#each categoriesList as cat}
            <option value={cat.id}>{cat.name}</option>
          {/each}
        </select>
      </div>

      <!-- Payment Method -->
      <div class="filter-group">
        <label class="filter-label" for="an-pm">Payment Method</label>
        <select id="an-pm" class="form-input" bind:value={filterPaymentMethod} onchange={() => fetchAnalytics()}>
          <option value="">All Payment Methods</option>
          {#each paymentMethodsList as pm}
            <option value={pm.id}>{pm.name}</option>
          {/each}
        </select>
      </div>

      <!-- Tag Filter -->
      <div class="filter-group">
        <label class="filter-label" for="an-tag">Tag</label>
        <input id="an-tag" type="text" class="form-input" placeholder="e.g. tax, work, vacation" bind:value={filterTag} onchange={() => fetchAnalytics()} />
      </div>

      <!-- Min Amount -->
      <div class="filter-group">
        <label class="filter-label" for="an-min">Min Amount</label>
        <input id="an-min" type="number" step="0.01" class="form-input" placeholder="0.00" bind:value={minAmount} onchange={() => fetchAnalytics()} />
      </div>

      <!-- Max Amount -->
      <div class="filter-group">
        <label class="filter-label" for="an-max">Max Amount</label>
        <input id="an-max" type="number" step="0.01" class="form-input" placeholder="Max" bind:value={maxAmount} onchange={() => fetchAnalytics()} />
      </div>

      <!-- Keyword Search -->
      <div class="filter-group search-group">
        <label class="filter-label" for="an-search">Search Keyword</label>
        <input id="an-search" type="text" class="form-input" placeholder="Description or notes..." bind:value={search} onchange={() => fetchAnalytics()} />
      </div>

      <!-- Sort By -->
      <div class="filter-group">
        <label class="filter-label" for="an-sort">Sort By</label>
        <select id="an-sort" class="form-input" bind:value={sortBy} onchange={() => fetchAnalytics()}>
          <option value="date_desc">Date (Newest)</option>
          <option value="date_asc">Date (Oldest)</option>
          <option value="amount_desc">Amount (Highest)</option>
          <option value="amount_asc">Amount (Lowest)</option>
        </select>
      </div>
    </div>

    {#if datePreset === 'custom'}
      <div class="custom-date-row">
        <div class="filter-group">
          <label class="filter-label" for="an-from">From Date</label>
          <input id="an-from" type="date" class="form-input" bind:value={filterFrom} onchange={() => fetchAnalytics()} />
        </div>
        <div class="filter-group">
          <label class="filter-label" for="an-to">To Date</label>
          <input id="an-to" type="date" class="form-input" bind:value={filterTo} onchange={() => fetchAnalytics()} />
        </div>
      </div>
    {/if}
  </div>

  {#if loading}
    <div class="loading-box">
      <LoadingSpinner size={36} />
    </div>
  {:else}
    <!-- KPI Stat Cards Row (Matching Dashboard System) -->
    <div class="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
      <StatCard
        label="Total Income"
        value={formatCurrency(totalIncome, primaryCurrency)}
        accent="#10B981"
        loading={false}
      />
      <StatCard
        label="Total Expenses"
        value={formatCurrency(totalExpense, primaryCurrency)}
        accent="#EF4444"
        loading={false}
      />
      <StatCard
        label="Net Savings / Cashflow"
        value={formatCurrency(netCashflow, primaryCurrency)}
        accent="#6366F1"
        loading={false}
      />
      <StatCard
        label="Savings Rate"
        value={`${savingsRate}%`}
        accent="#8B5CF6"
        loading={false}
      />
    </div>

    <!-- Interactive Cash Flow Sankey Diagram Card -->
    {#if sankeyData && (sankeyData.sources.length > 0 || sankeyData.destinations.length > 0)}
      <div class="card p-5 mb-6">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Visual Money Flow Diagram</h3>
            <p class="text-xs text-muted">Interactive map tracing funds from income sources into category destinations</p>
          </div>
        </div>
        <SankeyDiagram data={sankeyData} />
      </div>
    {/if}

    <!-- 2-Column Core Charts Grid (Chart.js) -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
      <!-- 6-Month Cashflow Trends -->
      <div class="card p-5">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Cash Flow Trends</h3>
            <p class="text-xs text-muted">Monthly comparison of income vs expenses</p>
          </div>
        </div>
        <div style="height: 260px;">
          <Chart type="line" data={trendChartData} options={lineChartOptions} />
        </div>
      </div>

      <!-- Category Spending Breakdown -->
      <div class="card p-5">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Category Breakdown</h3>
            <p class="text-xs text-muted">Top spending categories in current filter selection</p>
          </div>
        </div>
        {#if categoryData.length === 0}
          <p class="text-sm text-muted text-center py-12">No category data matching active filters.</p>
        {:else}
          <div style="height: 260px;">
            <Chart type="doughnut" data={categoryChartData} options={doughnutChartOptions} />
          </div>
        {/if}
      </div>
    </div>

    <!-- 2-Column Secondary Grid: Payment Methods & Financial Insights Leaderboards -->
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
      <!-- Payment Method Breakdown (Horizontal Bar) -->
      <div class="card p-5">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Payment Method Distribution</h3>
            <p class="text-xs text-muted">Spending breakdown by payment method or wallet</p>
          </div>
        </div>
        {#if paymentMethodData.length === 0}
          <p class="text-sm text-muted text-center py-12">No payment method data matching active filters.</p>
        {:else}
          <div style="height: 240px;">
            <Chart type="bar" data={paymentMethodChartData} options={barChartOptions} />
          </div>
        {/if}
      </div>

      <!-- Financial Insights & Leaderboard Card -->
      <div class="card p-5">
        <div class="flex-between mb-4">
          <div>
            <h3 class="text-base font-semibold">Financial Highlights</h3>
            <p class="text-xs text-muted">Key analytical metrics for selected timeframe</p>
          </div>
        </div>

        <div class="highlights-grid">
          <div class="highlight-item">
            <span class="highlight-label">Highest Single Expense</span>
            {#if topSingleExpense}
              <span class="highlight-val font-semibold text-expense">{formatCurrency(topSingleExpense.amount, topSingleExpense.currency)}</span>
              <span class="highlight-sub truncate">{topSingleExpense.description}</span>
            {:else}
              <span class="highlight-val text-muted">—</span>
            {/if}
          </div>

          <div class="highlight-item">
            <span class="highlight-label">Avg Transaction Size</span>
            <span class="highlight-val font-semibold">{formatCurrency(avgExpenseSize, primaryCurrency)}</span>
            <span class="highlight-sub">Per expense entry</span>
          </div>

          <div class="highlight-item">
            <span class="highlight-label">Daily Spending Rate</span>
            <span class="highlight-val font-semibold">{formatCurrency(dailyAvgSpend, primaryCurrency)}</span>
            <span class="highlight-sub">Average per active day</span>
          </div>

          <div class="highlight-item">
            <span class="highlight-label">Top Payment Method</span>
            <span class="highlight-val font-semibold">{topPaymentMethodName}</span>
            <span class="highlight-sub">{paymentMethodData[0]?.count ?? 0} transactions</span>
          </div>
        </div>
      </div>
    </div>

    <!-- Filtered Transactions Explorer Data Table -->
    <div class="card p-5">
      <div class="flex-between mb-4">
        <div>
          <h3 class="text-base font-semibold">Filtered Transactions ({filteredTx.length})</h3>
          <p class="text-xs text-muted">Complete transaction records matching current filters</p>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick={exportCSV}>
          Download CSV
        </button>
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
                        {tx.categoryName}
                      </span>
                    {:else}
                      <span class="text-muted text-xs">—</span>
                    {/if}
                  </td>
                  <td>
                    {#if tx.paymentMethodName}
                      <span class="badge badge-default" style="border-color:{tx.paymentMethodColor || '#3B82F6'}40;background:{tx.paymentMethodColor || '#3B82F6'}15;color:var(--color-text-primary);display:inline-flex;align-items:center;gap:4px;">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" /></svg>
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
                  <td style="text-align: right; font-weight: 600;" class={tx.type === 'income' ? 'text-income' : ''}>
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
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 12px;
  }

  .custom-date-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-top: 12px;
    padding-top: 12px;
    border-top: 1px dashed var(--color-border);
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

  .loading-box {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 80px;
  }

  .highlights-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    height: 100%;
    align-content: center;
  }

  .highlight-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px;
    background: var(--color-bg-hover);
    border-radius: var(--radius);
    border: 1px solid var(--color-border);
  }

  .highlight-label {
    font-size: 0.75rem;
    color: var(--color-text-muted);
  }

  .highlight-val {
    font-size: 1.1rem;
  }

  .highlight-sub {
    font-size: 0.72rem;
    color: var(--color-text-muted);
  }
</style>
