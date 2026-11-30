<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { DeepReport } from '$lib/api/client';
  import { toasts, formatCurrency, autoConvert, activeTargetCurrency } from '$lib/stores';
  import { chartTheme, baseTooltip } from '$lib/theme';
  import Chart from '$lib/components/charts/Chart.svelte';
  import CountUp from '$lib/components/ui/CountUp.svelte';

  // Early in a month there is little to analyse, so open on last month.
  const now = new Date();
  const ymOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const thisYm = ymOf(now);
  let month = $state(now.getDate() <= 5 ? ymOf(new Date(now.getFullYear(), now.getMonth() - 1, 1)) : thisYm);

  // Raw (non-proxied): the report is replaced wholesale, and Chart.js needs to
  // instrument the plain arrays it is given.
  let report = $state.raw<DeepReport | null>(null);
  let loading = $state(true);
  let reqId = 0;

  async function load() {
    const id = ++reqId;
    loading = true;
    try {
      const r = await api.analytics.deep(month);
      if (id === reqId) report = r;
    } catch (err: unknown) {
      toasts.error('Failed to load analytics', err instanceof Error ? err.message : '');
    } finally {
      if (id === reqId) loading = false;
    }
  }
  onMount(load);

  function shift(delta: number) {
    const [y, m] = month.split('-').map(Number);
    month = ymOf(new Date(y, m - 1 + delta, 1));
    load();
  }

  // ── Formatting ───────────────────────────────────────────────
  let money = $derived.by(() => {
    $autoConvert; $activeTargetCurrency;
    const c = report?.currency;
    return (n: number) => formatCurrency(n, c);
  });
  const monthLabel = (ym: string, opts: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) => {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m - 1, 1).toLocaleDateString(undefined, opts);
  };
  const shortDate = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let mName = $derived(monthLabel(month, { month: 'long' }));
  let h = $derived(report?.headline);

  // ── Hero mini bars (12 months of spending) ───────────────────
  let heroBars = $derived.by(() => {
    const ms = report?.monthly ?? [];
    const max = Math.max(1, ...ms.map((m) => m.expenses));
    return ms.map((m) => ({ ym: m.ym, h: Math.max(3, (m.expenses / max) * 100), focus: m.ym === month, label: monthLabel(m.ym, { month: 'short' }), value: m.expenses }));
  });

  // ── Pace chart ───────────────────────────────────────────────
  let paceData = $derived.by(() => {
    const p = report?.pace;
    if (!p) return { labels: [], datasets: [] };
    const c = $chartTheme;
    return {
      labels: Array.from({ length: p.days }, (_, i) => String(i + 1)),
      datasets: [
        { label: mName, data: p.focus, borderColor: c.expense, backgroundColor: 'transparent', borderWidth: 3, tension: 0.3, pointRadius: 0, pointHoverRadius: 5, order: 0 },
        { label: 'Last month', data: p.previous, borderColor: c.textMuted, borderDash: [5, 5], borderWidth: 2, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, fill: false, order: 1 },
        { label: 'Typical', data: p.typical, borderColor: c.income, backgroundColor: c.incomeFill, borderWidth: 2, tension: 0.3, pointRadius: 0, pointHoverRadius: 4, fill: true, order: 2 },
      ],
    };
  });
  let lineOpts = $derived<any>({
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: { duration: 800, easing: 'easeOutQuart' },
    plugins: {
      legend: { display: false },
      tooltip: { ...baseTooltip($chartTheme), callbacks: { title: (it: any) => `Day ${it[0]?.label}`, label: (ctx: any) => ` ${ctx.dataset.label}: ${money(ctx.parsed.y)}` } },
    },
    scales: {
      x: { grid: { display: false }, border: { display: false }, ticks: { color: $chartTheme.textMuted, maxTicksLimit: 8, font: { family: 'Manrope', size: 11, weight: 600 } } },
      y: { grid: { color: $chartTheme.grid }, border: { display: false }, ticks: { color: $chartTheme.textMuted, maxTicksLimit: 5, font: { family: 'Manrope', size: 11, weight: 600 }, callback: (v: any) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : v) } },
    },
  });

  // ── 12-month combo chart ─────────────────────────────────────
  let yearData = $derived.by(() => {
    const ms = report?.monthly ?? [];
    const c = $chartTheme;
    return {
      labels: ms.map((m) => monthLabel(m.ym, { month: 'short' })),
      datasets: [
        { type: 'line', label: 'Net', data: ms.map((m) => m.net), borderColor: c.warning, backgroundColor: c.warning, borderWidth: 2.5, tension: 0.35, pointRadius: 3, pointBackgroundColor: c.surface, pointBorderWidth: 2, order: 0 },
        { type: 'bar', label: 'Income', data: ms.map((m) => m.income), backgroundColor: c.income, borderRadius: 8, borderSkipped: false, maxBarThickness: 18, order: 1 },
        { type: 'bar', label: 'Spending', data: ms.map((m) => m.expenses), backgroundColor: c.expense, borderRadius: 8, borderSkipped: false, maxBarThickness: 18, order: 2 },
      ],
    };
  });
  let barOpts = $derived<any>({
    ...lineOpts,
    plugins: { legend: { display: false }, tooltip: { ...baseTooltip($chartTheme), callbacks: { label: (ctx: any) => ` ${ctx.dataset.label}: ${money(ctx.parsed.y)}` } } },
    scales: { ...lineOpts.scales, x: { ...lineOpts.scales.x, ticks: { ...lineOpts.scales.x.ticks, maxTicksLimit: 12 } } },
  });

  // ── Category movers ──────────────────────────────────────────
  let movers = $derived.by(() => {
    const cs = report?.categories ?? [];
    const maxAbs = Math.max(1, ...cs.map((c) => Math.abs(c.delta)));
    return cs.slice(0, 10).map((c) => {
      const max = Math.max(1, ...c.series);
      const pts = c.series.map((v, i) => `${(i / Math.max(1, c.series.length - 1)) * 100},${28 - (v / max) * 24}`).join(' ');
      return { ...c, barPct: (Math.abs(c.delta) / maxAbs) * 50, spark: pts };
    });
  });

  // ── Heatmap (weeks as columns) ───────────────────────────────
  let heat = $derived.by(() => {
    const cells = report?.heatmap ?? [];
    const max = Math.max(1, ...cells.map((c) => c.amount));
    const weeks: (typeof cells[number] & { lvl: number })[][] = [];
    for (const c of cells) {
      if (c.dow === 0 || weeks.length === 0) weeks.push([]);
      const lvl = c.amount <= 0 ? 0 : Math.min(4, Math.ceil((Math.sqrt(c.amount) / Math.sqrt(max)) * 4));
      weeks[weeks.length - 1].push({ ...c, lvl });
    }
    return weeks;
  });
  let weekdayMax = $derived(Math.max(1, ...(report?.weekdays ?? []).map((w) => w.average)));
  let merchantMax = $derived(Math.max(1, ...(report?.merchants ?? []).map((m) => m.total)));
  let recurringYear = $derived((report?.recurring ?? []).filter((r) => !r.possiblyCancelled).reduce((s, r) => s + r.annualCost, 0));

  // ── Export ───────────────────────────────────────────────────
  function exportCSV() {
    if (!report) return;
    const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines: string[] = [];
    lines.push(`Analytics report,${q(monthLabel(report.month))},Currency,${report.currency}`, '');
    lines.push('Month,Income,Spending,Net,Transactions');
    report.monthly.forEach((m) => lines.push([m.ym, m.income, m.expenses, m.net, m.count].join(',')));
    lines.push('', 'Category,This month,Previous month,Typical (3-mo avg),Change,Change %,Share %');
    report.categories.forEach((c) => lines.push([q(c.name), c.current, c.previous, c.typical, c.delta, c.deltaPct ?? '', c.share].join(',')));
    lines.push('', 'Merchant (90 days),Visits,Total,Average ticket,Share %,Last seen');
    report.merchants.forEach((m) => lines.push([q(m.name), m.visits, m.total, m.averageTicket, m.share, m.lastDate].join(',')));
    lines.push('', 'Recurring charge,Latest amount,Per year,Annual cost,Tracked as bill,Price change %,Last seen');
    report.recurring.forEach((r) => lines.push([q(r.name), r.amount, r.perYear, r.annualCost, r.tracked ? 'yes' : 'no', r.priceChange, r.lastDate].join(',')));
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `analytics-${report.month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    toasts.success('Report exported');
  }
</script>

<div class="page analytics">
  <header class="page-header">
    <div class="page-title">
      <h1>Analytics</h1>
      <p>What changed, what repeats, and what to do about it.</p>
    </div>
    <div class="page-actions">
      <div class="month-switch" role="group" aria-label="Choose month">
        <button class="ms-btn" onclick={() => shift(-1)} aria-label="Previous month">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        {#key month}<span class="ms-label">{monthLabel(month)}</span>{/key}
        <button class="ms-btn" onclick={() => shift(1)} disabled={month >= thisYm} aria-label="Next month">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
      <button class="btn btn-secondary" onclick={exportCSV} disabled={!report}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        Export
      </button>
    </div>
  </header>

  {#if !report && loading}
    <div class="hero-card skel-hero"></div>
    <div class="ins-grid">{#each [1,2,3] as _}<div class="skeleton" style="height:120px;border-radius:22px"></div>{/each}</div>
  {:else if report && h}
    <div class="report" class:dim={loading}>
      <!-- Hero -->
      <section class="hero-card hero">
        <div class="hero-left">
          <div class="hero-label">{report.isCurrent ? `${mName} so far` : `Spent in ${mName}`}</div>
          <div class="hero-figure"><CountUp value={h.spent} format={money} duration={900} /></div>
          {#if report.isCurrent && report.pace.typicalTotal > 0 && report.pace.dayOfMonth >= 3}
            <div class="hero-chip">On pace for {money(report.pace.projected)} · usually {money(report.pace.typicalTotal)}</div>
          {:else if h.spendVsTypicalPct !== null}
            <div class="hero-chip">
              {#if h.spendVsTypicalPct >= 0}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
              {:else}
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M12 5v14M5 12l7 7 7-7"/></svg>
              {/if}
              {Math.abs(h.spendVsTypicalPct)}% {h.spendVsTypicalPct >= 0 ? 'above' : 'below'} your usual {money(h.typicalSpend)}
            </div>
          {:else}
            <div class="hero-chip">Not enough history yet to compare</div>
          {/if}
          <dl class="hero-facts">
            <div><dt>Came in</dt><dd>{money(h.income)}</dd></div>
            <div><dt>Kept</dt><dd>{h.income > 0 ? `${h.savingsRate}%` : '—'}</dd></div>
            <div><dt>Per day</dt><dd>{money(h.dailyAverage)}</dd></div>
            <div><dt>Transactions</dt><dd>{h.transactionCount}</dd></div>
          </dl>
        </div>
        <div class="hero-bars" aria-label="Spending over the last 12 months">
          {#each heroBars as b, i (b.ym)}
            <button class="hb" class:focus={b.focus} title="{monthLabel(b.ym)}: {money(b.value)}" onclick={() => { month = b.ym; load(); }}>
              <span class="hb-bar" style="height:{b.h}%; animation-delay:{i * 35}ms"></span>
              <span class="hb-lbl">{b.label[0]}</span>
            </button>
          {/each}
        </div>
      </section>

      {#if report.fxMissing.length > 0}
        <p class="fx-note">Live exchange rates were unavailable for {report.fxMissing.join(', ')}, so those amounts are counted unconverted.</p>
      {/if}

      <!-- Insights -->
      <section>
        <div class="sec-head"><h2>What stands out</h2><span class="muted">{report.insights.length} finding{report.insights.length === 1 ? '' : 's'}</span></div>
        {#if report.insights.length === 0}
          <div class="panel quiet-panel">Nothing unusual in {mName}. Add more transactions over time and patterns will show up here.</div>
        {:else}
          <div class="ins-grid">
            {#each report.insights as ins, i (ins.id)}
              <article class="insight {ins.tone}" style="animation-delay:{i * 60}ms">
                <span class="ins-ic" aria-hidden="true">
                  {#if ins.tone === 'warn'}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/></svg>
                  {:else if ins.tone === 'good'}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><polyline points="20 6 9 17 4 12"/></svg>
                  {:else}
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.3-4.3"/></svg>
                  {/if}
                </span>
                <h3>{ins.title}</h3>
                <p>{ins.body}</p>
                {#if ins.action}<a class="ins-action" href={ins.action.href}>{ins.action.label} <span>→</span></a>{/if}
              </article>
            {/each}
          </div>
        {/if}
      </section>

      <!-- Pace + budgets -->
      <div class="two">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Spending pace</h2>
              <p class="sub">Cumulative spending by day of the month</p>
            </div>
            <div class="legend">
              <span><i style="background:{$chartTheme.expense}"></i>{mName}</span>
              <span><i class="dash"></i>Last month</span>
              <span><i style="background:{$chartTheme.income}"></i>Typical</span>
            </div>
          </div>
          <div class="chart-box"><Chart type="line" data={paceData} options={lineOpts} height="100%" /></div>
          <div class="pace-foot">
            <div><span class="pf-l">{report.isCurrent ? `By day ${report.pace.dayOfMonth}` : 'Month total'}</span><strong>{money(report.pace.spentSoFar)}</strong></div>
            <div><span class="pf-l">Typical by then</span><strong>{money(report.isCurrent ? report.pace.typicalSoFar : report.pace.typicalTotal)}</strong></div>
            {#if report.isCurrent}<div><span class="pf-l">Projected</span><strong class="coral">{money(report.pace.projected)}</strong></div>{/if}
          </div>
        </section>

        <section class="panel">
          <div class="panel-head"><div><h2>Budgets</h2><p class="sub">{report.isCurrent ? 'Projected to month end' : `How ${mName} ended`}</p></div><a class="see" href="/budgets">Manage</a></div>
          {#if report.budgets.length === 0}
            <p class="quiet">No active budgets. <a href="/budgets" class="see">Create one</a> to get forecasts here.</p>
          {:else}
            <ul class="bud-list">
              {#each report.budgets as b, i (b.id)}
                {@const spentPct = Math.min(100, b.monthlyLimit > 0 ? (b.spent / b.monthlyLimit) * 100 : 0)}
                {@const projPct = Math.min(100, b.projectedPct)}
                <li style="animation-delay:{i * 50}ms">
                  <div class="bud-top"><span class="truncate">{b.name}</span><span class="bud-pct" class:over={b.projectedPct >= 100} class:near={b.projectedPct >= 85 && b.projectedPct < 100}>{b.projectedPct}%</span></div>
                  <div class="bud-track">
                    <span class="bud-proj" style="width:{projPct}%"></span>
                    <span class="bud-fill" class:over={b.projectedPct >= 100} style="width:{spentPct}%"></span>
                  </div>
                  <div class="bud-sub">{money(b.spent)} of {money(b.monthlyLimit)}{report.isCurrent ? ` · heading for ${money(b.projected)}` : ''}</div>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      </div>

      <!-- Category movers -->
      <section class="panel">
        <div class="panel-head">
          <div><h2>Where it changed</h2><p class="sub">Each category against its average over the previous 3 months</p></div>
        </div>
        {#if movers.length === 0}
          <p class="quiet">No spending recorded yet.</p>
        {:else}
          <div class="mv-table" role="table" aria-label="Category changes">
            <div class="mv-row mv-head" role="row">
              <span role="columnheader">Category</span><span role="columnheader" class="r">{mName}</span><span role="columnheader" class="r">Usual</span><span role="columnheader" class="c">Change</span><span role="columnheader" class="r">6 months</span>
            </div>
            {#each movers as c, i (c.name)}
              <div class="mv-row" role="row" style="animation-delay:{i * 35}ms">
                <span class="mv-name" role="cell"><span class="sw" style="background:{c.color}"></span><span class="truncate">{c.name}</span><small>{c.share}%</small></span>
                <span class="r num" role="cell">{money(c.current)}</span>
                <span class="r num muted-num" role="cell">{money(c.typical)}</span>
                <span class="mv-change" role="cell">
                  <span class="dv">
                    <span class="dv-mid"></span>
                    {#if c.delta > 0}
                      <span class="dv-bar up" style="width:{c.barPct}%"></span>
                    {:else if c.delta < 0}
                      <span class="dv-bar down" style="width:{c.barPct}%"></span>
                    {/if}
                  </span>
                  <span class="dv-txt" class:up={c.delta > 0} class:down={c.delta < 0}>
                    {c.typical === 0 ? 'new' : c.deltaPct !== null && c.deltaPct > 200 ? `${(c.current / c.typical).toFixed(1)}×` : `${c.delta > 0 ? '+' : ''}${c.deltaPct ?? 0}%`}
                  </span>
                </span>
                <span class="r" role="cell">
                  <svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
                    <polyline points={c.spark} fill="none" stroke={c.color} stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"></polyline>
                  </svg>
                </span>
              </div>
            {/each}
          </div>
        {/if}
      </section>

      <!-- Recurring + merchants -->
      <div class="two">
        <section class="panel">
          <div class="panel-head">
            <div><h2>Repeating charges</h2><p class="sub">Found automatically from payments that recur at a steady amount</p></div>
            {#if recurringYear > 0}<div class="yr-total"><small>per year</small>{money(recurringYear)}</div>{/if}
          </div>
          {#if report.recurring.length === 0}
            <p class="quiet">No repeating charges detected yet. They show up after three months of history.</p>
          {:else}
            <ul class="rec-list">
              {#each report.recurring as r, i (r.name)}
                <li class:faded={r.possiblyCancelled} style="animation-delay:{i * 40}ms">
                  <span class="rec-av" style="--c:{r.color ?? 'var(--color-text-muted)'}">{r.name.trim()[0]?.toUpperCase()}</span>
                  <span class="rec-main min-w-0">
                    <span class="rec-name truncate">{r.name}</span>
                    <span class="rec-tags">
                      {#if !r.tracked && !r.possiblyCancelled}<span class="tag coral">Not a bill yet</span>{/if}
                      {#if r.priceChange >= 5}<span class="tag warn">Up {r.priceChange}%</span>{/if}
                      {#if r.priceChange <= -5}<span class="tag good">Down {Math.abs(r.priceChange)}%</span>{/if}
                      {#if r.possiblyCancelled}<span class="tag">Last seen {shortDate(r.lastDate)}</span>{:else}<span class="rec-sub">{r.category ?? 'Uncategorized'} · ~{Math.round(r.perYear)}×/yr</span>{/if}
                    </span>
                  </span>
                  <span class="rec-amt"><strong>{money(r.amount)}</strong><small>{money(r.annualCost)}/yr</small></span>
                </li>
              {/each}
            </ul>
            {#if report.recurring.some((r) => !r.tracked && !r.possiblyCancelled)}
              <a href="/bills" class="btn btn-secondary btn-sm add-bills">Track these as bills</a>
            {/if}
          {/if}
        </section>

        <section class="panel">
          <div class="panel-head"><div><h2>Where you spend most</h2><p class="sub">Top places in the last 90 days</p></div></div>
          {#if report.merchants.length === 0}
            <p class="quiet">No spending in the last 90 days.</p>
          {:else}
            <ol class="mer-list">
              {#each report.merchants as m, i (m.name)}
                <li style="animation-delay:{i * 40}ms">
                  <span class="mer-rank">{i + 1}</span>
                  <span class="mer-main min-w-0">
                    <span class="mer-top"><span class="truncate mer-name">{m.name}</span><strong>{money(m.total)}</strong></span>
                    <span class="mer-bar"><span style="width:{(m.total / merchantMax) * 100}%; background:{m.color ?? 'var(--chart-1)'}; animation-delay:{i * 50}ms"></span></span>
                    <span class="mer-sub">{m.visits} {m.visits === 1 ? 'visit' : 'visits'} · avg {money(m.averageTicket)} · {m.share}% of spending</span>
                  </span>
                </li>
              {/each}
            </ol>
          {/if}
        </section>
      </div>

      <!-- Rhythm + unusual -->
      <div class="two">
        <section class="panel">
          <div class="panel-head"><div><h2>Spending rhythm</h2><p class="sub">Daily spending over the last 13 weeks</p></div></div>
          <div class="heat-wrap">
            <div class="heat-days" aria-hidden="true">{#each dayNames as d, i}<span>{i % 2 === 1 ? d : ''}</span>{/each}</div>
            <div class="heat" role="img" aria-label="Calendar heatmap of daily spending">
              {#each heat as week, wi}
                <div class="heat-col">
                  {#each week as cell, ci (cell.date)}
                    <span class="hc l{cell.lvl}" style="grid-row:{cell.dow + 1}; animation-delay:{wi * 25 + ci * 8}ms" title="{shortDate(cell.date)}: {money(cell.amount)}{cell.count ? ` · ${cell.count} purchase${cell.count > 1 ? 's' : ''}` : ''}"></span>
                  {/each}
                </div>
              {/each}
            </div>
          </div>
          <div class="heat-legend"><span>Less</span>{#each [0,1,2,3,4] as l}<span class="hc l{l}"></span>{/each}<span>More</span></div>
          <div class="wd-bars">
            {#each report.weekdays as w, i}
              <div class="wd">
                <span class="wd-val">{money(w.average).replace(/\.\d+$/, '')}</span>
                <span class="wd-track"><span class="wd-fill" class:top={w.average === weekdayMax} style="height:{(w.average / weekdayMax) * 100}%; animation-delay:{i * 50}ms"></span></span>
                <span class="wd-lbl">{dayNames[w.dow]}</span>
              </div>
            {/each}
          </div>
          <p class="sub center">Average spent on each day of the week</p>
        </section>

        <section class="panel">
          <div class="panel-head"><div><h2>Out of the ordinary</h2><p class="sub">{mName} purchases far above your usual for their category</p></div></div>
          {#if report.anomalies.length === 0}
            <p class="quiet ok"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="20 6 9 17 4 12"/></svg> Nothing unusual in {mName}.</p>
          {:else}
            <ul class="an-list">
              {#each report.anomalies as a, i (a.id)}
                <li style="animation-delay:{i * 50}ms">
                  <span class="an-x">{a.multiple}×</span>
                  <span class="an-main min-w-0">
                    <span class="truncate an-name">{a.description}</span>
                    <span class="an-sub">{shortDate(a.date)} · {a.category} usually {money(a.usual)}</span>
                  </span>
                  <strong class="num">{money(a.amount)}</strong>
                </li>
              {/each}
            </ul>
          {/if}

          <div class="small-box">
            <div class="sb-top">
              <span class="sb-title">Small purchases</span>
              <span class="sb-th">under {money(report.smallPurchases.threshold)}</span>
            </div>
            <div class="sb-figs">
              <div><strong>{report.smallPurchases.count}</strong><small>purchases</small></div>
              <div><strong>{money(report.smallPurchases.total)}</strong><small>in {mName}</small></div>
              <div>
                {#if report.smallPurchases.previousTotal > 0}
                  {@const d = Math.round(((report.smallPurchases.total - report.smallPurchases.previousTotal) / report.smallPurchases.previousTotal) * 100)}
                  <strong class:up={d > 0} class:down={d < 0}>{d > 0 ? '+' : ''}{d}%</strong><small>vs last month</small>
                {:else}
                  <strong>—</strong><small>vs last month</small>
                {/if}
              </div>
            </div>
          </div>
        </section>
      </div>

      <!-- Year + income -->
      <div class="two wide-left">
        <section class="panel">
          <div class="panel-head">
            <div><h2>The last 12 months</h2><p class="sub">Click a month in the header card to analyse it</p></div>
            <div class="legend">
              <span><i style="background:{$chartTheme.income}"></i>Income</span>
              <span><i style="background:{$chartTheme.expense}"></i>Spending</span>
              <span><i style="background:{$chartTheme.warning}"></i>Net</span>
            </div>
          </div>
          <div class="chart-box tall"><Chart type="bar" data={yearData as any} options={barOpts} height="100%" /></div>
        </section>

        <section class="panel">
          <div class="panel-head"><div><h2>Income</h2><p class="sub">Last 12 months</p></div></div>
          <div class="inc-figs">
            <div><small>Monthly average</small><strong>{money(report.income.monthlyAverage)}</strong></div>
            <div>
              <small>Stability</small>
              <strong>{report.income.stability}%</strong>
              <span class="stab"><span style="width:{report.income.stability}%"></span></span>
            </div>
          </div>
          {#if report.income.sources.length === 0}
            <p class="quiet">No income recorded.</p>
          {:else}
            <ul class="src-list">
              {#each report.income.sources as s, i (s.name)}
                <li style="animation-delay:{i * 50}ms">
                  <div class="src-top"><span class="truncate">{s.name}</span><span>{s.share}%</span></div>
                  <span class="src-bar"><span style="width:{s.share}%; background:{$chartTheme.palette[i]}"></span></span>
                  <span class="src-sub">{money(s.total)} · {s.months} {s.months === 1 ? 'month' : 'months'}</span>
                </li>
              {/each}
            </ul>
          {/if}
          {#if report.uncategorized.count > 0}
            <a class="uncat" href="/automations">
              <strong>{report.uncategorized.count}</strong> uncategorized transactions ({money(report.uncategorized.total)}) aren't counted in any category. <span>Set up a rule →</span>
            </a>
          {/if}
        </section>
      </div>
    </div>
  {/if}
</div>

<style>
  .analytics { gap: 28px; }
  .report { display: flex; flex-direction: column; gap: 28px; transition: opacity 0.25s ease; }
  .report.dim { opacity: 0.55; pointer-events: none; }

  .month-switch { display: flex; align-items: center; gap: 2px; background: var(--color-bg-card); border-radius: 999px; padding: 4px; box-shadow: var(--shadow-xs); }
  .ms-btn { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--color-text-secondary); transition: background-color 0.15s ease, transform 0.15s var(--ease-spring); }
  .ms-btn:hover:not(:disabled) { background: var(--color-bg-hover); color: var(--color-text-primary); }
  .ms-btn:active:not(:disabled) { transform: scale(0.9); }
  .ms-btn:disabled { opacity: 0.3; cursor: not-allowed; }
  .ms-label { min-width: 132px; text-align: center; font-weight: 800; font-size: 0.929rem; animation: fadeIn 0.25s var(--ease-out) both; }

  .sub { font-size: 0.857rem; color: var(--color-text-muted); font-weight: 500; margin-top: 2px; }
  .sub.center { text-align: center; margin-top: 8px; }
  .muted { font-size: 0.857rem; color: var(--color-text-muted); font-weight: 600; }
  .quiet { color: var(--color-text-muted); font-weight: 500; display: flex; align-items: center; gap: 8px; }
  .quiet.ok svg { color: var(--color-income); }
  .quiet-panel { color: var(--color-text-muted); font-weight: 500; }
  .see { font-weight: 800; color: var(--color-accent); font-size: 0.893rem; }
  .num { font-variant-numeric: tabular-nums; }
  .fx-note { font-size: 0.857rem; color: var(--color-warning); font-weight: 600; margin-top: -16px; }

  /* Hero */
  .skel-hero { height: 260px; animation: pulse 1.4s ease-in-out infinite; }
  .hero { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 0.85fr); gap: 32px; align-items: end; animation: fadeIn 0.5s var(--ease-out) both; }
  .hero-facts { display: flex; flex-wrap: wrap; gap: 14px 36px; margin-top: 26px; }
  .hero-facts dt { font-size: 0.857rem; opacity: 0.7; font-weight: 600; }
  .hero-facts dd { font-size: 1.286rem; font-weight: 800; letter-spacing: -0.03em; }
  .hero-bars { display: flex; align-items: flex-end; gap: 6px; height: 150px; position: relative; }
  .hb { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 6px; padding: 0; }
  .hb-bar {
    width: 100%; max-width: 26px; border-radius: 8px;
    background: rgba(255, 255, 255, 0.22);
    transform-origin: bottom;
    animation: growY 0.7s var(--ease-out) both;
    transition: background-color 0.2s ease, transform 0.2s var(--ease-spring);
  }
  @keyframes growY { from { transform: scaleY(0); } to { transform: scaleY(1); } }
  .hb:hover .hb-bar { background: rgba(255, 255, 255, 0.45); }
  .hb.focus .hb-bar { background: var(--color-coral); }
  .hb-lbl { font-size: 0.714rem; font-weight: 700; opacity: 0.6; }
  .hb.focus .hb-lbl { opacity: 1; }

  .sec-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 12px; }
  .sec-head h2, .panel-head h2 { font-size: 1.286rem; font-weight: 800; letter-spacing: -0.025em; }

  /* Insights */
  .ins-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
  .insight {
    position: relative;
    background: var(--color-bg-card);
    border-radius: 22px;
    padding: 18px 20px 18px;
    box-shadow: var(--shadow-xs);
    display: flex; flex-direction: column; gap: 6px;
    animation: fadeIn 0.4s var(--ease-out) both;
    transition: transform 0.25s var(--ease-spring), box-shadow 0.2s ease;
  }
  .insight:hover { transform: translateY(-3px); box-shadow: var(--shadow); }
  .ins-ic { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-bottom: 4px; background: var(--color-info-subtle); color: var(--color-info); }
  .insight.warn .ins-ic { background: var(--color-coral-subtle); color: var(--color-expense); }
  .insight.good .ins-ic { background: var(--color-income-subtle); color: var(--color-income); }
  .insight h3 { font-size: 1rem; font-weight: 800; letter-spacing: -0.015em; line-height: 1.3; }
  .insight p { font-size: 0.893rem; color: var(--color-text-secondary); font-weight: 500; line-height: 1.5; }
  .ins-action { margin-top: auto; padding-top: 6px; font-weight: 800; font-size: 0.893rem; color: var(--color-accent); }
  .ins-action span { display: inline-block; transition: transform 0.2s var(--ease-out); }
  .ins-action:hover span { transform: translateX(3px); }

  /* Layout */
  .two { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 24px; align-items: stretch; }
  .two > .panel { display: flex; flex-direction: column; }
  .chart-box { position: relative; height: 240px; }
  .chart-box.tall { height: 280px; }

  .legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 0.821rem; font-weight: 700; color: var(--color-text-secondary); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .legend i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
  .legend i.dash { width: 14px; height: 0; border-radius: 0; border-top: 2px dashed var(--color-text-muted); }

  .pace-foot { display: flex; gap: 12px; margin-top: 16px; flex-wrap: wrap; }
  .pace-foot > div { flex: 1; min-width: 120px; background: var(--color-bg-elevated); border-radius: 16px; padding: 10px 14px; display: flex; flex-direction: column; }
  .pf-l { font-size: 0.786rem; font-weight: 700; color: var(--color-text-muted); }
  .pace-foot strong { font-size: 1.143rem; font-weight: 800; letter-spacing: -0.02em; }
  .coral { color: var(--color-expense); }

  /* Budgets */
  .bud-list { list-style: none; display: flex; flex-direction: column; gap: 18px; }
  .bud-list li { animation: fadeIn 0.35s var(--ease-out) both; }
  .bud-top { display: flex; justify-content: space-between; gap: 8px; font-weight: 700; }
  .bud-pct { font-weight: 800; font-variant-numeric: tabular-nums; color: var(--color-income); }
  .bud-pct.near { color: var(--color-warning); }
  .bud-pct.over { color: var(--color-expense); }
  .bud-track { position: relative; height: 12px; border-radius: 999px; background: var(--color-bg-active); overflow: hidden; margin: 8px 0 6px; }
  .bud-proj, .bud-fill { position: absolute; inset: 0 auto 0 0; border-radius: 999px; transform-origin: left; animation: growX 0.9s var(--ease-out) both; }
  .bud-proj { background: repeating-linear-gradient(135deg, var(--color-border-strong) 0 4px, transparent 4px 8px); }
  .bud-fill { background: var(--chart-4); }
  .bud-fill.over { background: var(--color-coral); }
  .bud-sub { font-size: 0.821rem; color: var(--color-text-muted); font-weight: 600; }

  /* Movers */
  .mv-table { display: flex; flex-direction: column; }
  .mv-row {
    display: grid;
    grid-template-columns: minmax(0, 1.4fr) 110px 110px minmax(160px, 1.3fr) 110px;
    gap: 16px;
    align-items: center;
    padding: 10px 10px;
    margin: 0 -10px;
    border-radius: 14px;
    animation: fadeIn 0.3s var(--ease-out) both;
    transition: background-color 0.15s ease;
  }
  .mv-row:not(.mv-head):hover { background: var(--color-bg-hover); }
  .mv-head { font-size: 0.786rem; font-weight: 700; color: var(--color-text-muted); padding-top: 0; animation: none; }
  .r { text-align: right; }
  .c { text-align: center; }
  .mv-name { display: flex; align-items: center; gap: 10px; font-weight: 700; min-width: 0; }
  .mv-name small { color: var(--color-text-muted); font-weight: 600; font-size: 0.786rem; flex-shrink: 0; }
  .sw { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
  .muted-num { color: var(--color-text-muted); }
  .mv-change { display: flex; align-items: center; gap: 10px; }
  .dv { position: relative; flex: 1; height: 10px; }
  .dv-mid { position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; background: var(--color-border-strong); border-radius: 2px; }
  .dv-bar { position: absolute; top: 0; bottom: 0; border-radius: 999px; animation: growX 0.8s var(--ease-out) both; }
  .dv-bar.up { left: 50%; background: var(--color-coral); transform-origin: left; }
  .dv-bar.down { right: 50%; background: var(--chart-4); transform-origin: right; }
  .dv-txt { width: 52px; text-align: right; font-weight: 800; font-size: 0.857rem; font-variant-numeric: tabular-nums; color: var(--color-text-muted); }
  .dv-txt.up { color: var(--color-expense); }
  .dv-txt.down { color: var(--color-income); }
  .spark { width: 100px; height: 30px; display: inline-block; }

  /* Recurring */
  .yr-total { text-align: right; font-weight: 800; font-size: 1.286rem; letter-spacing: -0.03em; display: flex; flex-direction: column; }
  .yr-total small { font-size: 0.75rem; font-weight: 700; color: var(--color-text-muted); letter-spacing: 0; }
  .rec-list { list-style: none; display: flex; flex-direction: column; }
  .rec-list li { display: flex; align-items: center; gap: 12px; padding: 9px 10px; margin: 0 -10px; border-radius: 16px; animation: fadeIn 0.3s var(--ease-out) both; transition: background-color 0.15s ease; }
  .rec-list li:hover { background: var(--color-bg-hover); }
  .rec-list li.faded { opacity: 0.55; }
  .rec-av { width: 38px; height: 38px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-weight: 800; color: color-mix(in srgb, var(--c) 80%, var(--color-text-primary)); background: color-mix(in srgb, var(--c) 16%, var(--color-bg-card)); }
  .rec-main { flex: 1; display: flex; flex-direction: column; gap: 3px; }
  .rec-name { font-weight: 700; }
  .rec-tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .rec-sub { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 600; }
  .tag { font-size: 0.714rem; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: var(--color-bg-active); color: var(--color-text-secondary); }
  .tag.coral { background: var(--color-coral-subtle); color: var(--color-expense); }
  .tag.warn { background: var(--color-warning-subtle); color: var(--color-warning); }
  .tag.good { background: var(--color-income-subtle); color: var(--color-income); }
  .rec-amt { display: flex; flex-direction: column; align-items: flex-end; font-variant-numeric: tabular-nums; }
  .rec-amt small { font-size: 0.75rem; color: var(--color-text-muted); font-weight: 600; }
  .add-bills { align-self: flex-start; margin-top: 14px; }

  /* Merchants */
  .mer-list { list-style: none; display: flex; flex-direction: column; gap: 4px; }
  .mer-list li { display: flex; gap: 12px; align-items: flex-start; padding: 8px 0; animation: fadeIn 0.3s var(--ease-out) both; }
  .mer-rank { width: 26px; height: 26px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; font-size: 0.786rem; font-weight: 800; background: var(--color-bg-elevated); color: var(--color-text-secondary); }
  .mer-list li:first-child .mer-rank { background: var(--color-coral); color: var(--color-on-coral); }
  .mer-main { flex: 1; display: flex; flex-direction: column; gap: 5px; }
  .mer-top { display: flex; justify-content: space-between; gap: 10px; font-variant-numeric: tabular-nums; }
  .mer-name { font-weight: 700; }
  .mer-bar { height: 6px; border-radius: 999px; background: var(--color-bg-active); overflow: hidden; }
  .mer-bar span { display: block; height: 100%; border-radius: 999px; transform-origin: left; animation: growX 0.8s var(--ease-out) both; }
  .mer-sub { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 600; }

  /* Heatmap */
  .heat-wrap { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; }
  .heat-days { display: grid; grid-template-rows: repeat(7, 16px); gap: 4px; font-size: 0.679rem; font-weight: 700; color: var(--color-text-muted); }
  .heat-days span { line-height: 16px; }
  .heat { display: flex; gap: 4px; flex: 1; }
  .heat-col { display: grid; grid-template-rows: repeat(7, 16px); gap: 4px; flex: 1; min-width: 14px; }
  .hc { display: block; border-radius: 5px; background: var(--color-bg-active); animation: popIn 0.35s var(--ease-spring) both; transition: transform 0.15s var(--ease-spring); }
  .hc:hover { transform: scale(1.3); }
  @keyframes popIn { from { transform: scale(0.3); opacity: 0; } to { transform: none; opacity: 1; } }
  .hc.l1 { background: color-mix(in srgb, var(--chart-1) 22%, var(--color-bg-card)); }
  .hc.l2 { background: color-mix(in srgb, var(--chart-1) 45%, var(--color-bg-card)); }
  .hc.l3 { background: color-mix(in srgb, var(--chart-1) 70%, var(--color-bg-card)); }
  .hc.l4 { background: var(--chart-1); }
  .heat-legend { display: flex; align-items: center; justify-content: flex-end; gap: 4px; margin-top: 10px; font-size: 0.714rem; font-weight: 700; color: var(--color-text-muted); }
  .heat-legend .hc { width: 12px; height: 12px; border-radius: 4px; animation: none; }
  .wd-bars { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; margin-top: 20px; }
  .wd { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .wd-val { font-size: 0.714rem; font-weight: 700; color: var(--color-text-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .wd-track { height: 80px; width: 100%; max-width: 34px; display: flex; align-items: flex-end; background: var(--color-bg-elevated); border-radius: 10px; overflow: hidden; }
  .wd-fill { display: block; width: 100%; border-radius: 10px; background: var(--chart-1); transform-origin: bottom; animation: growY 0.8s var(--ease-out) both; opacity: 0.55; }
  .wd-fill.top { background: var(--color-coral); opacity: 1; }
  .wd-lbl { font-size: 0.786rem; font-weight: 800; }

  /* Anomalies */
  .an-list { list-style: none; display: flex; flex-direction: column; }
  .an-list li { display: flex; align-items: center; gap: 12px; padding: 9px 10px; margin: 0 -10px; border-radius: 16px; animation: fadeIn 0.3s var(--ease-out) both; transition: background-color 0.15s ease; }
  .an-list li:hover { background: var(--color-bg-hover); }
  .an-x { min-width: 48px; height: 32px; padding: 0 8px; border-radius: 999px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 0.857rem; background: var(--color-coral-subtle); color: var(--color-expense); }
  .an-main { flex: 1; display: flex; flex-direction: column; }
  .an-name { font-weight: 700; }
  .an-sub { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 600; }
  .small-box { margin-top: auto; padding: 16px; border-radius: 18px; background: var(--color-bg-elevated); }
  .two > .panel > .an-list + .small-box, .two > .panel > .quiet + .small-box { margin-top: 18px; }
  .sb-top { display: flex; justify-content: space-between; align-items: baseline; }
  .sb-title { font-weight: 800; }
  .sb-th { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 700; }
  .sb-figs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-top: 10px; }
  .sb-figs div { display: flex; flex-direction: column; }
  .sb-figs strong { font-size: 1.143rem; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .sb-figs strong.up { color: var(--color-expense); }
  .sb-figs strong.down { color: var(--color-income); }
  .sb-figs small { font-size: 0.75rem; color: var(--color-text-muted); font-weight: 600; }

  /* Income */
  .wide-left { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); }
  .inc-figs { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 18px; }
  .inc-figs > div { background: var(--color-bg-elevated); border-radius: 16px; padding: 12px 14px; display: flex; flex-direction: column; gap: 2px; }
  .inc-figs small { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 700; }
  .inc-figs strong { font-size: 1.214rem; font-weight: 800; letter-spacing: -0.02em; }
  .stab { height: 6px; border-radius: 999px; background: var(--color-bg-active); overflow: hidden; margin-top: 4px; }
  .stab span { display: block; height: 100%; background: var(--color-accent); border-radius: 999px; transform-origin: left; animation: growX 0.9s var(--ease-out) both; }
  .src-list { list-style: none; display: flex; flex-direction: column; gap: 14px; }
  .src-list li { animation: fadeIn 0.3s var(--ease-out) both; }
  .src-top { display: flex; justify-content: space-between; font-weight: 700; gap: 8px; }
  .src-top span:last-child { font-weight: 800; }
  .src-bar { display: block; height: 10px; border-radius: 999px; background: var(--color-bg-active); overflow: hidden; margin: 6px 0 4px; }
  .src-bar span { display: block; height: 100%; border-radius: 999px; transform-origin: left; animation: growX 0.9s var(--ease-out) both; }
  .src-sub { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 600; }
  .uncat { display: block; margin-top: auto; padding: 14px 16px; border-radius: 18px; background: var(--color-warning-subtle); font-size: 0.857rem; font-weight: 600; color: var(--color-text-secondary); transition: transform 0.2s var(--ease-spring); }
  .src-list + .uncat, .quiet + .uncat { margin-top: 18px; }
  .uncat:hover { transform: translateY(-2px); }
  .uncat strong { color: var(--color-warning); font-weight: 800; }
  .uncat span { color: var(--color-accent); font-weight: 800; white-space: nowrap; }

  @media (max-width: 1100px) {
    .two, .wide-left { grid-template-columns: 1fr; }
    .hero { grid-template-columns: 1fr; }
    .hero-bars { height: 110px; }
  }
  @media (max-width: 768px) {
    .page-actions { flex-wrap: nowrap; }
    .month-switch { flex: 1; justify-content: space-between; }
    .ms-label { min-width: 0; }
    .mv-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 6px; }
    .mv-head { display: none; }
    .mv-row > :nth-child(3) { display: none; }
    .mv-change { grid-column: 1 / -1; }
    .mv-row > :nth-child(5) { display: none; }
    .chart-box { height: 200px; }
    .chart-box.tall { height: 220px; }
    .heat-col { min-width: 12px; }
    .wd-val { display: none; }
  }
</style>
