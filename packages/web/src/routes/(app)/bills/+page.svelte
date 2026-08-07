<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { RecurringBill, Category } from '$lib/api/client';
  import { toasts, formatCurrency, autoConvert, activeTargetCurrency, settings as settingsStore } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import TagInput from '$lib/components/ui/TagInput.svelte';

  let loading = $state(true);
  let bills = $state<RecurringBill[]>([]);
  let categories = $state<Category[]>([]);
  let showModal = $state(false);
  let editingBill = $state<RecurringBill | null>(null);
  let showDeleteModal = $state(false);
  let deletingId = $state('');
  let saving = $state(false);
  let markingPaid = $state<string | null>(null);

  let form = $state({
    name: '',
    amount: '',
    currency: 'USD',
    frequency: 'monthly',
    nextDueDate: '',
    categoryId: '',
    notes: '',
    isActive: true,
    autoLog: false,
    tags: [] as string[],
  });

  const frequencyLabels: Record<string, string> = {
    daily: 'Daily', weekly: 'Weekly', biweekly: 'Every 2 Weeks',
    monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly',
  };

  function daysUntil(dateStr: string): number {
    const d = new Date(dateStr);
    const today = new Date();
    today.setHours(0,0,0,0);
    return Math.round((d.getTime() - today.getTime()) / 86400000);
  }

  function dueDateClass(dateStr: string): string {
    const days = daysUntil(dateStr);
    if (days < 0) return 'overdue';
    if (days <= 3) return 'soon';
    return 'ok';
  }

  function dueDateLabel(dateStr: string): string {
    const days = daysUntil(dateStr);
    if (days < 0) return `${Math.abs(days)}d overdue`;
    if (days === 0) return 'Due today';
    if (days === 1) return 'Due tomorrow';
    return `Due in ${days}d`;
  }

  async function load() {
    loading = true;
    try {
      bills = await api.bills.list();
    } catch (err: unknown) {
      toasts.error('Failed to load bills', err instanceof Error ? err.message : '');
    } finally {
      loading = false;
    }
  }

  onMount(async () => {
    categories = await api.categories.list();
    await load();
  });

  function openAdd() {
    editingBill = null;
    form = { name: '', amount: '', currency: $settingsStore?.currency || 'USD', frequency: 'monthly', nextDueDate: new Date().toISOString().slice(0,10), categoryId: '', notes: '', isActive: true, autoLog: false, tags: [] };
    showModal = true;
  }

  function openEdit(bill: RecurringBill) {
    editingBill = bill;
    form = { name: bill.name, amount: String(bill.amount), currency: bill.currency || $settingsStore?.currency || 'USD', frequency: bill.frequency, nextDueDate: bill.nextDueDate, categoryId: bill.categoryId ?? '', notes: bill.notes ?? '', isActive: bill.isActive, autoLog: bill.autoLog, tags: [] };
    showModal = true;
  }

  async function handleSave() {
    if (!form.name || !form.amount || !form.nextDueDate) return;
    saving = true;
    try {
      const data = { name: form.name, amount: parseFloat(form.amount), currency: form.currency || $settingsStore?.currency || 'USD', frequency: form.frequency as any, nextDueDate: form.nextDueDate, categoryId: form.categoryId || null, notes: form.notes || undefined, isActive: form.isActive, autoLog: form.autoLog };
      if (editingBill) { await api.bills.update(editingBill.id, data); toasts.success('Bill updated'); }
      else { await api.bills.create(data); toasts.success('Bill added'); }
      showModal = false; await load();
    } catch (err: unknown) { toasts.error('Failed to save', err instanceof Error ? err.message : ''); }
    finally { saving = false; }
  }

  async function markPaid(id: string) {
    markingPaid = id;
    try {
      await api.bills.markPaid(id);
      toasts.success('Bill marked as paid');
      await load();
    } catch (err: unknown) { toasts.error('Failed', err instanceof Error ? err.message : ''); }
    finally { markingPaid = null; }
  }

  async function handleDelete() {
    try {
      await api.bills.delete(deletingId);
      toasts.success('Bill deleted');
      showDeleteModal = false;
      await load();
    } catch (err: unknown) { toasts.error('Failed', err instanceof Error ? err.message : ''); }
  }

  let activeBills = $derived(bills.filter(b => b.isActive));
  let inactiveBills = $derived(bills.filter(b => !b.isActive));
  let monthlyTotal = $derived(activeBills.reduce((s, b) => {
    const mults: Record<string, number> = { daily: 30, weekly: 4.33, biweekly: 2.17, monthly: 1, quarterly: 1/3, yearly: 1/12 };
    return s + b.amount * (mults[b.frequency] ?? 1);
  }, 0));
</script>

<svelte:head><title>Recurring Bills — Finance Tracker</title></svelte:head>

<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Recurring Bills</h1>
      <p>{activeBills.length} active bills • {$autoConvert, $activeTargetCurrency, formatCurrency(monthlyTotal, $settingsStore?.currency)}/month estimated</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        Add Bill
      </button>
    </div>
  </div>

  {#if loading}
    <div class="flex items-center justify-center" style="padding:64px;">
      <LoadingSpinner size={32} />
    </div>
  {:else if bills.length === 0}
    <div class="card empty-state">
      <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" /></svg>
      <div style="font-weight:500;">No recurring bills yet</div>
      <p>Track subscriptions, rent, and other regular expenses.</p>
      <button class="btn btn-primary" onclick={openAdd}>Add your first bill</button>
    </div>
  {:else}
    <div class="grid-auto stagger">
      {#each [...activeBills, ...inactiveBills] as bill}
        <div class="bill-card" class:inactive={!bill.isActive}>
          <div class="bill-card-header">
            <div style="display:flex;align-items:center;gap:8px;">
              {#if bill.categoryColor}
                <div class="color-dot" style="background:{bill.categoryColor};width:10px;height:10px;"></div>
              {/if}
              <div class="truncate" style="font-size:0.929rem;font-weight:600;">{bill.name}</div>
            </div>
            <div class="bill-actions">
              <button class="btn btn-ghost btn-icon-sm" onclick={() => openEdit(bill)} title="Edit">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
              </button>
              <button class="btn btn-ghost btn-icon-sm" style="color:var(--color-expense);" onclick={() => { deletingId = bill.id; showDeleteModal = true; }} title="Delete">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4h6v2" /></svg>
              </button>
            </div>
          </div>

          <div class="bill-amount amount-expense">{$autoConvert, $activeTargetCurrency, formatCurrency(bill.amount, bill.currency || $settingsStore?.currency)}</div>

          <div class="bill-meta">
            <span class="badge badge-default">{frequencyLabels[bill.frequency]}</span>
            {#if bill.categoryName}
              <span class="badge badge-default">{bill.categoryName}</span>
            {/if}
          </div>

          {#if bill.isActive}
            <div class="due-date {dueDateClass(bill.nextDueDate)}">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>
              {dueDateLabel(bill.nextDueDate)} &mdash; {bill.nextDueDate}
            </div>

            <button
              class="btn btn-secondary w-full btn-sm"
              onclick={() => markPaid(bill.id)}
              disabled={markingPaid === bill.id}
            >
              {#if markingPaid === bill.id}<LoadingSpinner size={12} />{/if}
              Mark as Paid
            </button>
          {:else}
            <span class="badge badge-default" style="align-self:flex-start;">Inactive</span>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</div>

<!-- Modal -->
<Modal open={showModal} title={editingBill ? 'Edit Bill' : 'Add Recurring Bill'} onclose={() => showModal = false}>
  <div class="flex-col gap-4">
    <div class="form-group">
      <label class="form-label">Bill Name</label>
      <input type="text" class="form-input" placeholder="e.g. Netflix, Rent, Gym" bind:value={form.name} />
    </div>
    <div class="grid-2 gap-4">
      <div class="form-group">
        <label class="form-label">Amount</label>
        <input type="number" step="0.01" min="0" class="form-input" placeholder="0.00" bind:value={form.amount} />
      </div>
      <div class="form-group">
        <label class="form-label">Currency Code / Symbol</label>
        <input type="text" class="form-input font-mono" placeholder="USD, MYR, RM, $" bind:value={form.currency} />
      </div>
    </div>
    <div class="grid-2 gap-4">
      <div class="form-group">
        <label class="form-label">Frequency</label>
        <select class="form-input" bind:value={form.frequency}>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Every 2 Weeks</option>
          <option value="monthly">Monthly</option>
          <option value="quarterly">Quarterly</option>
          <option value="yearly">Yearly</option>
        </select>
      </div>
      <div class="form-group">
        <label class="form-label">Next Due Date</label>
        <input type="date" class="form-input" bind:value={form.nextDueDate} />
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Category (optional)</label>
      <select class="form-input" bind:value={form.categoryId}>
        <option value="">No category</option>
        {#each categories.filter(c => c.type === 'expense' || c.type === 'both') as cat}
          <option value={cat.id}>{cat.name}</option>
        {/each}
      </select>
    </div>
    <div class="form-group">
      <label class="form-label">Notes (optional)</label>
      <textarea class="form-input" rows="2" bind:value={form.notes}></textarea>
    </div>
    <div class="form-group">
      <label class="form-label" for="bill-tags">Tags <span class="text-muted" style="font-weight:400;">(press Enter or comma to add)</span></label>
      <TagInput bind:tags={form.tags} id="bill-tags" placeholder="e.g. subscription, essential..." />
    </div>
    <div style="display:flex;gap:16px;">
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.886rem;">
        <input type="checkbox" bind:checked={form.isActive} />
        Active
      </label>
      <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.886rem;" title="Automatically create a transaction when this bill is due">
        <input type="checkbox" bind:checked={form.autoLog} />
        Auto-log transactions
      </label>
    </div>
  </div>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showModal = false}>Cancel</button>
    <button class="btn btn-primary" onclick={handleSave} disabled={saving}>
      {#if saving}<LoadingSpinner size={14} color="#fff" />{/if}
      {editingBill ? 'Save Changes' : 'Add Bill'}
    </button>
  {/snippet}
</Modal>

<Modal open={showDeleteModal} title="Delete Bill" onclose={() => showDeleteModal = false} size="sm">
  <p>Are you sure you want to delete this recurring bill?</p>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showDeleteModal = false}>Cancel</button>
    <button class="btn btn-danger" onclick={handleDelete}>Delete</button>
  {/snippet}
</Modal>

<style>
  .bill-card {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    transition: border-color var(--transition), transform var(--transition);
  }
  .bill-card:hover { border-color: var(--color-border-strong); transform: translateY(-1px); }
  .bill-card.inactive { opacity: 0.6; }
  .bill-card-header { display: flex; align-items: center; justify-content: space-between; }
  .bill-actions { display: flex; gap: 4px; }
  .bill-amount { font-size: 1.429rem; font-weight: 700; letter-spacing: -0.02em; }
  .bill-meta { display: flex; gap: 6px; flex-wrap: wrap; }
  .due-date {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.786rem;
    font-weight: 500;
    padding: 6px 10px;
    border-radius: var(--radius-sm);
  }
  .due-date.ok { background: var(--color-income-subtle); color: var(--color-income); }
  .due-date.soon { background: var(--color-warning-subtle); color: var(--color-warning); }
  .due-date.overdue { background: var(--color-expense-subtle); color: var(--color-expense); }
</style>
