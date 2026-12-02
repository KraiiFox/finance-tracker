<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { RecurringBill, Category } from '$lib/api/client';
  import { toasts, formatCurrency, autoConvert, activeTargetCurrency, settings as settingsStore } from '$lib/stores';
  import { askAssistant } from '$lib/stores/assistant';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import TransactionModal from '$lib/components/ui/TransactionModal.svelte';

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
    showModal = true;
  }

  function openEdit(bill: RecurringBill) {
    editingBill = bill;
    showModal = true;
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

  let sortedActive = $derived([...activeBills].sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)));
  let nextBill = $derived(sortedActive[0]);
  let fmtM = $derived.by(() => { $autoConvert; $activeTargetCurrency; return (n: number, c?: string) => formatCurrency(n, c || $settingsStore?.currency); });
  function askAboutBill(b: RecurringBill) {
    askAssistant({
      label: `${b.name} · ${b.currency} ${b.amount.toFixed(2)} ${frequencyLabels[b.frequency]?.toLowerCase() ?? b.frequency}`,
      context: `my recurring bill "${b.name}" (${b.currency} ${b.amount.toFixed(2)}, ${frequencyLabels[b.frequency]?.toLowerCase() ?? b.frequency}, next due ${b.nextDueDate}${b.categoryName ? `, category ${b.categoryName}` : ''}${b.isActive ? '' : ', paused'})`,
      suggestions: [
        'How much does this cost me per year?',
        'Has the amount changed over time?',
        'Have I paid it on time recently?',
      ],
    });
  }
  function mon(d: string) { return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short' }); }
  function day(d: string) { return new Date(d + 'T00:00:00').getDate(); }
</script>

{#snippet billRow(bill: RecurringBill, i: number)}
  <li class="bill-row" class:inactive={!bill.isActive} style="animation-delay:{i * 35}ms">
    <span class="cal">
      <span class="cal-mon">{mon(bill.nextDueDate)}</span>
      <span class="cal-day">{day(bill.nextDueDate)}</span>
    </span>
    <span class="bill-main min-w-0">
      <span class="bill-name truncate">{bill.name}</span>
      <span class="bill-sub">
        {#if bill.categoryName}<span class="swatch" style="background:{bill.categoryColor ?? 'var(--color-border-strong)'}"></span>{bill.categoryName} · {/if}{frequencyLabels[bill.frequency]}
      </span>
    </span>
    <span class="bill-status">
      {#if bill.isActive}
        <span class="status {dueDateClass(bill.nextDueDate)}">{dueDateLabel(bill.nextDueDate)}</span>
      {:else}
        <span class="status paused">Paused</span>
      {/if}
    </span>
    <span class="bill-amt">{fmtM(bill.amount, bill.currency)}</span>
    <span class="bill-acts">
      {#if bill.isActive}
        <button class="btn btn-secondary btn-sm pay-btn" onclick={() => markPaid(bill.id)} disabled={markingPaid === bill.id} aria-busy={markingPaid === bill.id}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><polyline points="20 6 9 17 4 12"/></svg>
          Mark paid
        </button>
      {/if}
      <button class="icon-act ask" onclick={() => askAboutBill(bill)} title="Ask AI" aria-label="Ask AI about {bill.name}">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
      </button>
      <button class="icon-act" onclick={() => openEdit(bill)} title="Edit" aria-label="Edit bill">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
      </button>
      <button class="icon-act danger" onclick={() => { deletingId = bill.id; showDeleteModal = true; }} title="Delete" aria-label="Delete bill">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /></svg>
      </button>
    </span>
  </li>
{/snippet}

<div class="page">
  <header class="page-header">
    <div class="page-title">
      <h1>Bills</h1>
      <p>Subscriptions, rent and everything else that repeats.</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        Add bill
      </button>
    </div>
  </header>

  {#if loading}
    <div class="flex items-center justify-center" style="padding:64px;"><LoadingSpinner size={28} /></div>
  {:else if bills.length === 0}
    <div class="empty-state">
      <div style="font-weight:600;color:var(--color-text-primary);font-size:1.071rem;">No recurring bills yet</div>
      <p>Track subscriptions, rent and other regular expenses, and mark them paid in one click.</p>
      <button class="btn btn-primary" onclick={openAdd}>Add your first bill</button>
    </div>
  {:else}
    <section class="hero-card summary">
      <div class="sum-main">
        <div class="section-title">Monthly commitment</div>
        <div class="sum-figure">{fmtM(monthlyTotal)}</div>
        <div class="sum-sub">≈ {fmtM(monthlyTotal * 12)} per year</div>
      </div>
      <dl class="sum-facts">
        <div><dt>Active</dt><dd>{activeBills.length}</dd></div>
        <div><dt>Paused</dt><dd>{inactiveBills.length}</dd></div>
        <div>
          <dt>Next up</dt>
          <dd class="next">{#if nextBill}<span class="truncate">{nextBill.name}</span><small>{dueDateLabel(nextBill.nextDueDate)}</small>{:else}—{/if}</dd>
        </div>
      </dl>
    </section>

    <section class="panel">
      <div class="list-head">
        <h2>Upcoming</h2>
        <span class="muted">Sorted by due date</span>
      </div>
      <ul class="bill-list">
        {#each sortedActive as bill, i (bill.id)}
          {@render billRow(bill, i)}
        {/each}
      </ul>
    </section>

    {#if inactiveBills.length > 0}
      <section class="panel">
        <div class="list-head"><h2>Paused</h2></div>
        <ul class="bill-list">
          {#each inactiveBills as bill, i (bill.id)}
            {@render billRow(bill, i)}
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</div>

<!-- Modal: Add / Edit Recurring Bill -->
<TransactionModal
  open={showModal}
  billToEdit={editingBill}
  initialTab="bill"
  onclose={() => (showModal = false)}
  onSuccess={load}
/>

<Modal open={showDeleteModal} title="Delete Bill" onclose={() => showDeleteModal = false} size="sm">
  <p>Are you sure you want to delete this recurring bill?</p>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showDeleteModal = false}>Cancel</button>
    <button class="btn btn-danger-solid" onclick={handleDelete}>Delete</button>
  {/snippet}
</Modal>

<style>
  .summary::after { width: 170px; height: 170px; right: -50px; bottom: -110px; }
  .summary::before { right: -110px; top: -140px; }
  .summary { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 40px; align-items: end; }
  .summary .section-title { color: inherit; opacity: 0.72; font-size: 0.929rem; }
  .sum-figure { font-size: clamp(2.6rem, 5vw, 3.6rem); font-weight: 800; letter-spacing: -0.045em; line-height: 1.05; margin-top: 4px; }
  .sum-sub { margin-top: 8px; font-size: 0.929rem; opacity: 0.72; font-weight: 600; }
  .sum-facts { display: grid; grid-template-columns: 1fr 1fr 2fr; gap: 16px; position: relative; }
  .sum-facts > div { background: rgba(255, 255, 255, 0.1); border-radius: 18px; padding: 14px 16px; min-width: 0; }
  .sum-facts dt { font-size: 0.857rem; opacity: 0.72; font-weight: 600; margin-bottom: 4px; }
  .sum-facts dd { font-size: 1.429rem; font-weight: 800; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
  .sum-facts dd.next { display: flex; flex-direction: column; font-size: 1.071rem; }
  .sum-facts dd.next small { font-size: 0.821rem; color: #FFC2AF; font-weight: 700; margin-top: 2px; }

  .list-head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 8px; }
  .list-head h2 { font-size: 1.286rem; font-weight: 800; letter-spacing: -0.025em; }
  .muted { font-size: 0.857rem; color: var(--color-text-muted); font-weight: 600; }

  .bill-list { list-style: none; isolation: isolate; }
  .bill-row {
    position: relative;
    display: grid;
    grid-template-columns: 48px minmax(0, 1fr) 140px 130px auto;
    align-items: center;
    gap: 18px;
    padding: 12px 0;
    animation: fadeIn 0.32s var(--ease-out) both;
  }
  .bill-row::before {
    content: ''; position: absolute; inset: 0 -12px; border-radius: 18px;
    background: var(--color-bg-hover); opacity: 0; transition: opacity 0.15s ease; z-index: -1;
  }
  .bill-row:hover::before { opacity: 1; }
  .bill-row.inactive { color: var(--color-text-muted); }
  .bill-row.inactive .bill-name, .bill-row.inactive .bill-amt { color: var(--color-text-muted); }

  .cal {
    width: 48px; height: 52px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    border-radius: 16px;
    line-height: 1;
    background: var(--color-bg-elevated);
    transition: transform 0.25s var(--ease-spring), border-color var(--transition);
  }
  .bill-row:hover .cal { transform: rotate(-4deg) scale(1.05); }
  .cal-mon { font-size: 0.643rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: var(--color-expense); }
  .cal-day { font-size: 1.214rem; font-weight: 600; margin-top: 3px; font-variant-numeric: tabular-nums; }

  .bill-main { display: flex; flex-direction: column; gap: 2px; }
  .bill-name { font-weight: 800; font-size: 1rem; }
  .bill-sub { display: flex; align-items: center; gap: 6px; font-size: 0.821rem; color: var(--color-text-muted); }
  .swatch { width: 8px; height: 8px; border-radius: 2px; }

  .status { display: inline-flex; align-items: center; gap: 6px; font-size: 0.821rem; font-weight: 700; padding: 4px 10px; border-radius: 999px; background: var(--color-bg-elevated); }
  .status.soon { background: var(--color-coral-subtle); }
  .status.overdue { background: var(--color-expense-subtle); }
  .status::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .status.ok { color: var(--color-text-secondary); }
  .status.ok::before { background: var(--color-income); }
  .status.soon { color: var(--color-warning); }
  .status.soon::before { animation: pulse 1.6s ease-in-out infinite; }
  .status.overdue { color: var(--color-expense); }
  .status.paused { color: var(--color-text-muted); }

  .bill-amt { text-align: right; font-size: 1rem; font-weight: 800; font-variant-numeric: tabular-nums; }
  .bill-acts { display: flex; align-items: center; justify-content: flex-end; gap: 2px; min-width: 224px; }
  .pay-btn { margin-right: 6px; }
  .pay-btn svg { color: var(--color-income); }
  .icon-act {
    width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center;
    border-radius: 50%; color: var(--color-text-muted); opacity: 0;
    transition: opacity 0.15s ease, background-color var(--transition-fast), color var(--transition-fast);
  }
  .bill-row:hover .icon-act, .bill-row:focus-within .icon-act { opacity: 1; }
  .icon-act:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .icon-act.danger:hover { background: var(--color-expense-subtle); color: var(--color-expense); }

  @media (max-width: 900px) {
    .summary { grid-template-columns: 1fr; gap: 24px; }
    .bill-row { grid-template-columns: 44px minmax(0, 1fr) auto; row-gap: 8px; }
    .bill-status { grid-column: 2; grid-row: 2; }
    .bill-amt { grid-column: 3; grid-row: 1; }
    .bill-acts { grid-column: 2 / -1; grid-row: 3; justify-content: flex-start; min-width: 0; }
    .icon-act { opacity: 1; }
  }
  @media (max-width: 768px) {
    .sum-facts { grid-template-columns: 1fr 1fr; gap: 10px; }
    .sum-facts > div:last-child { grid-column: 1 / -1; }
  }
</style>
