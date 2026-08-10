<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { page } from '$app/stores';
  import { api } from '$lib/api/client';
  import type { Transaction, Category, PaginatedResponse, PaymentMethod } from '$lib/api/client';
  import { toasts, formatCurrency, formatDate, formatAmountWithConversion, settings as settingsStore } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import TransactionModal from '$lib/components/ui/TransactionModal.svelte';
  import TagInput from '$lib/components/ui/TagInput.svelte';
  import SwipeRow from '$lib/components/ui/SwipeRow.svelte';
  import { categoryIconEmoji } from '$lib/components/ui/categoryIcons';

  let loading = $state(true);
  let transactions = $state<Transaction[]>([]);
  let categories = $state<Category[]>([]);
  let paymentMethodsList = $state<PaymentMethod[]>([]);
  let pagination = $state({ page: 1, limit: 50, total: 0, totalPages: 1 });
  let pageSize = $state(50);

  // Filters & Sorting
  let search = $state($page.url.searchParams.get('search') ?? '');
  let filterType = $state('');
  let filterCategory = $state('');
  let filterPaymentMethod = $state('');
  let filterFrom = $state('');
  let filterTo = $state('');
  let minAmount = $state('');
  let maxAmount = $state('');
  let filterTags = $state<string[]>([]);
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
        limit: String(pageSize),
      };
      if (search) params.search = search;
      if (filterType) params.type = filterType;
      if (filterCategory) params.categoryId = filterCategory;
      if (filterPaymentMethod) params.paymentMethodId = filterPaymentMethod;
      if (filterFrom) params.from = filterFrom;
      if (filterTo) params.to = filterTo;
      if (minAmount) params.minAmount = minAmount;
      if (maxAmount) params.maxAmount = maxAmount;
      if (filterTags.length > 0) params.tag = filterTags.join(',');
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

  let lastFilterTagKey = '';
  $effect(() => {
    // Reload only when the tag filter content actually changes. load() reads
    // search and the other filters too, so wrap it in untrack() to keep those
    // from re-triggering this effect on every keystroke.
    const key = filterTags.join('\u0000');
    if (key === lastFilterTagKey) return;
    lastFilterTagKey = key;
    untrack(() => {
      currentPage = 1;
      load();
    });
  });

  // React to URL search param changes (e.g. from the command palette's
  // "search transactions" results, which navigate to /transactions?search=...).
  // Compare against a snapshot instead of `search` so that typing in the search
  // box does not immediately clear itself (the URL stays empty while typing).
  let lastUrlSearch = $page.url.searchParams.get('search') ?? '';
  $effect(() => {
    const urlSearch = $page.url.searchParams.get('search') ?? '';
    if (urlSearch === lastUrlSearch) return;
    lastUrlSearch = urlSearch;
    untrack(() => {
      search = urlSearch;
      currentPage = 1;
      load();
    });
  });

  onMount(async () => {
    const [cats, pms] = await Promise.all([
      api.categories.list().catch(() => []),
      api.paymentMethods.list().catch(() => []),
    ]);
    categories = cats;
    paymentMethodsList = pms;
    await load();
  });

  function goToPage(page: number) {
    const totalPages = pagination.totalPages ?? 1;
    const clamped = Math.max(1, Math.min(page, totalPages));
    if (clamped === currentPage) return;
    currentPage = clamped;
    load();
  }

  function changePageSize() {
    currentPage = 1;
    load();
  }

  function pageList(): number[] {
    const totalPages = pagination.totalPages ?? 1;
    const size = 5;
    let start = Math.max(1, currentPage - Math.floor(size / 2));
    const end = Math.min(totalPages, start + size - 1);
    start = Math.max(1, end - size + 1);
    const pages: number[] = [];
    for (let p = start; p <= end; p++) pages.push(p);
    return pages;
  }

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
    filterPaymentMethod = '';
    filterFrom = '';
    filterTo = '';
    minAmount = '';
    maxAmount = '';
    filterTags = [];
    sortBy = 'date_desc';
    datePreset = 'all';
    currentPage = 1;
    load();
  }

  function openAdd() {
    editingTx = null;
    showModal = true;
  }

  function openEdit(tx: Transaction) {
    editingTx = tx;
    showModal = true;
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
    search || filterType || filterCategory || filterFrom || filterTo || minAmount || maxAmount || filterTags.length > 0 || sortBy !== 'date_desc' || datePreset !== 'all'
  );
</script>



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
    <div class="input-wrapper filter-search">
      <svg class="input-icon-left" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
      <input class="form-input has-icon-left" placeholder="Search description, notes..." bind:value={search} oninput={onSearchInput} />
    </div>

    <!-- Type -->
    <select class="form-input filter-select" bind:value={filterType} onchange={() => { currentPage=1; load(); }}>
      <option value="">All Types</option>
      <option value="income">Income</option>
      <option value="expense">Expense</option>
    </select>

    <!-- Category -->
    <select class="form-input filter-select" bind:value={filterCategory} onchange={() => { currentPage=1; load(); }}>
      <option value="">All Categories</option>
      {#each categories as cat}
        <option value={cat.id}>{cat.name}</option>
      {/each}
    </select>

    <!-- Payment Method -->
    <select class="form-input filter-select" bind:value={filterPaymentMethod} onchange={() => { currentPage=1; load(); }}>
      <option value="">All Payment Methods</option>
      {#each paymentMethodsList as pm}
        <option value={pm.id}>{pm.name}</option>
      {/each}
    </select>

    <!-- Date Presets -->
    <select class="form-input filter-select" bind:value={datePreset} onchange={(e) => applyDatePreset((e.target as HTMLSelectElement).value)}>
      <option value="all">All Time</option>
      <option value="this_month">This Month</option>
      <option value="last_month">Last Month</option>
      <option value="this_year">This Year</option>
      <option value="custom">Custom Date</option>
    </select>

    <!-- Sort By -->
    <select class="form-input filter-select" bind:value={sortBy} onchange={() => { currentPage=1; load(); }}>
      <option value="date_desc">Newest First</option>
      <option value="date_asc">Oldest First</option>
      <option value="amount_desc">Amount (High → Low)</option>
      <option value="amount_asc">Amount (Low → High)</option>
    </select>

    <!-- Advanced Filter Toggle Button -->
    <button
      class="btn btn-secondary filter-btn"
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
        <div class="form-group" style="grid-column: span 2;">
          <label class="form-label" for="filter-tags">Tag Filter</label>
          <TagInput bind:tags={filterTags} id="filter-tags" placeholder="Add tag filter (e.g. tax, business)..." />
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
      {#if filterTags.length > 0}<span class="badge badge-default">Tags: {filterTags.map(t => '#' + t).join(', ')}</span>{/if}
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
      <div class="table-wrapper desktop-table-wrapper" style="border:none;">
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
                        <button type="button" class="badge badge-default" style="cursor:pointer;" onclick={() => { filterTags = filterTags.includes(tag) ? filterTags.filter(t => t !== tag) : [...filterTags, tag]; }}>
                          {tag}
                        </button>
                      {/each}
                    </div>
                  {/if}
                </td>
                <td>
                  {#if tx.categoryName}
                    {@const catObj = categories.find(c => c.id === tx.categoryId)}
                    <span class="badge badge-default" style="border-color:{tx.categoryColor || '#6366F1'}40;background:{tx.categoryColor || '#6366F1'}15;color:var(--color-text-primary);">
                      {#if catObj && categoryIconEmoji(catObj.icon)}
                        <span style="margin-right:4px;font-size:0.9em;">{categoryIconEmoji(catObj.icon)}</span>
                      {:else}
                        <span class="color-dot" style="background:{tx.categoryColor ?? '#6366F1'};width:6px;height:6px;"></span>
                      {/if}
                      {tx.categoryName}
                    </span>
                  {:else}
                    <span class="text-muted text-xs">—</span>
                  {/if}
                  {#if tx.paymentMethodName}
                    <span class="badge badge-default" style="border-color:{tx.paymentMethodColor || '#6366F1'}40;background:{tx.paymentMethodColor || '#6366F1'}15;color:var(--color-text-primary);margin-left:4px;display:inline-flex;align-items:center;gap:4px;">
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" /></svg>
                      {tx.paymentMethodName}
                    </span>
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

      <!-- Mobile Only Transaction Cards -->
      <div class="mobile-tx-cards">
        {#each transactions as tx}
          {@const convertedInfo = formatAmountWithConversion(tx.amount, tx.currency)}
          <SwipeRow>
            {#snippet actions()}
              <button type="button" class="sw-action sw-edit" onclick={() => openEdit(tx)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                <span>Edit</span>
              </button>
              <button type="button" class="sw-action sw-delete" onclick={() => { deletingId = tx.id; showDeleteModal = true; }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                <span>Delete</span>
              </button>
            {/snippet}
            <div class="mobile-tx-card">
              <div class="mobile-tx-main">
                <div class="mobile-cat-pill" style="background:{tx.categoryColor ?? '#6366F1'}18;">
                  <span class="color-dot" style="background:{tx.categoryColor ?? '#6366F1'};"></span>
                </div>
                <div class="mobile-tx-details min-w-0">
                  <div class="mobile-tx-title truncate">{tx.description}</div>
                  <div class="mobile-tx-sub">
                    <span class="mobile-tx-date">{tx.date}</span>
                    {#if tx.categoryName}
                      <span class="mobile-tx-dot">•</span>
                      <span class="mobile-tx-cat truncate">{tx.categoryName}</span>
                    {/if}
                    {#if tx.paymentMethodName}
                      <span class="mobile-tx-dot">•</span>
                      <span class="mobile-tx-cat truncate">{tx.paymentMethodName}</span>
                    {/if}
                  </div>
                  {#if tx.tags.length > 0}
                    <div class="mobile-tx-tags">
                      {#each tx.tags as tag}
                        <span class="badge badge-default text-xs">{tag}</span>
                      {/each}
                    </div>
                  {/if}
                </div>
              </div>

              <div class="mobile-tx-right">
                <div class="mobile-tx-amount {tx.type === 'income' ? 'text-income' : 'text-expense'}">
                  {tx.type === 'income' ? '+' : '-'}{convertedInfo.formatted}
                </div>
              </div>
            </div>
          </SwipeRow>
        {/each}
      </div>

      <!-- Pagination -->
      <div class="pagination-bar">
        <div class="pagination-info text-sm text-muted">
          <span>Showing {((pagination.page - 1) * pagination.limit) + 1}-{Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total}</span>
          <label class="pagination-per-page">
            Per page
            <select
              class="form-input pagination-size"
              bind:value={pageSize}
              onchange={changePageSize}
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={200}>200</option>
            </select>
          </label>
        </div>

        {#if pagination.totalPages > 1}
          <nav class="pagination-nav" aria-label="Pagination">
            <button
              class="btn btn-secondary btn-sm"
              disabled={currentPage <= 1}
              onclick={() => goToPage(1)}
              title="First page"
            >&laquo;</button>
            <button
              class="btn btn-secondary btn-sm"
              disabled={currentPage <= 1}
              onclick={() => goToPage(currentPage - 1)}
            >&lsaquo;</button>

            {#if (pageList()[0] ?? 1) > 1}
              <span class="pagination-ellipsis">…</span>
            {/if}
            {#each pageList() as page}
              <button
                class="btn btn-sm {page === currentPage ? 'btn-primary' : 'btn-secondary'}"
                onclick={() => goToPage(page)}
              >{page}</button>
            {/each}
            {#if (pageList().at(-1) ?? 1) < (pagination.totalPages ?? 1)}
              <span class="pagination-ellipsis">…</span>
            {/if}

            <button
              class="btn btn-secondary btn-sm"
              disabled={currentPage >= pagination.totalPages}
              onclick={() => goToPage(currentPage + 1)}
            >Next</button>
            <button
              class="btn btn-secondary btn-sm"
              disabled={currentPage >= pagination.totalPages}
              onclick={() => goToPage(pagination.totalPages)}
              title="Last page"
            >&raquo;</button>
          </nav>
        {/if}
      </div>
    {/if}
  </div>
</div>

<!-- Modal: Add / Edit Transaction -->
<TransactionModal
  open={showModal}
  transactionToEdit={editingTx}
  onclose={() => (showModal = false)}
  onSuccess={load}
/>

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
  .desktop-table-wrapper { display: block; }
  .mobile-tx-cards { display: none; }

  @media (max-width: 768px) {
    .desktop-table-wrapper { display: none; }
    .mobile-tx-cards {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 10px;
    }

    .mobile-tx-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 14px;
      background: var(--color-bg-elevated);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      transition: border-color var(--transition);
    }

    .mobile-tx-card:active {
      border-color: var(--color-border-strong);
      background: var(--color-bg-hover);
    }

    .mobile-tx-main {
      display: flex;
      align-items: center;
      gap: 12px;
      flex: 1;
      min-width: 0;
    }

    .mobile-cat-pill {
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .mobile-tx-details {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .mobile-tx-title {
      font-size: 0.929rem;
      font-weight: 600;
      color: var(--color-text-primary);
    }

    .mobile-tx-sub {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 0.786rem;
      color: var(--color-text-muted);
    }

    .mobile-tx-tags {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      margin-top: 4px;
    }

    .mobile-tx-right {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 6px;
      flex-shrink: 0;
    }

    .mobile-tx-amount {
      font-size: 0.96rem;
      font-weight: 700;
    }

    .sw-action {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      width: 76px;
      border: none;
      cursor: pointer;
      color: #fff;
      font-size: 0.72rem;
      font-weight: 600;
      -webkit-tap-highlight-color: transparent;
      transition: filter 150ms var(--ease-ios);
    }

    .sw-action:active { filter: brightness(1.15); }

    .sw-edit { background: #34d399; border-radius: 14px 0 0 0; }
    .sw-delete { background: #f87171; border-radius: 0 14px 0 0; }
  }

  .pagination-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding: 16px 20px;
    border-top: 1px solid var(--color-border);
  }

  .pagination-info {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .pagination-per-page {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .pagination-size {
    width: auto;
    min-width: 72px;
    padding: 4px 8px;
  }

  .pagination-nav {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .pagination-ellipsis {
    padding: 0 4px;
    color: var(--color-text-muted);
  }

  @media (max-width: 640px) {
    .pagination-bar {
      justify-content: center;
    }
  }
</style>
