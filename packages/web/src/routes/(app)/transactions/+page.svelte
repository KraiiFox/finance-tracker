<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { Transaction, Category, PaginatedResponse } from '$lib/api/client';
  import { toasts, formatCurrency, formatDate, formatAmountWithConversion, settings as settingsStore } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import TagInput from '$lib/components/ui/TagInput.svelte';

  let loading = $state(true);
  let transactions = $state<Transaction[]>([]);
  let categories = $state<Category[]>([]);
  let pagination = $state({ page: 1, limit: 50, total: 0, totalPages: 1 });

  // Filters & Sorting
  let search = $state('');
  let filterType = $state('');
  let filterCategory = $state('');
  let filterFrom = $state('');
  let filterTo = $state('');
  let minAmount = $state('');
  let maxAmount = $state('');
  let filterTag = $state('');
  let sortBy = $state<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  let datePreset = $state('all');
  let showAdvancedFilters = $state(false);
  let currentPage = $state(1);

  // Modal state
  let showModal = $state(false);
  let editingTx = $state<Transaction | null>(null);
  let showDeleteModal = $state(false);
  let deletingId = $state('');
  let saving = $state(false);

  // Form
  let form = $state({
    type: 'expense' as 'income' | 'expense',
    amount: '',
    currency: 'USD',
    description: '',
    date: new Date().toISOString().slice(0, 10),
    categoryId: '',
    notes: '',
    tags: [] as string[],
  });

  async function load() {
    loading = true;
    try {
      const params: Record<string, string> = {
        page: String(currentPage),
        limit: '50',
      };
      if (search) params.search = search;
      if (filterType) params.type = filterType;
      if (filterCategory) params.categoryId = filterCategory;
      if (filterFrom) params.from = filterFrom;
      if (filterTo) params.to = filterTo;
      if (minAmount) params.minAmount = minAmount;
      if (maxAmount) params.maxAmount = maxAmount;
      if (filterTag) params.tag = filterTag;
      if (sortBy) params.sortBy = sortBy;

      const res = await api.transactions.list(params);
      transactions = res.data;
      pagination = res.pagination;
    } catch (err: unknown) {
      toasts.error('Failed to load transactions', err instanceof Error ? err.message : '');
    } finally {
      loading = false;
    }
  }

  onMount(async () => {
    categories = await api.categories.list();
    await load();
  });

  function applyDatePreset(preset: string) {
    datePreset = preset;
    const now = new Date();
    if (preset === 'all') {
      filterFrom = '';
      filterTo = '';
    } else if (preset === 'this_month') {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      filterFrom = start.toISOString().slice(0, 10);
      filterTo = end.toISOString().slice(0, 10);
    } else if (preset === 'last_month') {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      filterFrom = start.toISOString().slice(0, 10);
      filterTo = end.toISOString().slice(0, 10);
    } else if (preset === 'this_year') {
      filterFrom = `${now.getFullYear()}-01-01`;
      filterTo = `${now.getFullYear()}-12-31`;
    }
    currentPage = 1;
    load();
  }

  function resetAllFilters() {
    search = '';
    filterType = '';
    filterCategory = '';
    filterFrom = '';
    filterTo = '';
    minAmount = '';
    maxAmount = '';
    filterTag = '';
    sortBy = 'date_desc';
    datePreset = 'all';
    currentPage = 1;
    load();
  }

  function openAdd() {
    editingTx = null;
    form = {
      type: 'expense',
      amount: '',
      currency: $settingsStore?.currency || 'USD',
      description: '',
      date: new Date().toISOString().slice(0, 10),
      categoryId: '',
      notes: '',
      tags: [],
    };
    showModal = true;
  }

  function openEdit(tx: Transaction) {
    editingTx = tx;
    form = {
      type: tx.type,
      amount: String(tx.amount),
      currency: tx.currency || $settingsStore?.currency || 'USD',
      description: tx.description,
      date: tx.date,
      categoryId: tx.categoryId ?? '',
      notes: tx.notes ?? '',
      tags: [...tx.tags],
    };
    showModal = true;
  }

  async function handleSave() {
    if (!form.amount || !form.description || !form.date) return;
    saving = true;
    try {
      const data = {
        type: form.type,
        amount: parseFloat(form.amount),
        currency: form.currency || $settingsStore?.currency || 'USD',
        description: form.description,
        date: form.date,
        categoryId: form.categoryId || null,
        notes: form.notes || undefined,
        tags: form.tags,
      };

      if (editingTx) {
        await api.transactions.update(editingTx.id, data);
        toasts.success('Transaction updated');
      } else {
        await api.transactions.create(data);
        toasts.success('Transaction added');
      }
      showModal = false;
      await load();
    } catch (err: unknown) {
      toasts.error('Failed to save transaction', err instanceof Error ? err.message : '');
    } finally {
      saving = false;
    }
  }

  async function handleDelete() {
    if (!deletingId) return;
    try {
      await api.transactions.delete(deletingId);
      toasts.success('Transaction deleted');
      showDeleteModal = false;
      await load();
    } catch (err: unknown) {
      toasts.error('Failed to delete transaction', err instanceof Error ? err.message : '');
    }
  }

  let searchTimeout: NodeJS.Timeout;
  function onSearchInput() {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => { currentPage = 1; load(); }, 300);
  }

  const hasActiveFilters = $derived(
    search || filterType || filterCategory || filterFrom || filterTo || minAmount || maxAmount || filterTag || sortBy !== 'date_desc' || datePreset !== 'all'
  );
</script>

<svelte:head><title>Transactions — Finance Tracker</title></svelte:head>

<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Transactions</h1>
      <p>{pagination.total} total transactions found</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        Add Transaction
      </button>
    </div>
  </div>

  <!-- Primary Filters Bar -->
  <div class="filters-bar card card-sm">
    <div class="input-wrapper" style="flex:2;min-width:220px;">
      <svg class="input-icon-left" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
      <input class="form-input has-icon-left" placeholder="Search description, notes..." bind:value={search} oninput={onSearchInput} />
    </div>

    <!-- Type -->
    <select class="form-input" style="flex:1;min-width:130px;" bind:value={filterType} onchange={() => { currentPage=1; load(); }}>
      <option value="">All Types</option>
      <option value="income">Income</option>
      <option value="expense">Expense</option>
    </select>

    <!-- Category -->
    <select class="form-input" style="flex:1;min-width:150px;" bind:value={filterCategory} onchange={() => { currentPage=1; load(); }}>
      <option value="">All Categories</option>
      {#each categories as cat}
        <option value={cat.id}>{cat.name}</option>
      {/each}
    </select>

    <!-- Date Presets -->
    <select class="form-input" style="flex:1;min-width:140px;" bind:value={datePreset} onchange={(e) => applyDatePreset((e.target as HTMLSelectElement).value)}>
      <option value="all">All Time</option>
      <option value="this_month">This Month</option>
      <option value="last_month">Last Month</option>
      <option value="this_year">This Year</option>
      <option value="custom">Custom Date</option>
    </select>

    <!-- Sort By -->
    <select class="form-input" style="flex:1;min-width:160px;" bind:value={sortBy} onchange={() => { currentPage=1; load(); }}>
      <option value="date_desc">Newest First</option>
      <option value="date_asc">Oldest First</option>
      <option value="amount_desc">Amount (High → Low)</option>
      <option value="amount_asc">Amount (Low → High)</option>
    </select>

    <!-- Advanced Filter Toggle Button -->
    <button
      class="btn btn-secondary"
      class:active={showAdvancedFilters}
      onclick={() => showAdvancedFilters = !showAdvancedFilters}
      title="Toggle Advanced Filters"
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" /></svg>
      Filter
    </button>
  </div>

  <!-- Advanced Filters Drawer -->
  {#if showAdvancedFilters}
    <div class="card card-sm animate-fade-in" style="background:var(--color-bg-elevated);margin-top:-12px;margin-bottom:16px;">
      <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(180px, 1fr));gap:14px;align-items:end;">
        <div class="form-group">
          <label class="form-label" for="filter-from">From Date</label>
          <input id="filter-from" type="date" class="form-input" bind:value={filterFrom} onchange={() => { datePreset='custom'; currentPage=1; load(); }} />
        </div>
        <div class="form-group">
          <label class="form-label" for="filter-to">To Date</label>
          <input id="filter-to" type="date" class="form-input" bind:value={filterTo} onchange={() => { datePreset='custom'; currentPage=1; load(); }} />
        </div>
        <div class="form-group">
          <label class="form-label" for="filter-min">Min Amount ({$settingsStore?.currency || '$'})</label>
          <input id="filter-min" type="number" step="0.01" class="form-input" placeholder="0.00" bind:value={minAmount} oninput={onSearchInput} />
        </div>
        <div class="form-group">
          <label class="form-label" for="filter-max">Max Amount ({$settingsStore?.currency || '$'})</label>
          <input id="filter-max" type="number" step="0.01" class="form-input" placeholder="10000.00" bind:value={maxAmount} oninput={onSearchInput} />
        </div>
        <div class="form-group">
          <label class="form-label" for="filter-tag">Tag Filter</label>
          <input id="filter-tag" type="text" class="form-input" placeholder="e.g. #tax, deductible" bind:value={filterTag} oninput={onSearchInput} />
        </div>
      </div>
    </div>
  {/if}

  <!-- Active Filter Badges Bar -->
  {#if hasActiveFilters}
    <div class="active-filters-bar">
      <span class="text-xs text-muted font-medium">ACTIVE FILTERS:</span>
      {#if search}<span class="badge badge-default">Search: "{search}"</span>{/if}
      {#if filterType}<span class="badge badge-default">Type: {filterType}</span>{/if}
      {#if filterCategory}
        <span class="badge badge-default">Category: {categories.find(c => c.id === filterCategory)?.name ?? filterCategory}</span>
      {/if}
      {#if filterFrom || filterTo}<span class="badge badge-default">Date: {filterFrom || '...'} → {filterTo || '...'}</span>{/if}
      {#if minAmount}<span class="badge badge-default">Min: {formatCurrency(parseFloat(minAmount))}</span>{/if}
      {#if maxAmount}<span class="badge badge-default">Max: {formatCurrency(parseFloat(maxAmount))}</span>{/if}
      {#if filterTag}<span class="badge badge-default">Tag: {filterTag}</span>{/if}
      {#if sortBy !== 'date_desc'}<span class="badge badge-default">Sort: {sortBy}</span>{/if}

      <button type="button" class="btn btn-ghost btn-xs text-expense" onclick={resetAllFilters}>
        Clear All Filters
      </button>
    </div>
  {/if}

  <!-- Transactions Table -->
  <div class="card" style="padding:0;">
    {#if loading}
      <div style="display:flex;align-items:center;justify-content:center;padding:48px;">
        <LoadingSpinner size={28} />
      </div>
    {:else if transactions.length === 0}
      <div class="empty-state">
        <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /></svg>
        <div style="font-weight:500;">No transactions found</div>
        <p>Try adjusting your search criteria or clear your active filters.</p>
        <button type="button" class="btn btn-secondary btn-sm" style="margin-top:12px;" onclick={resetAllFilters}>
          Reset Filters
        </button>
      </div>
    {:else}
      <div class="table-wrapper" style="border:none;">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Description</th>
              <th>Category</th>
              <th>Type</th>
              <th style="text-align:right;">Amount</th>
              <th style="text-align:right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            {#each transactions as tx}
              {@const convertedInfo = formatAmountWithConversion(tx.amount, tx.currency)}
              <tr>
                <td class="text-muted text-sm" style="white-space:nowrap;">{tx.date}</td>
                <td>
                  <div class="truncate font-medium" style="max-width:280px;color:var(--color-text-primary);">{tx.description}</div>
                  {#if tx.notes}
                    <div class="text-xs text-muted truncate" style="max-width:280px;">{tx.notes}</div>
                  {/if}
                  {#if tx.tags.length > 0}
                    <div style="display:flex;gap:4px;margin-top:4px;flex-wrap:wrap;">
                      {#each tx.tags as tag}
                        <button type="button" class="badge badge-default" style="cursor:pointer;" onclick={() => { filterTag = tag; currentPage=1; load(); }}>
                          {tag}
                        </button>
                      {/each}
                    </div>
                  {/if}
                </td>
                <td>
                  {#if tx.categoryName}
                    <span class="badge badge-default">
                      <span class="color-dot" style="background:{tx.categoryColor ?? '#6366F1'};width:6px;height:6px;"></span>
                      {tx.categoryName}
                    </span>
                  {:else}
                    <span class="text-muted text-xs">—</span>
                  {/if}
                </td>
                <td>
                  <span class="badge {tx.type === 'income' ? 'badge-income' : 'badge-expense'}">
                    {tx.type}
                  </span>
                </td>
                <td style="text-align:right;font-weight:600;" class={tx.type === 'income' ? 'text-income' : ''}>
                  <div>{tx.type === 'income' ? '+' : '-'}{convertedInfo.formatted}</div>
                  {#if convertedInfo.isConverted}
                    <div class="text-xs text-muted font-normal" style="font-size:0.714rem;" title="Native logged amount">
                      ({tx.type === 'income' ? '+' : '-'}{convertedInfo.nativeFormatted})
                    </div>
                  {/if}
                </td>
                <td style="text-align:right;">
                  <div style="display:flex;justify-content:flex-end;gap:4px;">
                    <button class="btn btn-ghost btn-icon-sm" onclick={() => openEdit(tx)} title="Edit">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                    </button>
                    <button class="btn btn-ghost btn-icon-sm text-expense" onclick={() => { deletingId = tx.id; showDeleteModal = true; }} title="Delete">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                    </button>
                  </div>
                </td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <!-- Pagination -->
      {#if pagination.totalPages > 1}
        <div style="display:flex;align-items:center;justify-content:space-between;padding:16px 20px;border-top:1px solid var(--color-border);">
          <span class="text-sm text-muted">
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div style="display:flex;gap:8px;">
            <button
              class="btn btn-secondary btn-sm"
              disabled={currentPage <= 1}
              onclick={() => { currentPage--; load(); }}
            >Previous</button>
            <button
              class="btn btn-secondary btn-sm"
              disabled={currentPage >= pagination.totalPages}
              onclick={() => { currentPage++; load(); }}
            >Next</button>
          </div>
        </div>
      {/if}
    {/if}
  </div>
</div>

<!-- Modal: Add / Edit Transaction -->
<Modal open={showModal} title={editingTx ? 'Edit Transaction' : 'Add Transaction'} onclose={() => showModal = false}>
  <div class="flex-col gap-4">
    <div class="grid-2 gap-4">
      <div class="form-group">
        <span class="form-label">Type</span>
        <div style="display:flex;gap:8px;">
          <button
            type="button"
            class="btn flex-1"
            class:btn-primary={form.type === 'expense'}
            class:btn-secondary={form.type !== 'expense'}
            onclick={() => form.type = 'expense'}
          >Expense</button>
          <button
            type="button"
            class="btn flex-1"
            class:btn-primary={form.type === 'income'}
            class:btn-secondary={form.type !== 'income'}
            onclick={() => form.type = 'income'}
          >Income</button>
        </div>
      </div>

      <div class="grid-2 gap-4">
        <div class="form-group">
          <label class="form-label" for="tx-amount">Amount</label>
          <input id="tx-amount" type="number" step="0.01" class="form-input" placeholder="0.00" bind:value={form.amount} required />
        </div>
        <div class="form-group">
          <label class="form-label" for="tx-curr">Currency Code / Symbol</label>
          <input id="tx-curr" type="text" class="form-input font-mono" placeholder="e.g. USD, MYR, RM, $" bind:value={form.currency} required />
        </div>
      </div>
    </div>

    <div class="form-group">
      <label class="form-label" for="tx-desc">Description</label>
      <input id="tx-desc" type="text" class="form-input" placeholder="e.g. Grocery Shopping" bind:value={form.description} required />
    </div>

    <div class="grid-2 gap-4">
      <div class="form-group">
        <label class="form-label" for="tx-date">Date</label>
        <input id="tx-date" type="date" class="form-input" bind:value={form.date} required />
      </div>

      <div class="form-group">
        <label class="form-label" for="tx-cat">Category</label>
        <select id="tx-cat" class="form-input" bind:value={form.categoryId}>
          <option value="">No Category</option>
          {#each categories as cat}
            <option value={cat.id}>{cat.name}</option>
          {/each}
        </select>
      </div>
    </div>

    <div class="form-group">
      <label class="form-label" for="tx-tags">Tags <span class="text-muted" style="font-weight:400;">(press Enter or comma to add)</span></label>
      <TagInput bind:tags={form.tags} id="tx-tags" placeholder="e.g. groceries, essential, tax..." />
    </div>

    <div class="form-group">
      <label class="form-label" for="tx-notes">Notes (optional)</label>
      <textarea id="tx-notes" class="form-input" rows="2" placeholder="Additional details..." bind:value={form.notes}></textarea>
    </div>

    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
      <button type="button" class="btn btn-secondary" onclick={() => showModal = false}>Cancel</button>
      <button type="button" class="btn btn-primary" onclick={handleSave} disabled={saving || !form.amount || !form.description}>
        {#if saving}<LoadingSpinner size={14} color="#fff" />{/if}
        {editingTx ? 'Save Changes' : 'Add Transaction'}
      </button>
    </div>
  </div>
</Modal>

<!-- Modal: Delete Confirmation -->
<Modal open={showDeleteModal} title="Delete Transaction" onclose={() => showDeleteModal = false}>
  <div class="flex-col gap-4">
    <p>Are you sure you want to delete this transaction? This action cannot be undone.</p>
    <div style="display:flex;justify-content:flex-end;gap:10px;">
      <button type="button" class="btn btn-secondary" onclick={() => showDeleteModal = false}>Cancel</button>
      <button type="button" class="btn btn-danger" onclick={handleDelete}>Delete</button>
    </div>
  </div>
</Modal>

<style>
  .active-filters-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    padding: 10px 16px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    margin-bottom: 16px;
  }
  .btn-xs {
    padding: 3px 8px;
    font-size: 0.786rem;
  }
</style>
