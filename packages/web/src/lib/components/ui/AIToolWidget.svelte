<script lang="ts">
  import { formatCurrency } from '$lib/stores';

  export interface ToolCallItem {
    name: string;
    args: Record<string, any>;
    result: any;
  }

  let { toolCalls = [] } = $props<{ toolCalls: ToolCallItem[] }>();

  const FREQ_LABELS: Record<string, string> = {
    daily: 'Daily', weekly: 'Weekly', biweekly: 'Every 2 Weeks',
    monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly',
  };

  // Helper to extract table rows from generic array results
  function getTableCols(arr: any[]): string[] {
    if (!arr || arr.length === 0 || typeof arr[0] !== 'object') return [];
    const keys = Object.keys(arr[0]).filter(k => k !== 'id' && k !== 'userId' && !k.endsWith('Id'));
    return keys.slice(0, 5); // Max 5 columns for clean layout
  }

  function prettyColName(col: string): string {
    return col.replace(/([A-Z])/g, ' $1').replace(/^./, str => str.toUpperCase());
  }

  function formatCell(val: any): string {
    if (val === null || val === undefined) return '—';
    if (typeof val === 'number') return val.toLocaleString();
    if (typeof val === 'boolean') return val ? 'Yes' : 'No';
    if (typeof val === 'object') return JSON.stringify(val);
    return String(val);
  }
</script>

{#if toolCalls.length > 0}
  <div class="embedded-cards">
    {#each toolCalls as call}
      {#if call.result && !call.result.error}

        <!-- 1. search_transactions -->
        {#if call.name === 'search_transactions' && Array.isArray(call.result) && call.result.length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              Matched Transactions ({call.result.length})
            </div>
            <div class="tx-list">
              {#each call.result.slice(0, 10) as tx}
                <div class="tx-row">
                  <span class="tx-date">{tx.date}</span>
                  <span class="tx-desc">{tx.description}</span>
                  {#if tx.categoryName}
                    <span class="cat-pill">{tx.categoryName}</span>
                  {/if}
                  <span class="tx-amount" class:income={tx.type === 'income'}>
                    {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount, tx.currency)}
                  </span>
                </div>
              {/each}
              {#if call.result.length > 10}
                <div class="tx-row-more">+{call.result.length - 10} more transactions</div>
              {/if}
            </div>
          </div>

        <!-- 2. get_spending_by_category -->
        {:else if call.name === 'get_spending_by_category' && call.result?.categories?.length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>
              </svg>
              Spending by Category — Total {formatCurrency(call.result.grandTotal ?? call.result.total)}
            </div>
            <div class="cat-bars">
              {#each call.result.categories as cat}
                <div class="cat-row">
                  <div class="cat-meta">
                    <span class="cat-name">{cat.categoryName ?? 'Other'}</span>
                    <span class="cat-pct">{formatCurrency(cat.total)} · {cat.percentage}%</span>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" style="width:{cat.percentage}%;background:{cat.categoryColor ?? 'var(--color-accent)'}"></div>
                  </div>
                </div>
              {/each}
            </div>
          </div>

        <!-- 3. get_budget_analysis -->
        {:else if call.name === 'get_budget_analysis' && Array.isArray(call.result) && call.result.length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>
              </svg>
              Budget Overview
            </div>
            <div class="budget-grid">
              {#each call.result as b}
                {@const pct = Math.min(b.percentage ?? 0, 100)}
                {@const color = pct < 75 ? 'var(--color-income)' : pct < 90 ? 'var(--color-warning)' : 'var(--color-expense)'}
                <div class="budget-row">
                  <div class="budget-meta">
                    <span class="budget-name">{b.name}</span>
                    <span class="budget-pct" style="color:{color}">{pct}%</span>
                  </div>
                  <div class="bar-track">
                    <div class="bar-fill" style="width:{pct}%;background:{color}"></div>
                  </div>
                  <div class="budget-amounts">
                    <span>{formatCurrency(b.spent)} spent</span>
                    <span class="text-muted">of {formatCurrency(b.amount)}</span>
                  </div>
                </div>
              {/each}
            </div>
          </div>

        <!-- 4. get_monthly_trends -->
        {:else if call.name === 'get_monthly_trends' && Array.isArray(call.result) && call.result.length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>
              </svg>
              Monthly Financial Trends
            </div>
            <div class="tx-list">
              {#each call.result as m}
                {@const netVal = m.net ?? m.netSavings ?? ((m.income ?? 0) - (m.expenses ?? 0))}
                <div class="tx-row">
                  <span class="tx-date font-medium">{m.label || m.month}</span>
                  <span class="text-xs text-income">+{formatCurrency(m.income ?? 0, m.currency)}</span>
                  <span class="text-xs text-expense">-{formatCurrency(m.expenses ?? 0, m.currency)}</span>
                  <span class="tx-amount" class:income={netVal >= 0}>
                    Net {netVal >= 0 ? '+' : ''}{formatCurrency(netVal, m.currency)}
                  </span>
                </div>
              {/each}
            </div>
          </div>

        <!-- 5. generate_tax_report -->
        {:else if call.name === 'generate_tax_report' && call.result?.grossIncome !== undefined}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
              </svg>
              Tax Summary — {call.result.year}
            </div>
            <div class="stat-row">
              <div class="stat-item">
                <div class="stat-label">Gross Income</div>
                <div class="stat-value income">{formatCurrency(call.result.grossIncome)}</div>
              </div>
              <div class="stat-item">
                <div class="stat-label">Total Expenses</div>
                <div class="stat-value expense">{formatCurrency(call.result.totalExpenses)}</div>
              </div>
              <div class="stat-item">
                <div class="stat-label">Deductibles</div>
                <div class="stat-value accent">{formatCurrency(call.result.totalDeductible)}</div>
              </div>
            </div>
          </div>

        <!-- 6. get_recurring_bills_status / get_bills -->
        {:else if (call.name === 'get_recurring_bills_status' || call.name === 'get_bills') && Array.isArray(call.result) && call.result.length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/>
              </svg>
              Recurring Bills ({call.result.length})
            </div>
            <div class="tx-list">
              {#each call.result as bill}
                <div class="tx-row">
                  <span class="tx-desc font-medium">{bill.name}</span>
                  <span class="cat-pill">{FREQ_LABELS[bill.frequency] ?? bill.frequency}</span>
                  <span class="text-xs text-muted">Due {bill.nextDueDate}</span>
                  <span class="tx-amount">{formatCurrency(bill.amount, bill.currency)}</span>
                </div>
              {/each}
            </div>
          </div>

        <!-- 7. get_financial_summary -->
        {:else if call.name === 'get_financial_summary' && call.result?.totalIncome !== undefined}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
              Financial Summary ({call.result.period || 'Period'})
            </div>
            <div class="stat-row">
              <div class="stat-item">
                <div class="stat-label">Income</div>
                <div class="stat-value income">{formatCurrency(call.result.totalIncome, call.result.currency)}</div>
              </div>
              <div class="stat-item">
                <div class="stat-label">Expenses</div>
                <div class="stat-value expense">{formatCurrency(call.result.totalExpenses, call.result.currency)}</div>
              </div>
              <div class="stat-item">
                <div class="stat-label">Net Savings</div>
                <div class="stat-value accent">{formatCurrency(call.result.netSavings, call.result.currency)} ({call.result.savingsRate}%)</div>
              </div>
            </div>
          </div>

        <!-- 8. get_categories -->
        {:else if call.name === 'get_categories' && Array.isArray(call.result) && call.result.length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 2H2v10l11.29 11.29a1 1 0 0 0 1.41 0l7.3-7.3a1 1 0 0 0 0-1.41L12 2z"/><circle cx="7" cy="7" r="1.5" fill="currentColor"/>
              </svg>
              Categories ({call.result.length})
            </div>
            <div class="cat-grid">
              {#each call.result as cat}
                <div class="cat-chip" style="border-left: 3px solid {cat.color || 'var(--color-accent)'}">
                  <span class="cat-chip-name">{cat.name}</span>
                  <span class="cat-chip-type">{cat.type}</span>
                </div>
              {/each}
            </div>
          </div>

        <!-- 9. get_automation_rules -->
        {:else if call.name === 'get_automation_rules' && Array.isArray(call.result) && call.result.length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
              </svg>
              Automation Rules ({call.result.length})
            </div>
            <div class="tx-list">
              {#each call.result as rule}
                <div class="tx-row">
                  <span class="tx-desc font-medium">{rule.name}</span>
                  <span class="text-xs text-muted">If "{rule.matchKeyword}"</span>
                  {#if rule.categoryName}
                    <span class="cat-pill">{rule.categoryName}</span>
                  {/if}
                  <span class="text-xs text-income">{rule.isActive ? 'Active' : 'Off'}</span>
                </div>
              {/each}
            </div>
          </div>

        <!-- 10. get_insights -->
        {:else if call.name === 'get_insights' && Array.isArray(call.result) && call.result.length > 0}
          <div class="insights-list">
            {#each call.result as insight}
              <div class="insight-card {insight.type}">
                <div class="insight-icon">
                  {#if insight.type === 'positive'}✓{:else if insight.type === 'warning'}!{:else}i{/if}
                </div>
                <div class="insight-body">
                  <div class="insight-title">{insight.title}</div>
                  <div class="insight-msg">{insight.message}</div>
                </div>
              </div>
            {/each}
          </div>

        <!-- 11. Actions & Mutation Cards -->
        {:else if call.result?.action === 'add_transaction' || call.name === 'add_transaction'}
          <div class="action-card">
            <div class="action-badge" class:income={call.result.type === 'income'}>
              {call.result.type === 'income' ? '↑' : '↓'}
            </div>
            <div class="action-info">
              <div class="action-title">{call.result.description || call.args.description}</div>
              <div class="action-sub">{call.result.date || call.args.date}{call.result.categoryName ? ` · ${call.result.categoryName}` : ''}</div>
            </div>
            <div class="action-amount" class:income={call.result.type === 'income'}>
              {call.result.type === 'income' ? '+' : '-'}{formatCurrency(call.result.amount || call.args.amount, call.result.currency || call.args.currency)}
            </div>
          </div>

        {:else if call.result?.action === 'add_recurring_bill' || call.name === 'add_recurring_bill'}
          <div class="action-card">
            <div class="action-badge bill">🔁</div>
            <div class="action-info">
              <div class="action-title">{call.result.name || call.args.name}</div>
              <div class="action-sub">{FREQ_LABELS[call.result.frequency || call.args.frequency] ?? call.args.frequency} · Next due {call.result.nextDueDate || call.args.nextDueDate}</div>
            </div>
            <div class="action-amount">{formatCurrency(call.result.amount || call.args.amount, call.result.currency || call.args.currency)}</div>
          </div>

        {:else if call.result?.action === 'mark_bill_paid' || call.name === 'mark_bill_paid'}
          <div class="action-card">
            <div class="action-badge paid">✓</div>
            <div class="action-info">
              <div class="action-title">{call.result.billName || call.args.billName} — paid</div>
              <div class="action-sub">Paid {call.result.paidDate || 'today'}{call.result.nextDueDate ? ` · Next due ${call.result.nextDueDate}` : ''}</div>
            </div>
            {#if call.result.amount}
              <div class="action-amount">{formatCurrency(call.result.amount, call.result.currency)}</div>
            {/if}
          </div>

        {:else if call.result?.action === 'create_budget' || call.name === 'create_budget'}
          <div class="action-card">
            <div class="action-badge budget">◎</div>
            <div class="action-info">
              <div class="action-title">{call.result.name || call.args.name}</div>
              <div class="action-sub">Budget · {call.result.period || call.args.period || 'monthly'}</div>
            </div>
            <div class="action-amount">{formatCurrency(call.result.amount || call.args.amount)}<span class="action-period">/{call.result.period || 'm'}</span></div>
          </div>

        {:else if call.result?.action === 'create_category' || call.name === 'create_category'}
          <div class="action-card">
            <div class="action-badge category">🏷️</div>
            <div class="action-info">
              <div class="action-title">{call.result.name || call.args.name}</div>
              <div class="action-sub">Category created</div>
            </div>
          </div>

        {:else if call.result?.success && call.result.message}
          <div class="generic-success">
            <span class="check-icon">✓</span>
            {call.result.message}
          </div>

        <!-- 12. Universal Dynamic Fallback Card for ANY array result -->
        {:else if Array.isArray(call.result) && call.result.length > 0}
          {@const cols = getTableCols(call.result)}
          {#if cols.length > 0}
            <div class="data-card">
              <div class="data-card-header">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                </svg>
                {prettyColName(call.name.replace(/^get_/, '').replace(/^search_/, ''))} ({call.result.length})
              </div>
              <div class="universal-table-wrapper">
                <table class="universal-table">
                  <thead>
                    <tr>
                      {#each cols as col}
                        <th>{prettyColName(col)}</th>
                      {/each}
                    </tr>
                  </thead>
                  <tbody>
                    {#each call.result.slice(0, 10) as row}
                      <tr>
                        {#each cols as col}
                          <td>{formatCell(row[col])}</td>
                        {/each}
                      </tr>
                    {/each}
                  </tbody>
                </table>
              </div>
            </div>
          {/if}

        <!-- 13. Universal Dynamic Fallback Card for ANY object result -->
        {:else if typeof call.result === 'object' && call.result !== null && Object.keys(call.result).length > 0}
          <div class="data-card">
            <div class="data-card-header">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="10"/>
              </svg>
              {prettyColName(call.name.replace(/^get_/, ''))}
            </div>
            <div class="kv-grid">
              {#each Object.entries(call.result) as [k, v]}
                {#if typeof v !== 'object' && k !== 'success' && k !== 'id'}
                  <div class="kv-pair">
                    <span class="kv-key">{prettyColName(k)}</span>
                    <span class="kv-val">{formatCell(v)}</span>
                  </div>
                {/if}
              {/each}
            </div>
          </div>

        {/if}
      {/if}
    {/each}
  </div>
{/if}

<style>
  .embedded-cards {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 10px;
  }

  /* ── Data Cards ── */
  .data-card {
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: 10px;
    overflow: hidden;
  }

  .data-card-header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    font-size: 0.786rem;
    font-weight: 600;
    color: var(--color-text-secondary);
    border-bottom: 1px solid var(--color-border);
    background: var(--color-bg-card);
  }

  /* Category Chip Grid */
  .cat-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: 8px;
    padding: 10px 12px;
  }

  .cat-chip {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 6px 10px;
    background: var(--color-bg-card);
    border-radius: 6px;
  }

  .cat-chip-name {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  .cat-chip-type {
    font-size: 0.68rem;
    color: var(--color-text-muted);
    text-transform: capitalize;
  }

  /* Insights List */
  .insights-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .insight-card {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--color-border);
    background: var(--color-bg-elevated);
  }

  .insight-card.positive {
    border-color: color-mix(in srgb, var(--color-income) 30%, transparent);
    background: var(--color-income-subtle);
  }
  .insight-card.warning {
    border-color: color-mix(in srgb, var(--color-expense) 30%, transparent);
    background: var(--color-expense-subtle);
  }
  .insight-card.info {
    border-color: color-mix(in srgb, var(--color-accent) 30%, transparent);
    background: var(--color-accent-subtle);
  }

  .insight-icon {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 0.78rem;
    flex-shrink: 0;
  }
  .insight-card.positive .insight-icon { background: var(--color-income); color: #fff; }
  .insight-card.warning .insight-icon  { background: var(--color-expense); color: #fff; }
  .insight-card.info .insight-icon     { background: var(--color-accent); color: #fff; }

  .insight-body { flex: 1; min-width: 0; }
  .insight-title { font-size: 0.836rem; font-weight: 600; color: var(--color-text-primary); }
  .insight-msg { font-size: 0.75rem; color: var(--color-text-secondary); margin-top: 2px; }

  /* Transaction list */
  .tx-list { padding: 4px 0; }

  .tx-row {
    display: grid;
    grid-template-columns: auto 1fr auto auto;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    font-size: 0.786rem;
    border-bottom: 1px solid var(--color-border);
  }
  .tx-row:last-child { border-bottom: none; }

  .tx-date { color: var(--color-text-muted); white-space: nowrap; }
  .tx-desc { font-weight: 500; color: var(--color-text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tx-amount { font-weight: 600; color: var(--color-expense); text-align: right; white-space: nowrap; }
  .tx-amount.income { color: var(--color-income); }
  .cat-pill {
    font-size: 0.714rem;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: 100px;
    padding: 1px 7px;
    color: var(--color-text-secondary);
    white-space: nowrap;
  }
  .tx-row-more {
    padding: 6px 12px;
    font-size: 0.75rem;
    color: var(--color-text-muted);
    text-align: center;
  }

  /* Category bars */
  .cat-bars { padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
  .cat-row { display: flex; flex-direction: column; gap: 4px; }
  .cat-meta { display: flex; justify-content: space-between; font-size: 0.786rem; }
  .cat-name { font-weight: 500; color: var(--color-text-primary); }
  .cat-pct { color: var(--color-text-muted); }

  /* Budget */
  .budget-grid { padding: 10px 12px; display: flex; flex-direction: column; gap: 10px; }
  .budget-row { display: flex; flex-direction: column; gap: 4px; }
  .budget-meta { display: flex; justify-content: space-between; font-size: 0.786rem; }
  .budget-name { font-weight: 500; color: var(--color-text-primary); }
  .budget-pct { font-weight: 600; font-size: 0.75rem; }
  .budget-amounts { display: flex; gap: 6px; font-size: 0.714rem; color: var(--color-text-secondary); }

  /* Progress bar (shared) */
  .bar-track { height: 5px; background: var(--color-bg-card); border-radius: 100px; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 100px; transition: width 0.4s ease; }

  /* Tax & Summary stats */
  .stat-row { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 1px; background: var(--color-border); }
  .stat-item { background: var(--color-bg-elevated); padding: 10px 12px; text-align: center; }
  .stat-label { font-size: 0.714rem; color: var(--color-text-muted); margin-bottom: 3px; }
  .stat-value { font-size: 0.929rem; font-weight: 700; }
  .stat-value.income { color: var(--color-income); }
  .stat-value.expense { color: var(--color-expense); }
  .stat-value.accent { color: var(--color-accent); }

  /* Universal Table */
  .universal-table-wrapper { overflow-x: auto; }
  .universal-table { width: 100%; border-collapse: collapse; font-size: 0.786rem; }
  .universal-table th { background: var(--color-bg-card); color: var(--color-text-muted); padding: 6px 10px; font-size: 0.714rem; text-align: left; border-bottom: 1px solid var(--color-border); }
  .universal-table td { padding: 6px 10px; border-bottom: 1px solid var(--color-border); color: var(--color-text-primary); }
  .universal-table tr:last-child td { border-bottom: none; }

  /* Key-value Grid */
  .kv-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; padding: 10px 12px; }
  .kv-pair { display: flex; flex-direction: column; gap: 2px; }
  .kv-key { font-size: 0.714rem; color: var(--color-text-muted); }
  .kv-val { font-size: 0.836rem; font-weight: 600; color: var(--color-text-primary); }

  /* ── Action Cards ── */
  .action-card {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: 10px;
    animation: slideUp 0.2s ease;
  }

  @keyframes slideUp {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }

  .action-badge {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 1rem;
    flex-shrink: 0;
    background: var(--color-expense-subtle);
    color: var(--color-expense);
  }
  .action-badge.income { background: var(--color-income-subtle); color: var(--color-income); }
  .action-badge.paid   { background: var(--color-income-subtle); color: var(--color-income); font-size: 0.9rem; }
  .action-badge.bill   { background: var(--color-accent-subtle); color: var(--color-accent); font-size: 0.9rem; }
  .action-badge.budget { background: var(--color-warning-subtle); color: var(--color-warning); font-size: 1.1rem; }
  .action-badge.category { background: var(--color-accent-subtle); color: var(--color-accent); font-size: 1rem; }

  .action-info { flex: 1; min-width: 0; }
  .action-title { font-size: 0.886rem; font-weight: 600; color: var(--color-text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .action-sub { font-size: 0.75rem; color: var(--color-text-muted); margin-top: 1px; }

  .action-amount {
    font-size: 0.929rem;
    font-weight: 700;
    color: var(--color-expense);
    white-space: nowrap;
    flex-shrink: 0;
  }
  .action-amount.income { color: var(--color-income); }
  .action-period { font-size: 0.714rem; font-weight: 400; color: var(--color-text-muted); }

  /* Generic success */
  .generic-success {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: var(--color-income-subtle);
    border: 1px solid color-mix(in srgb, var(--color-income) 20%, transparent);
    border-radius: 10px;
    font-size: 0.836rem;
    font-weight: 500;
    color: var(--color-income);
  }
  .check-icon {
    width: 18px;
    height: 18px;
    background: var(--color-income);
    color: #fff;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.714rem;
    font-weight: 700;
    flex-shrink: 0;
  }
</style>
