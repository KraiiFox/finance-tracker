<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import { toasts, formatCurrency } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import Modal from '$lib/components/ui/Modal.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';

  interface Rule {
    id: string;
    name: string;
    matchKeyword: string;
    categoryId: string | null;
    categoryName: string | null;
    autoTags: string[];
    isActive: boolean;
    createdAt: string;
  }

  interface TaxReport {
    year: number;
    grossIncome: number;
    totalExpenses: number;
    netTaxableIncome: number;
    totalDeductible: number;
    deductibleItemCount: number;
    deductibleTransactions: Array<{
      id: string;
      date: string;
      description: string;
      amount: number;
      categoryName: string | null;
      tags: string[];
    }>;
  }

  let rules = $state<Rule[]>([]);
  let taxReport = $state<TaxReport | null>(null);
  let categoriesList = $state<Array<{ id: string; name: string }>>([]);
  let loading = $state(true);
  let selectedYear = $state(new Date().getFullYear());

  // Modal
  let showModal = $state(false);
  let ruleName = $state('');
  let matchKeyword = $state('');
  let selectedCategoryId = $state('');
  let ruleTags = $state('');
  let savingRule = $state(false);

  // Delete Modal State
  let deletingRuleId = $state<string | null>(null);
  let deletingRule = $state(false);

  async function loadData() {
    loading = true;
    try {
      const [r, t, c] = await Promise.all([
        api.get<Rule[]>('/rules'),
        api.get<TaxReport>(`/analytics/tax-report?year=${selectedYear}`),
        api.categories.list(),
      ]);
      rules = r;
      taxReport = t;
      categoriesList = c;
    } catch (err: unknown) {
      toasts.error(err instanceof Error ? err.message : 'Failed to load rules & tax report');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    loadData();
  });

  async function createRule() {
    if (!ruleName || !matchKeyword) {
      toasts.error('Please enter a rule name and keyword');
      return;
    }
    savingRule = true;
    try {
      const tags = ruleTags.split(',').map(t => t.trim()).filter(Boolean);
      await api.post('/rules', {
        name: ruleName,
        matchKeyword,
        categoryId: selectedCategoryId || null,
        autoTags: tags,
      });
      toasts.success(`Rule "${ruleName}" created`);
      showModal = false;
      ruleName = '';
      matchKeyword = '';
      selectedCategoryId = '';
      ruleTags = '';
      await loadData();
    } catch (err: unknown) {
      toasts.error(err instanceof Error ? err.message : 'Failed to create rule');
    } finally {
      savingRule = false;
    }
  }

  async function confirmDeleteRule() {
    if (!deletingRuleId) return;
    deletingRule = true;
    try {
      await api.delete(`/rules/${deletingRuleId}`);
      toasts.success('Rule deleted');
      deletingRuleId = null;
      await loadData();
    } catch (err: unknown) {
      toasts.error(err instanceof Error ? err.message : 'Failed to delete rule');
    } finally {
      deletingRule = false;
    }
  }
</script>



<div class="page">
  <div class="page-header">
    <div>
      <h1 class="page-title">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-accent"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
        Automations & Tax Tools
      </h1>
      <p class="text-muted text-sm">Manage automated categorization rules and generate tax deduction summaries.</p>
    </div>
    <button class="btn btn-primary" onclick={() => (showModal = true)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
      Create Auto-Rule
    </button>
  </div>

  {#if loading}
    <div style="padding:60px;text-align:center;"><LoadingSpinner label="Loading automation rules and tax report..." /></div>
  {:else}
    <!-- Section 1: Tax Summary Tool -->
    <div class="card p-5">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="stat-icon" style="background:color-mix(in srgb, var(--color-accent) 12%, transparent);color:var(--color-accent);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /></svg>
          </div>
          <div>
            <h2 class="text-lg font-semibold">Tax Deduction Summary</h2>
            <p class="text-muted text-xs">Aggregates tax-deductible items, healthcare, education, and business expenses.</p>
          </div>
        </div>
        <select class="input input-sm" style="width:120px;" bind:value={selectedYear} onchange={loadData}>
          {#each [2026, 2025, 2024] as yr}
            <option value={yr}>{yr} Tax Year</option>
          {/each}
        </select>
      </div>

      {#if taxReport}
        <div class="grid-4 gap-4" style="margin-bottom:20px;">
          <div class="card card-sm bg-elevated">
            <div class="text-xs text-muted">Gross Annual Income</div>
            <div class="text-xl font-bold text-income">{formatCurrency(taxReport.grossIncome)}</div>
          </div>
          <div class="card card-sm bg-elevated">
            <div class="text-xs text-muted">Total Expenses</div>
            <div class="text-xl font-bold text-expense">{formatCurrency(taxReport.totalExpenses)}</div>
          </div>
          <div class="card card-sm bg-elevated">
            <div class="text-xs text-muted">Tax Deductible Expenses</div>
            <div class="text-xl font-bold text-accent">{formatCurrency(taxReport.totalDeductible)}</div>
          </div>
          <div class="card card-sm bg-elevated">
            <div class="text-xs text-muted">Est. Taxable Income</div>
            <div class="text-xl font-bold text-primary">{formatCurrency(taxReport.netTaxableIncome)}</div>
          </div>
        </div>

        {#if taxReport.deductibleTransactions.length > 0}
          <div class="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Category</th>
                  <th>Tags</th>
                  <th style="text-align:right;">Deductible Amount</th>
                </tr>
              </thead>
              <tbody>
                {#each taxReport.deductibleTransactions as tx}
                  <tr>
                    <td class="text-muted text-xs">{tx.date}</td>
                    <td class="font-medium text-sm">{tx.description}</td>
                    <td><span class="badge badge-default">{tx.categoryName ?? 'General'}</span></td>
                    <td>
                      {#each tx.tags as tag}
                        <span class="badge badge-accent text-xs" style="margin-right:4px;">{tag}</span>
                      {/each}
                    </td>
                    <td style="text-align:right;" class="font-semibold text-expense">{formatCurrency(tx.amount, (tx as any).currency)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        {:else}
          <div class="empty-state text-sm text-muted" style="padding:24px 0;text-align:center;">No tax-deductible expenses recorded for {selectedYear}. Tag transactions with <code>#tax</code> or <code>#business</code> to include them here.</div>
        {/if}
      {/if}
    </div>

    <!-- Section 2: Automation Rules -->
    <div class="card p-5">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
        <div style="display:flex;align-items:center;gap:10px;">
          <div class="stat-icon" style="background:color-mix(in srgb, var(--color-income) 12%, transparent);color:var(--color-income);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
          </div>
          <div>
            <h2 class="text-lg font-semibold">Automated Categorization Rules</h2>
            <p class="text-muted text-xs">Automatically assign categories and tags when new transactions match text patterns.</p>
          </div>
        </div>
      </div>

      {#if rules.length > 0}
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Rule Name</th>
                <th>Keyword Match</th>
                <th>Auto-Category</th>
                <th>Auto-Tags</th>
                <th style="width:80px;text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              {#each rules as rule}
                <tr>
                  <td class="font-semibold text-sm">{rule.name}</td>
                  <td><code style="background:color-mix(in srgb, var(--color-accent) 15%, transparent);padding:2px 8px;border-radius:4px;color:var(--color-accent);">"{rule.matchKeyword}"</code></td>
                  <td>{rule.categoryName ?? '—'}</td>
                  <td>
                    {#each rule.autoTags as tag}
                      <span class="badge badge-default text-xs" style="margin-right:4px;">{tag}</span>
                    {/each}
                  </td>
                  <td style="text-align:right;">
                    <button class="btn btn-ghost btn-icon-sm" onclick={() => deletingRuleId = rule.id} title="Delete Rule">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <div class="empty-state text-sm text-muted" style="padding:32px 0;text-align:center;">No automation rules configured yet. Create one or ask the AI Assistant (e.g. <em>"Create an auto rule for Starbucks"</em>).</div>
      {/if}
    </div>
  {/if}
</div>

<!-- Modal: Create Rule -->
<Modal open={showModal} title="Create Automation Rule" onclose={() => (showModal = false)}>
  <form onsubmit={(e) => { e.preventDefault(); createRule(); }} class="flex-col gap-4">
    <div>
      <label class="label" for="ruleNameInput">Rule Name</label>
      <input id="ruleNameInput" class="input" placeholder="e.g. Coffee Shops" bind:value={ruleName} required />
    </div>

    <div>
      <label class="label" for="keywordInput">Matching Keyword (in Description)</label>
      <input id="keywordInput" class="input" placeholder="e.g. Starbucks" bind:value={matchKeyword} required />
    </div>

    <div>
      <label class="label" for="catSelect">Auto Assign Category</label>
      <select id="catSelect" class="input" bind:value={selectedCategoryId}>
        <option value="">None</option>
        {#each categoriesList as cat}
          <option value={cat.id}>{cat.name}</option>
        {/each}
      </select>
    </div>

    <div>
      <label class="label" for="tagsInput">Auto Apply Tags (comma separated)</label>
      <input id="tagsInput" class="input" placeholder="e.g. #Daily, #Coffee" bind:value={ruleTags} />
    </div>

    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
      <button type="button" class="btn btn-secondary" onclick={() => (showModal = false)}>Cancel</button>
      <button type="submit" class="btn btn-primary" disabled={savingRule}>
        {savingRule ? 'Saving...' : 'Save Rule'}
      </button>
    </div>
  </form>
</Modal>

<!-- Modal: Delete Rule -->
<ConfirmModal
  open={deletingRuleId !== null}
  title="Delete Automation Rule"
  message="Are you sure you want to delete this rule?"
  confirmText="Delete Rule"
  loading={deletingRule}
  oncancel={() => deletingRuleId = null}
  onconfirm={confirmDeleteRule}
/>

<style>
  .stat-icon {
    width: 38px;
    height: 38px;
    border-radius: var(--radius);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
</style>
