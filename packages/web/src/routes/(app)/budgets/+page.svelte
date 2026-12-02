<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { Budget, Category } from '$lib/api/client';
  import { toasts, formatCurrency, autoConvert, activeTargetCurrency, settings as settingsStore } from '$lib/stores';
  import { askAssistant } from '$lib/stores/assistant';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import BudgetModal from '$lib/components/ui/BudgetModal.svelte';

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
    if (pct < 75) return 'var(--chart-4)';
    if (pct < 90) return 'var(--chart-3)';
    return 'var(--color-coral)';
  }

  function openAdd() {
    editingBudget = null;
    showModal = true;
  }

  function openEdit(b: Budget) {
    editingBudget = b;
    showModal = true;
  }

  async function handleDelete() {
    try { await api.budgets.delete(deletingId); toasts.success('Budget deleted'); showDeleteModal = false; await load(); }
    catch (err: unknown) { toasts.error('Failed', err instanceof Error ? err.message : ''); }
  }

  const periodLabels: Record<string, string> = { weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };
  const periodNoun: Record<string, string> = { weekly: 'week', monthly: 'month', quarterly: 'quarter', yearly: 'year' };

  function askAboutBudget(b: Budget) {
    const cur = (b as any).currency ?? $settingsStore?.currency ?? '';
    const noun = periodNoun[b.period] ?? 'period';
    askAssistant({
      label: `${b.name} · ${b.percentage}% used`,
      context: `my "${b.name}" budget (${periodLabels[b.period]?.toLowerCase() ?? b.period}${b.categoryName ? `, category ${b.categoryName}` : ', all spending'}): ${cur} ${(b.spent ?? 0).toFixed(2)} spent of ${cur} ${b.amount.toFixed(2)} this ${noun}, ${b.percentage}% used`,
      suggestions: [
        `What is driving this budget this ${noun}?`,
        `Will I stay within it this ${noun}?`,
        'Where could I cut back?',
      ],
    });
  }

  let fmtM = $derived.by(() => { $autoConvert; $activeTargetCurrency; return (n: number, c?: string) => formatCurrency(n, c || $settingsStore?.currency); });
  type B = Budget & { spent: number; percentage: number; remaining: number };
  let norm = $derived<B[]>(budgets.map((b) => ({ ...b, spent: b.spent ?? 0, percentage: b.percentage ?? 0, remaining: b.remaining ?? 0 })));
  let active = $derived(norm.filter((b) => b.isActive));
  let totBudget = $derived(active.reduce((s, b) => s + b.amount, 0));
  let totSpent = $derived(active.reduce((s, b) => s + b.spent, 0));
  let totPct = $derived(totBudget > 0 ? Math.round((totSpent / totBudget) * 100) : 0);
  let overCount = $derived(active.filter((b) => b.percentage >= 100).length);
  let sorted = $derived([...norm].sort((a, b) => Number(b.isActive) - Number(a.isActive) || b.percentage - a.percentage));
</script>

<div class="page">
  <header class="page-header">
    <div class="page-title">
      <h1>Budgets</h1>
      <p>Limits for the categories that matter, tracked as you spend.</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        New budget
      </button>
    </div>
  </header>

  {#if loading}
    <div class="flex items-center justify-center" style="padding:64px;"><LoadingSpinner size={28} /></div>
  {:else if budgets.length === 0}
    <div class="empty-state">
      <div style="font-weight:600;color:var(--color-text-primary);font-size:1.071rem;">No budgets yet</div>
      <p>Create a budget to see how much you have left to spend in a category.</p>
      <button class="btn btn-primary" onclick={openAdd}>Create your first budget</button>
    </div>
  {:else}
    <section class="hero-card summary">
      <div>
        <div class="section-title">Spent of budgeted</div>
        <div class="sum-figure">
          {fmtM(totSpent)}<span class="of"> / {fmtM(totBudget)}</span>
        </div>
      </div>
      <div class="sum-bar-wrap">
        <div class="sum-bar">
          <span class="sum-fill" style="width:{Math.min(totPct, 100)}%; background:{progressColor(totPct)}"></span>
        </div>
        <div class="sum-legend">
          <span><strong>{totPct}%</strong> used across {active.length} active {active.length === 1 ? 'budget' : 'budgets'}</span>
          <span class:alert={overCount > 0}>{overCount > 0 ? `${overCount} over limit` : 'All within limits'}</span>
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="list-head">
        <span class="lh lh-name">Budget</span>
        <span class="lh lh-prog">Progress</span>
        <span class="lh lh-num">Spent</span>
        <span class="lh lh-num">Left</span>
        <span class="lh lh-act"></span>
      </div>
      <ul class="b-list">
        {#each sorted as budget, i (budget.id)}
          <li class="b-row" class:over={budget.percentage >= 100} class:inactive={!budget.isActive} style="animation-delay:{i * 40}ms">
            <span class="b-name min-w-0">
              <span class="truncate b-title">{budget.name}</span>
              <span class="b-sub">
                {#if budget.categoryName}<span class="swatch" style="background:{budget.categoryColor ?? 'var(--color-border-strong)'}"></span>{budget.categoryName} · {/if}{periodLabels[budget.period]}{#if !budget.isActive} · Inactive{/if}
              </span>
            </span>
            <span class="b-prog">
              <span class="track">
                <span class="fill" style="width:{Math.min(budget.percentage, 100)}%; background:{progressColor(budget.percentage)}; animation-delay:{120 + i * 40}ms"></span>
                <span class="tick75" title="75%"></span>
              </span>
              <span class="pct" style="color:{budget.percentage >= 90 ? progressColor(budget.percentage) : 'var(--color-text-secondary)'}">{budget.percentage}%</span>
            </span>
            <span class="b-num">
              {fmtM(budget.spent, (budget as any).currency)}
              <small>of {fmtM(budget.amount, (budget as any).currency)}</small>
            </span>
            <span class="b-num left" class:neg={budget.percentage >= 100}>
              {budget.percentage >= 100 ? 'Over' : fmtM(budget.remaining, (budget as any).currency)}
            </span>
            <span class="b-act">
              <button class="icon-act ask" onclick={() => askAboutBudget(budget)} aria-label="Ask AI about {budget.name}" title="Ask AI">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
              </button>
              <button class="icon-act" onclick={() => openEdit(budget)} aria-label="Edit budget" title="Edit">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
              </button>
              <button class="icon-act danger" onclick={() => { deletingId = budget.id; showDeleteModal = true; }} aria-label="Delete budget" title="Delete">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /></svg>
              </button>
            </span>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>

<!-- Modal: Create / Edit Budget -->
<BudgetModal
  open={showModal}
  budgetToEdit={editingBudget}
  onclose={() => (showModal = false)}
  onSuccess={load}
/>

<Modal open={showDeleteModal} title="Delete Budget" onclose={() => showDeleteModal = false} size="sm">
  <p>Are you sure you want to delete this budget?</p>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showDeleteModal = false}>Cancel</button>
    <button class="btn btn-danger-solid" onclick={handleDelete}>Delete</button>
  {/snippet}
</Modal>

<style>
  .summary::after { width: 170px; height: 170px; right: -50px; bottom: -110px; }
  .summary::before { right: -110px; top: -140px; }
  .summary { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 48px; align-items: end; }
  .summary .section-title { color: inherit; opacity: 0.72; font-size: 0.929rem; }
  .sum-figure { font-size: clamp(2.4rem, 4.6vw, 3.4rem); font-weight: 800; letter-spacing: -0.045em; line-height: 1.05; margin-top: 4px; white-space: nowrap; }
  .of { opacity: 0.6; font-size: 0.55em; letter-spacing: -0.02em; }
  .sum-bar-wrap { padding-bottom: 6px; position: relative; }
  .sum-bar { height: 14px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
  .sum-fill { display: block; height: 100%; border-radius: 999px; transform-origin: left; animation: growX 1.1s var(--ease-out) both; }
  .sum-legend { display: flex; justify-content: space-between; margin-top: 10px; font-size: 0.929rem; opacity: 0.85; font-weight: 600; }
  .sum-legend strong { font-weight: 800; }
  .sum-legend .alert { color: #FFC2AF; }

  .list-head, .b-row {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1.4fr) 150px 110px 100px;
    gap: 24px;
    align-items: center;
  }
  .list-head { padding: 0 0 10px; border-bottom: 1px solid var(--color-border); }
  .lh { font-size: 0.821rem; font-weight: 700; color: var(--color-text-muted); }
  .lh-num { text-align: right; }

  .b-list { list-style: none; isolation: isolate; }
  .b-row {
    position: relative;
    padding: 16px 0;
    animation: fadeIn 0.32s var(--ease-out) both;
  }
  .b-row::before { content: ''; position: absolute; inset: 0 -12px; border-radius: 18px; background: var(--color-bg-hover); opacity: 0; transition: opacity 0.15s ease; z-index: -1; }
  .b-row:hover::before { opacity: 1; }
  .b-row.inactive { opacity: 0.55; }
  .b-name { display: flex; flex-direction: column; gap: 2px; }
  .b-title { font-weight: 800; font-size: 1rem; }
  .b-sub { display: flex; align-items: center; gap: 6px; font-size: 0.821rem; color: var(--color-text-muted); }
  .swatch { width: 8px; height: 8px; border-radius: 2px; }

  .b-prog { display: flex; align-items: center; gap: 12px; }
  .track { position: relative; flex: 1; height: 12px; border-radius: 999px; background: var(--color-bg-active); overflow: hidden; }
  .fill { display: block; height: 100%; border-radius: 999px; transform-origin: left; animation: growX 0.9s var(--ease-out) both; transition: width 0.6s var(--ease-out); }
  .tick75 { position: absolute; top: 0; bottom: 0; left: 75%; width: 2px; background: var(--color-bg-card); }
  .pct { width: 44px; text-align: right; font-size: 0.857rem; font-weight: 600; font-variant-numeric: tabular-nums; }
  .b-row.over .track { box-shadow: 0 0 0 1px color-mix(in srgb, var(--color-expense) 35%, transparent); }

  .b-num { display: flex; flex-direction: column; align-items: flex-end; font-variant-numeric: tabular-nums; font-weight: 800; white-space: nowrap; }
  .b-num small { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 400; }
  .b-num.left { color: var(--color-text-secondary); }
  .b-num.neg { color: var(--color-expense); font-weight: 600; }

  .b-act { display: flex; justify-content: flex-end; gap: 2px; }
  .icon-act { width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; color: var(--color-text-muted); opacity: 0; transition: opacity 0.15s ease, background-color var(--transition-fast), color var(--transition-fast); }
  .b-row:hover .icon-act, .b-row:focus-within .icon-act { opacity: 1; }
  .icon-act:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .icon-act.danger:hover { background: var(--color-expense-subtle); color: var(--color-expense); }

  @media (max-width: 900px) {
    .summary { grid-template-columns: 1fr; gap: 20px; }
    .list-head { display: none; }
    .b-row { grid-template-columns: minmax(0, 1fr) auto; row-gap: 10px; }
    .b-prog { grid-column: 1 / -1; grid-row: 2; }
    .b-num { grid-column: 2; grid-row: 1; }
    .b-num.left { display: none; }
    .b-act { grid-column: 1 / -1; grid-row: 3; justify-content: flex-start; }
    .icon-act { opacity: 1; }
  }
</style>
