<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { Budget, Category } from '$lib/api/client';
  import { toasts, formatCurrency, autoConvert, activeTargetCurrency, settings as settingsStore } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';

  let loading = $state(true);
  let budgets = $state<Budget[]>([]);
  let categories = $state<Category[]>([]);
  let showModal = $state(false);
  let editingBudget = $state<Budget | null>(null);
  let showDeleteModal = $state(false);
  let deletingId = $state('');
  let saving = $state(false);

  let form = $state({
    name: '',
    amount: '',
    period: 'monthly',
    categoryId: '',
    startDate: new Date().toISOString().slice(0, 7) + '-01',
    isActive: true,
  });

  async function load() {
    loading = true;
    try { budgets = await api.budgets.list(); }
    catch (err: unknown) { toasts.error('Failed to load budgets', err instanceof Error ? err.message : ''); }
    finally { loading = false; }
  }

  onMount(async () => { categories = await api.categories.list(); await load(); });

  function progressColor(pct: number): string {
    if (pct < 75) return 'var(--color-income)';
    if (pct < 90) return 'var(--color-warning)';
    return 'var(--color-expense)';
  }

  function openAdd() {
    editingBudget = null;
    form = { name: '', amount: '', period: 'monthly', categoryId: '', startDate: new Date().toISOString().slice(0, 7) + '-01', isActive: true };
    showModal = true;
  }

  function openEdit(b: Budget) {
    editingBudget = b;
    form = { name: b.name, amount: String(b.amount), period: b.period, categoryId: b.categoryId ?? '', startDate: b.startDate, isActive: b.isActive };
    showModal = true;
  }

  async function handleSave() {
    if (!form.name || !form.amount) return;
    saving = true;
    try {
      const data = { name: form.name, amount: parseFloat(form.amount), period: form.period as any, categoryId: form.categoryId || null, startDate: form.startDate, isActive: form.isActive };
      if (editingBudget) { await api.budgets.update(editingBudget.id, data); toasts.success('Budget updated'); }
      else { await api.budgets.create(data); toasts.success('Budget created'); }
      showModal = false; await load();
    } catch (err: unknown) { toasts.error('Failed', err instanceof Error ? err.message : ''); }
    finally { saving = false; }
  }

  async function handleDelete() {
    try { await api.budgets.delete(deletingId); toasts.success('Budget deleted'); showDeleteModal = false; await load(); }
    catch (err: unknown) { toasts.error('Failed', err instanceof Error ? err.message : ''); }
  }

  const periodLabels: Record<string, string> = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };
</script>

<svelte:head><title>Budgets — Finance Tracker</title></svelte:head>

<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Budgets</h1>
      <p>Track your spending limits and goals</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        New Budget
      </button>
    </div>
  </div>

  {#if loading}
    <div class="flex items-center justify-center" style="padding:64px;"><LoadingSpinner size={32} /></div>
  {:else if budgets.length === 0}
    <div class="card empty-state">
      <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" /><path d="M3 5v14a2 2 0 0 0 2 2h16v-5" /><path d="M18 12a2 2 0 0 0 0 4h4v-4z" /></svg>
      <div style="font-weight:500;">No budgets yet</div>
      <p>Create budgets to track and control your spending.</p>
      <button class="btn btn-primary" onclick={openAdd}>Create your first budget</button>
    </div>
  {:else}
    <div class="grid-auto stagger">
      {#each budgets as budget}
        <div class="budget-card" class:over={budget.percentage >= 100}>
          <div class="budget-header">
            <div style="min-width:0;flex:1;">
              {#if budget.categoryColor}
                <div style="display:flex;align-items:center;gap:6px;">
                  <div class="color-dot" style="background:{budget.categoryColor};"></div>
                  <span class="text-muted text-xs">{budget.categoryName}</span>
                </div>
              {/if}
              <div class="truncate" style="font-size:0.929rem;font-weight:600;margin-top:2px;">{budget.name}</div>
            </div>
            <div style="display:flex;gap:4px;">
              <button class="btn btn-ghost btn-icon-sm" onclick={() => openEdit(budget)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
              </button>
              <button class="btn btn-ghost btn-icon-sm" style="color:var(--color-expense);" onclick={() => { deletingId = budget.id; showDeleteModal = true; }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4h6v2" /></svg>
              </button>
            </div>
          </div>

          <div class="budget-amounts">
            <div>
              <div class="text-muted text-xs">Spent</div>
              <div class="font-bold" style="font-size:1.2rem;color:{progressColor(budget.percentage)};">{$autoConvert, $activeTargetCurrency, formatCurrency(budget.spent, (budget as any).currency || $settingsStore?.currency)}</div>
            </div>
            <div style="text-align:right;">
              <div class="text-muted text-xs">Budget</div>
              <div class="font-semibold">{$autoConvert, $activeTargetCurrency, formatCurrency(budget.amount, (budget as any).currency || $settingsStore?.currency)}</div>
            </div>
          </div>

          <div>
            <div class="progress-bar">
              <div
                class="progress-fill"
                style="width:{Math.min(budget.percentage, 100)}%;background:{progressColor(budget.percentage)};"
              ></div>
            </div>
            <div style="display:flex;justify-content:space-between;margin-top:6px;">
              <span class="text-xs text-muted">{budget.percentage}% used</span>
              <span class="text-xs" style="color:{progressColor(budget.percentage)};"
                >{budget.percentage >= 100 ? 'Over budget' : `${formatCurrency(budget.remaining, (budget as any).currency || $settingsStore?.currency)} remaining`}</span>
            </div>
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;">
            <span class="badge badge-default">{periodLabels[budget.period]}</span>
            {#if !budget.isActive}<span class="badge badge-default">Inactive</span>{/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

<Modal open={showModal} title={editingBudget ? 'Edit Budget' : 'New Budget'} onclose={() => showModal = false}>
  <div class="flex-col gap-4">
    <div class="form-group">
      <label class="form-label">Budget Name</label>
      <input type="text" class="form-input" placeholder="e.g. Monthly Groceries" bind:value={form.name} />
    </div>
    <div class="grid-2">
      <div class="form-group">
        <label class="form-label">Amount</label>
        <input type="number" step="0.01" min="0" class="form-input" placeholder="0.00" bind:value={form.amount} />
      </div>
      <div class="form-group">
        <label class="form-label">Period</label>
        <select class="form-input" bind:value={form.period}>
          <option value="weekly">Weekly</option>
          <option value="monthly">Monthly</option>
          <option value="quarterly">Quarterly</option>
          <option value="yearly">Yearly</option>
        </select>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Category (optional)</label>
      <select class="form-input" bind:value={form.categoryId}>
        <option value="">All spending (no category filter)</option>
        {#each categories.filter(c => c.type === 'expense' || c.type === 'both') as cat}
          <option value={cat.id}>{cat.name}</option>
        {/each}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Start Date</label>
      <input type="date" class="form-input" bind:value={form.startDate} />
    </div>
    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.886rem;">
      <input type="checkbox" bind:checked={form.isActive} />
      Active
    </label>
  </div>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showModal = false}>Cancel</button>
    <button class="btn btn-primary" onclick={handleSave} disabled={saving}>
      {#if saving}<LoadingSpinner size={14} color="#fff" />{/if}
      {editingBudget ? 'Save Changes' : 'Create Budget'}
    </button>
  {/snippet}
</Modal>

<Modal open={showDeleteModal} title="Delete Budget" onclose={() => showDeleteModal = false} size="sm">
  <p>Are you sure you want to delete this budget?</p>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showDeleteModal = false}>Cancel</button>
    <button class="btn btn-danger" onclick={handleDelete}>Delete</button>
  {/snippet}
</Modal>

<style>
  .budget-card {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    transition: border-color var(--transition), transform var(--transition);
  }
  .budget-card:hover { border-color: var(--color-border-strong); transform: translateY(-1px); }
  .budget-card.over { border-color: rgba(239,68,68,0.3); }
  .budget-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
  .budget-amounts { display: flex; justify-content: space-between; align-items: flex-end; }
</style>
