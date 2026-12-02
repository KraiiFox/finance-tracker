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
  import CountUp from '$lib/components/ui/CountUp.svelte';
  import { chartTheme, baseTooltip } from '$lib/theme';
  import { auth } from '$lib/stores';
  import { askAssistant } from '$lib/stores/assistant';
  import QuickAddModal from '$lib/components/ui/QuickAddModal.svelte';
  import TransactionDetailSheet from '$lib/components/ui/TransactionDetailSheet.svelte';
  import TransactionModal from '$lib/components/ui/TransactionModal.svelte';

  let loading = $state(true);
  let mounted = $state(false);
  let summary = $state<AnalyticsSummary | null>(null);
  let trends = $state<TrendData[]>([]);
  let categoryData = $state<SpendingByCategoryResponse | null>(null);
  let sankeyData = $state<SankeyData | null>(null);
  let recentTx = $state<Transaction[]>([]);
  let insights = $state<Insight[]>([]);
  let upcomingBills = $state<RecurringBill[]>([]);

  let detailTx = $state<Transaction | null>(null);
  let showDetail = $state(false);
  let editTx = $state<Transaction | null>(null);
  let showEdit = $state(false);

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
          borderColor: $chartTheme.income,
          backgroundColor: $chartTheme.incomeFill,
          fill: true,
          tension: 0.4,
          borderWidth: 3,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBorderWidth: 2,
          pointHoverBorderColor: $chartTheme.surface,
          pointBackgroundColor: $chartTheme.income,
        },
        {
          label: 'Expenses',
          data: trends.map(t => formatAmountWithConversion(t.expenses, t.currency || summary?.currency || $settings?.currency || 'USD').amount),
          borderColor: $chartTheme.expense,
          backgroundColor: $chartTheme.expenseFill,
          fill: true,
          tension: 0.4,
          borderWidth: 3,
          pointRadius: 0,
          pointHoverRadius: 5,
          pointHoverBorderWidth: 2,
          pointHoverBorderColor: $chartTheme.surface,
          pointBackgroundColor: $chartTheme.expense,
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
        backgroundColor: $chartTheme.palette.slice(0, 8),
        borderWidth: 0,
        borderRadius: 8,
        spacing: 3,
        hoverOffset: 6,
      }],
    };
  });

  let chartOptions = $derived<any>({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 700, easing: 'easeOutQuart' },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...baseTooltip($chartTheme),
        callbacks: {
          label: (ctx: any) => ` ${ctx.dataset.label}: ${formatCurrency(ctx.parsed.y ?? ctx.parsed)}`
        }
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: $chartTheme.textMuted, font: { size: 11, family: 'Manrope' } },
        border: { display: false },
      },
      y: {
        grid: { color: $chartTheme.grid, drawTicks: false },
        ticks: {
          color: $chartTheme.textMuted,
          padding: 8,
          maxTicksLimit: 5,
          font: { size: 11, family: 'Manrope' },
          callback: (v: any) => {
            const num = Number(v);
            if (isNaN(num)) return v;
            if (Math.abs(num) >= 1000) {
              return `${(num / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })}k`;
            }
            return `${num}`;
          }
        },
        border: { display: false },
      }
    }
  });

  let doughnutOptions = $derived<any>({
    responsive: true,
    maintainAspectRatio: false,
    cutout: '68%',
    animation: { animateRotate: true, duration: 800, easing: 'easeOutQuart' },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...baseTooltip($chartTheme),
        callbacks: {
          label: (ctx: any) => ` ${ctx.label}: ${formatCurrency(ctx.parsed)}`
        }
      },
    },
  });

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

  let cur = $derived(summary?.currency || $settings?.currency);
  let fmtMoney = $derived.by(() => { $autoConvert; $activeTargetCurrency; const c = cur; return (n: number) => formatCurrency(n, c); });
  let rate = $derived(Math.max(0, Math.min(100, Number(summary?.savingsRate ?? 0))));

  let greeting = $derived.by(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  });
  let firstName = $derived(($auth.user?.displayName ?? '').split(' ')[0]);

  function fmtDate(d: string) {
    const dt = new Date(d + 'T00:00:00');
    return isNaN(dt.getTime()) ? d : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  function daysUntil(d: string) {
    const ms = new Date(d + 'T00:00:00').getTime() - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00').getTime();
    const n = Math.round(ms / 86400000);
    return n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`;
  }

  let catRows = $derived((categoryData?.data ?? []).slice(0, 7));
  let catMax = $derived(Math.max(1, ...catRows.map((c) => c.percentage)));
  let dateRangeLabel = $derived.by(() => {
    const r = summary?.dateRange;
    if (!r) return periodLabels[$selectedPeriod];
    const f = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `${f(r.start.slice(0, 10))} – ${f(r.end.slice(0, 10))}`;
  });

  let quickAdd = $state<null | 'income' | 'expense'>(null);
  let billsDueTotal = $derived(upcomingBills.reduce((s, b) => s + b.amount, 0));

  // Activity grouped by day
  let activityGroups = $derived.by(() => {
    const out: { key: string; label: string; rows: Transaction[] }[] = [];
    const today = new Date(); today.setHours(0, 0, 0, 0);
    for (const tx of recentTx.slice(0, 8)) {
      let g = out[out.length - 1];
      if (!g || g.key !== tx.date) {
        const d = new Date(tx.date + 'T00:00:00');
        const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
        const label = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
        out.push((g = { key: tx.date, label, rows: [] }));
      }
      g.rows.push(tx);
    }
    return out;
  });
  const periodWord: Record<string, string> = { weekly: 'this week', monthly: 'this month', quarterly: 'this quarter', yearly: 'this year' };
</script>

<div class="page dashboard">
  <header class="page-header">
    <div class="page-title">
      <h1>{greeting}{firstName ? `, ${firstName}` : ''}</h1>
      <p>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>
    </div>
    <div class="page-actions">
      <SegmentedControl
        options={periodOptions}
        value={$selectedPeriod}
        onchange={(v) => selectedPeriod.set(v as any)}
        ariaLabel="Select period"
      />
    </div>
  </header>

  <div class="dash-grid">
    <div class="col">
      <!-- Hero -->
      <section class="hero-card" aria-label="Summary for {periodLabels[$selectedPeriod]}">
        <div class="hero-label">Saved {periodWord[$selectedPeriod]}</div>
        {#if loading && !summary}
          <div class="hero-skel"></div>
        {:else}
          <div class="hero-figure" class:neg={(summary?.netSavings ?? 0) < 0}>
            <CountUp value={summary?.netSavings ?? 0} format={fmtMoney} duration={900} />
          </div>
        {/if}
        <div class="hero-chip">
          {#if (summary?.netSavings ?? 0) >= 0}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
            You kept {Number(summary?.savingsRate ?? 0).toFixed(0)}% of what came in
          {:else}
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 5v14M5 12l7 7 7-7"/></svg>
            You spent more than came in
          {/if}
        </div>

        <dl class="hero-facts">
          <div><dt>Money in</dt><dd><CountUp value={summary?.totalIncome ?? 0} format={fmtMoney} /></dd></div>
          <div><dt>Money out</dt><dd><CountUp value={summary?.totalExpenses ?? 0} format={fmtMoney} /></dd></div>
          <div><dt>Bills next 7 days</dt><dd><CountUp value={billsDueTotal} format={fmtMoney} /></dd></div>
        </dl>

        <div class="hero-actions">
          <button class="pill-light" onclick={() => (quickAdd = 'income')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            Add money in
          </button>
          <button class="pill-coral" onclick={() => (quickAdd = 'expense')}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M5 12h14"/></svg>
            Log spending
          </button>
        </div>
      </section>

      <!-- Activity -->
      <section class="panel">
        <div class="panel-head">
          <h2>Activity</h2>
          <a href="/transactions" class="see-all">See all</a>
        </div>
        {#if loading && recentTx.length === 0}
          {#each [1,2,3,4,5] as _}
            <div class="row-skel"><span class="skeleton av"></span><span class="skeleton ln"></span></div>
          {/each}
        {:else if recentTx.length === 0}
          <div class="empty-state"><p>No activity yet. Tap “Log spending” to add your first entry.</p></div>
        {:else}
          {#each activityGroups as g, gi (g.key)}
            <div class="day-label" style="animation-delay:{gi * 50}ms">{g.label}</div>
            {#each g.rows as tx, i (tx.id)}
              <button type="button" class="act-row" style="animation-delay:{gi * 50 + i * 30}ms" onclick={() => { detailTx = tx; showDetail = true; }}>
                <span class="avatar" style="--c:{tx.categoryColor ?? 'var(--color-text-muted)'}">{(tx.description || '?').trim()[0]?.toUpperCase()}</span>
                <span class="act-main min-w-0">
                  <span class="act-title truncate">{tx.description}</span>
                  <span class="act-sub truncate">{tx.categoryName ?? 'Uncategorized'}{tx.locationName ? ' · 📍 ' + tx.locationName : tx.tags?.length ? ' · #' + tx.tags[0] : ''}</span>
                </span>
                <span class="act-amt" class:in={tx.type === 'income'}>{tx.type === 'income' ? '+' : ''}{formatCurrency(tx.amount, tx.currency)}</span>
              </button>
            {/each}
          {/each}
        {/if}
      </section>
    </div>

    <div class="col">
      <!-- Coming up -->
      <section class="panel">
        <div class="panel-head">
          <h2>Coming up</h2>
          <a href="/bills" class="see-all">Bills</a>
        </div>
        {#if loading && upcomingBills.length === 0}
          <div class="tiles"><div class="skeleton tile-skel"></div><div class="skeleton tile-skel"></div></div>
        {:else if upcomingBills.length === 0}
          <p class="quiet">Nothing due in the next 7 days. Nice.</p>
        {:else}
          <div class="tiles">
            {#each upcomingBills as bill, i (bill.id)}
              <a href="/bills" class="bill-tile" class:soon={i === 0} style="animation-delay:{i * 60}ms">
                <span class="bt-when">{daysUntil(bill.nextDueDate)}</span>
                <span class="bt-name truncate">{bill.name}</span>
                <span class="bt-amt">{formatCurrency(bill.amount, bill.currency)}</span>
              </a>
            {/each}
          </div>
        {/if}
      </section>

      <!-- Where it went -->
      <section class="panel">
        <div class="panel-head">
          <h2>Where it went</h2>
          <a href="/analytics" class="see-all">Insights</a>
        </div>
        {#if loading && !categoryData}
          <div class="skeleton" style="height:130px;border-radius:18px;"></div>
        {:else if catRows.length === 0}
          <p class="quiet">No spending {periodWord[$selectedPeriod]} yet.</p>
        {:else}
          <div class="donut-row">
            <div class="donut"><Chart type="doughnut" data={categoryChartData} options={doughnutOptions} height="100%" /></div>
            <ul class="legend-list">
              {#each catRows.slice(0, 5) as cat, i}
                <li style="animation-delay:{i * 50}ms">
                  <span class="dot" style="background:{$chartTheme.palette[i]}"></span>
                  <span class="truncate" style="flex:1">{cat.categoryName ?? 'Other'}</span>
                  <span class="pct">{cat.percentage}%</span>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </section>

      <!-- Trend -->
      <section class="panel">
        <div class="panel-head">
          <h2>Last 6 months</h2>
          <div class="legend">
            <span><i style="background:{$chartTheme.income}"></i>In</span>
            <span><i style="background:{$chartTheme.expense}"></i>Out</span>
          </div>
        </div>
        <div style="height: 180px; position: relative;">
          {#if loading && trends.length === 0}
            <div class="skeleton" style="width:100%;height:100%;border-radius:18px;"></div>
          {:else}
            <Chart type="line" data={trendChartData} options={chartOptions} height="180px" />
          {/if}
        </div>
      </section>

      {#if insights.length > 0}
        <section class="panel">
          <div class="panel-head"><h2>Good to know</h2></div>
          <ul class="notes">
            {#each insights as insight, i}
              <li class="note {insight.type}" style="animation-delay:{i * 60}ms">
                <span class="note-ic">
                  {#if insight.type === 'positive'}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12" /></svg>
                  {:else if insight.type === 'warning'}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M12 8v5M12 17h.01"/></svg>
                  {:else}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><path d="M12 16v-5M12 8h.01"/></svg>
                  {/if}
                </span>
                <div class="note-body">
                  <div class="note-title">{insight.title}</div>
                  <div class="note-msg">{insight.message}</div>
                </div>
                <button
                  class="note-ask"
                  onclick={() => askAssistant({ send: `Explain this from my dashboard, using my actual transactions, and tell me what I could do about it: "${insight.title}. ${insight.message}"` })}
                  aria-label="Ask the assistant why: {insight.title}"
                ><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>Why?</button>
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>
  </div>

  {#if sankeyData}
    <section class="panel">
      <div class="panel-head">
        <h2>Cash flow</h2>
        <span class="text-muted">{periodLabels[$selectedPeriod]}</span>
      </div>
      <SankeyDiagram data={sankeyData} />
    </section>
  {/if}
</div>

<TransactionDetailSheet
  open={showDetail}
  transaction={detailTx}
  onclose={() => (showDetail = false)}
  onedit={(tx) => { showDetail = false; editTx = tx; showEdit = true; }}
/>
<TransactionModal open={showEdit} transactionToEdit={editTx} onclose={() => { showEdit = false; editTx = null; }} onSuccess={load} />

<QuickAddModal open={quickAdd !== null} initialType={quickAdd ?? 'expense'} onclose={() => (quickAdd = null)} onSuccess={load} />

<style>
  .dash-grid { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr); gap: 24px; align-items: start; }
  .col { display: flex; flex-direction: column; gap: 24px; min-width: 0; }

  /* Hero */
  .hero-card { animation: heroIn 0.6s var(--ease-out) both; }
  @keyframes heroIn { from { opacity: 0; transform: translateY(10px) scale(0.985); } to { opacity: 1; transform: none; } }
  .hero-figure.neg { color: #FFD2C4; }
  .hero-skel { height: 58px; width: 60%; margin-top: 8px; border-radius: 14px; background: rgba(255,255,255,0.12); animation: pulse 1.4s ease-in-out infinite; }
  .hero-facts { display: flex; flex-wrap: wrap; gap: 16px 40px; margin-top: 28px; }
  .hero-facts dt { font-size: 0.893rem; opacity: 0.7; font-weight: 600; }
  .hero-facts dd { font-size: 1.429rem; font-weight: 800; letter-spacing: -0.03em; margin-top: 2px; }
  .hero-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 28px; }
  .pill-light, .pill-coral {
    display: inline-flex; align-items: center; gap: 8px;
    height: 46px; padding: 0 22px;
    border-radius: 999px;
    white-space: nowrap;
    font-weight: 800; font-size: 0.964rem;
    transition: transform 0.2s var(--ease-spring), box-shadow 0.2s ease, filter 0.2s ease;
  }
  .pill-light { background: #fff; color: #0E3B37; }
  .pill-coral { background: var(--color-coral); color: var(--color-on-coral); }
  .pill-light:hover, .pill-coral:hover { transform: translateY(-2px); box-shadow: 0 10px 22px -10px rgba(0,0,0,0.5); }
  .pill-light:active, .pill-coral:active { transform: scale(0.95); }
  .pill-coral:hover { filter: brightness(1.05); }

  .see-all { font-weight: 800; color: var(--color-accent); font-size: 0.929rem; transition: opacity 0.15s ease; }
  .see-all:hover { opacity: 0.75; }
  .quiet { color: var(--color-text-muted); font-weight: 500; }

  /* Activity */
  .day-label {
    font-size: 0.786rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--color-text-muted);
    margin: 18px 0 4px;
    animation: fadeIn 0.3s var(--ease-out) both;
  }
  .day-label:first-of-type { margin-top: 4px; }
  .act-row {
    display: flex;
    align-items: center;
    gap: 14px;
    width: calc(100% + 20px);
    padding: 9px 10px;
    margin: 0 -10px;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    border-radius: 18px;
    transition: background-color 0.15s ease;
    animation: fadeIn 0.35s var(--ease-out) both;
  }
  .act-row:hover { background: var(--color-bg-hover); }
  .avatar {
    width: 44px; height: 44px; border-radius: 50%; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-weight: 800; font-size: 1rem;
    color: color-mix(in srgb, var(--c) 80%, var(--color-text-primary));
    background: color-mix(in srgb, var(--c) 16%, var(--color-bg-card));
    transition: transform 0.25s var(--ease-spring);
  }
  .act-row:hover .avatar { transform: scale(1.08) rotate(-6deg); }
  .act-main { display: flex; flex-direction: column; flex: 1; }
  .act-title { font-weight: 700; }
  .act-sub { font-size: 0.857rem; color: var(--color-text-muted); font-weight: 500; }
  .act-amt { font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .act-amt.in { color: var(--color-income); }
  .row-skel { display: flex; align-items: center; gap: 14px; padding: 9px 0; }
  .row-skel .av { width: 44px; height: 44px; border-radius: 50%; }
  .row-skel .ln { flex: 1; height: 18px; border-radius: 9px; }

  /* Coming up tiles */
  .tiles { display: flex; gap: 12px; overflow-x: auto; padding: 2px 2px 6px; margin: -2px; scrollbar-width: none; }
  .tiles::-webkit-scrollbar { display: none; }
  .bill-tile {
    flex: 0 0 136px;
    display: flex; flex-direction: column;
    background: var(--color-bg-elevated);
    border-radius: 20px;
    padding: 14px;
    animation: fadeIn 0.35s var(--ease-out) both;
    transition: transform 0.25s var(--ease-spring), box-shadow 0.2s ease;
  }
  .bill-tile:hover { transform: translateY(-3px); box-shadow: var(--shadow); }
  .bill-tile.soon { background: var(--color-coral-subtle); }
  .bt-when { font-size: 0.821rem; font-weight: 800; color: var(--color-text-muted); }
  .bill-tile.soon .bt-when { color: var(--color-expense); }
  .bt-name { font-weight: 800; margin-top: 22px; }
  .bt-amt { color: var(--color-text-secondary); font-weight: 600; font-variant-numeric: tabular-nums; }
  .tile-skel { flex: 0 0 136px; height: 104px; border-radius: 20px; }

  /* Donut */
  .donut-row { display: flex; align-items: center; gap: 20px; }
  .donut { width: 124px; height: 124px; flex-shrink: 0; }
  .legend-list { list-style: none; flex: 1; display: flex; flex-direction: column; gap: 9px; min-width: 0; font-weight: 600; }
  .legend-list li { display: flex; align-items: center; gap: 10px; animation: fadeIn 0.3s var(--ease-out) both; }
  .dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  .pct { font-variant-numeric: tabular-nums; font-weight: 800; }

  .legend { display: flex; gap: 14px; font-size: 0.857rem; font-weight: 700; color: var(--color-text-secondary); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }

  /* Notes */
  .notes { list-style: none; display: flex; flex-direction: column; gap: 14px; }
  .note { display: flex; gap: 12px; animation: fadeIn 0.3s var(--ease-out) both; }
  .note-ic { width: 30px; height: 30px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--color-info-subtle); color: var(--color-info); }
  .note.positive .note-ic { background: var(--color-income-subtle); color: var(--color-income); }
  .note.warning .note-ic { background: var(--color-warning-subtle); color: var(--color-warning); }
  .note-title { font-weight: 800; }
  .note-body { flex: 1; min-width: 0; }
  .note-ask {
    flex-shrink: 0; align-self: center;
    display: inline-flex; align-items: center; gap: 5px;
    height: 28px; padding: 0 10px; border-radius: 999px;
    font-size: 0.75rem; font-weight: 800;
    background: var(--color-bg-elevated); color: var(--color-text-secondary);
    transition: background-color 0.15s ease, color 0.15s ease;
  }
  .note-ask:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
  .note-ask :global(svg) { color: var(--color-coral); }
  .note-msg { font-size: 0.893rem; color: var(--color-text-secondary); font-weight: 500; margin-top: 1px; }

  @media (max-width: 1100px) { .dash-grid { grid-template-columns: 1fr; } }
  @media (max-width: 768px) {
    .page-header .page-actions :global(.segmented) { width: 100%; }
    .page-header .page-actions :global(.seg-btn) { flex: 1; }
    .hero-facts { gap: 12px 24px; }
    .hero-facts dd { font-size: 1.143rem; }
    .pill-light, .pill-coral { flex: 1; justify-content: center; padding: 0 12px; font-size: 0.893rem; white-space: nowrap; }
  }
</style>
