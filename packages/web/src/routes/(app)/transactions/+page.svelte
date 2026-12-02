<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { page } from '$app/stores';
  import { api } from '$lib/api/client';
  import type { Transaction, Category, PaginatedResponse, PaymentMethod } from '$lib/api/client';
  import { toasts, formatCurrency, formatDate, formatAmountWithConversion, settings as settingsStore } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import TransactionModal from '$lib/components/ui/TransactionModal.svelte';
  import TransactionDetailSheet from '$lib/components/ui/TransactionDetailSheet.svelte';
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
  // Filters can arrive in the URL, e.g. from the assistant's "View all in Transactions" link
  const initialParams = $page.url.searchParams;
  const param = (k: string) => initialParams.get(k) ?? '';
  let search = $state(param('search'));
  let filterType = $state(['income', 'expense'].includes(param('type')) ? param('type') : '');
  let filterCategory = $state('');
  let filterPaymentMethod = $state('');
  let filterFrom = $state(param('from'));
  let filterTo = $state(param('to'));
  let minAmount = $state(param('minAmount'));
  let maxAmount = $state(param('maxAmount'));
  let filterTags = $state<string[]>(param('tag') ? [param('tag')] : []);
  let sortBy = $state<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  let datePreset = $state(param('from') || param('to') ? 'custom' : 'all');
  let showAdvancedFilters = $state(!!(param('from') || param('to') || param('minAmount') || param('maxAmount') || param('category') || param('paymentMethod')));
  let currentPage = $state(1);

  // Modal state
  let showModal = $state(false);
  let editingTx = $state<Transaction | null>(null);
  let showDeleteModal = $state(false);
  let detailTx = $state<Transaction | null>(null);
  let showDetail = $state(false);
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
    // Category / payment method come in the URL by name
    const catName = param('category').toLowerCase();
    if (catName) filterCategory = cats.find((c) => c.name.toLowerCase() === catName)?.id ?? cats.find((c) => c.name.toLowerCase().includes(catName))?.id ?? '';
    const pmName = param('paymentMethod').toLowerCase();
    if (pmName) filterPaymentMethod = pms.find((m) => m.name.toLowerCase() === pmName)?.id ?? pms.find((m) => m.name.toLowerCase().includes(pmName))?.id ?? '';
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

  function openDetail(tx: Transaction) {
    detailTx = tx;
    showDetail = true;
  }

  // Clicking a row opens its details — unless the click was on a control inside it
  function onRowClick(e: MouseEvent, tx: Transaction) {
    if ((e.target as HTMLElement).closest('button, a, input, select, label')) return;
    openDetail(tx);
  }

  // Mobile cards sit inside a SwipeRow: ignore the tap that ends a swipe or closes an open row
  let tapStart = { x: 0, y: 0 };
  function onCardPointerDown(e: PointerEvent) {
    tapStart = { x: e.clientX, y: e.clientY };
  }
  function onCardClick(e: MouseEvent, tx: Transaction) {
    if (Math.abs(e.clientX - tapStart.x) > 8 || Math.abs(e.clientY - tapStart.y) > 8) return;
    if ((e.currentTarget as HTMLElement).closest('.sw-content')?.classList.contains('sw-open')) return;
    openDetail(tx);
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

  // Group rows by day for the ledger view (date sorts only)
  let grouped = $derived.by(() => {
    if (!sortBy.startsWith('date')) return [{ key: '', label: '', rows: transactions }];
    const out: { key: string; label: string; rows: typeof transactions }[] = [];
    for (const tx of transactions) {
      let g = out[out.length - 1];
      if (!g || g.key !== tx.date) {
        const d = new Date(tx.date + 'T00:00:00');
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
        const label = diff === 0 ? 'Today' : diff === 1 ? 'Yesterday'
          : d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
        out.push((g = { key: tx.date, label, rows: [] }));
      }
      g.rows.push(tx);
    }
    return out;
  });
</script>



<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Transactions</h1>
      <p>{pagination.total.toLocaleString()} {pagination.total === 1 ? 'entry' : 'entries'}{hasActiveFilters ? ' matching your filters' : ' in your ledger'}</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        New transaction
      </button>
    </div>
  </div>

  <!-- Primary Filters Bar -->
  <div class="tx-toolbar filters-bar">
    <div class="input-wrapper filter-search">
      <svg class="input-icon-left" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
      <input class="form-input has-icon-left" placeholder="Search description, location..." bind:value={search} oninput={onSearchInput} />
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
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="4" y1="6" x2="20" y2="6"/><line x1="7" y1="12" x2="17" y2="12"/><line x1="10" y1="18" x2="14" y2="18"/></svg>
      More filters
    </button>
  </div>

  <!-- Advanced Filters Drawer -->
  {#if showAdvancedFilters}
    <div class="well adv-filters">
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
      <span class="af-label">Filtered by</span>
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
        Clear all
      </button>
    </div>
  {/if}

  <!-- Transactions Table -->
  <div class="tx-sheet">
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
      <div class="table-wrapper desktop-table-wrapper">
        <table class="ledger-table">
          <thead>
            <tr>
              <th style="width:42%">Description</th>
              <th>Category</th>
              <th>Account</th>
              <th style="text-align:right;">Amount</th>
              <th style="width:76px;"><span class="sr-only">Actions</span></th>
            </tr>
          </thead>
          {#each grouped as group (group.key)}
            <tbody class="tx-group">
              {#if group.label}
                <tr class="day-row">
                  <th colspan="5" scope="rowgroup">
                    <span class="day-label">{group.label}</span>
                    <span class="day-date">{group.key}</span>
                  </th>
                </tr>
              {/if}
              {#each group.rows as tx (tx.id)}
                {@const convertedInfo = formatAmountWithConversion(tx.amount, tx.currency)}
                {@const catObj = categories.find(c => c.id === tx.categoryId)}
                <tr class="tx-row" onclick={(e) => onRowClick(e, tx)} onkeydown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) openDetail(tx); }} tabindex="0" aria-label="View {tx.description}">
                  <td>
                    <div class="tx-desc-cell">
                      <span class="tx-avatar" style="--c:{tx.categoryColor ?? 'var(--color-text-muted)'}">
                        {#if catObj && categoryIconEmoji(catObj.icon)}{categoryIconEmoji(catObj.icon)}{:else}{(tx.description || '?').trim()[0]?.toUpperCase()}{/if}
                      </span>
                      <div class="min-w-0">
                        <div class="tx-desc truncate">{tx.description}</div>
                        {#if tx.notes || tx.tags.length > 0 || tx.locationName || tx.locationAddress}
                          <div class="tx-meta">
                            {#if tx.locationName || tx.locationAddress}
                              {@const placeLabel = tx.locationName || tx.locationAddress}
                              {#if tx.latitude != null && tx.longitude != null}
                                <a class="truncate tx-place" href={`https://maps.apple.com/?ll=${tx.latitude},${tx.longitude}&q=${encodeURIComponent(placeLabel ?? '')}`} target="_blank" rel="noopener noreferrer" title={tx.locationAddress ?? ''}>📍 {placeLabel}</a>
                              {:else}
                                <span class="truncate tx-place" title={tx.locationAddress ?? ''}>📍 {placeLabel}</span>
                              {/if}
                            {/if}
                            {#if tx.notes}<span class="truncate tx-notes">{tx.notes}</span>{/if}
                            {#each tx.tags as tag}
                              <button type="button" class="tag-chip" class:on={filterTags.includes(tag)} onclick={() => { filterTags = filterTags.includes(tag) ? filterTags.filter(t => t !== tag) : [...filterTags, tag]; }}>#{tag}</button>
                            {/each}
                          </div>
                        {/if}
                      </div>
                    </div>
                  </td>
                  <td>
                    {#if tx.categoryName}
                      <span class="cat-cell"><span class="cat-swatch" style="background:{tx.categoryColor ?? 'var(--color-text-muted)'}"></span>{tx.categoryName}</span>
                    {:else}
                      <span class="text-muted">Uncategorized</span>
                    {/if}
                  </td>
                  <td>
                    {#if tx.paymentMethodName}
                      <span class="acct-cell">
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" /></svg>
                        {tx.paymentMethodName}
                      </span>
                    {:else}
                      <span class="text-muted">—</span>
                    {/if}
                  </td>
                  <td class="amt-cell" class:in={tx.type === 'income'}>
                    <div>{tx.type === 'income' ? '+' : '−'}{convertedInfo.formatted}</div>
                    {#if convertedInfo.isConverted}
                      <div class="amt-native" title="Native logged amount">{tx.type === 'income' ? '+' : '−'}{convertedInfo.nativeFormatted}</div>
                    {/if}
                  </td>
                  <td>
                    <div class="row-actions">
                      <button class="icon-act" onclick={() => openEdit(tx)} title="Edit" aria-label="Edit transaction">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                      </button>
                      <button class="icon-act danger" onclick={() => { deletingId = tx.id; showDeleteModal = true; }} title="Delete" aria-label="Delete transaction">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                      </button>
                    </div>
                  </td>
                </tr>
              {/each}
            </tbody>
          {/each}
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
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- svelte-ignore a11y_no_static_element_interactions -->
            <div class="mobile-tx-card" onpointerdown={onCardPointerDown} onclick={(e) => onCardClick(e, tx)}>
              <div class="mobile-tx-main">
                <div class="mobile-cat-pill" style="background:color-mix(in srgb, {tx.categoryColor ?? 'var(--color-accent)'} 9%, transparent);">
                  <span class="color-dot" style="background:{tx.categoryColor ?? 'var(--color-accent)'};"></span>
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
                  {#if tx.locationName || tx.locationAddress}
                    <div class="mobile-tx-place truncate">📍 {tx.locationName || tx.locationAddress}</div>
                  {/if}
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
                <div class="mobile-tx-amount {tx.type === 'income' ? 'text-income' : ''}">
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
<TransactionDetailSheet
  open={showDetail}
  transaction={detailTx}
  onclose={() => (showDetail = false)}
  onedit={(tx) => { showDetail = false; openEdit(tx); }}
  ondelete={(tx) => { showDetail = false; deletingId = tx.id; showDeleteModal = true; }}
/>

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
      <button type="button" class="btn btn-danger-solid" onclick={handleDelete}>Delete</button>
    </div>
  </div>
</Modal>

<style>
  /* Toolbar — a single quiet line of controls, no container */
  .tx-toolbar { gap: 8px; }
  .tx-toolbar :global(.filter-search) { flex: 1 1 280px; }
  .tx-toolbar :global(.filter-search .form-input) { background: var(--color-bg-card); border-color: transparent; box-shadow: var(--shadow-xs); border-radius: 999px; height: 40px; }
  .tx-toolbar :global(.filter-search .form-input:focus) { background: var(--color-bg-card); border-color: var(--color-accent); box-shadow: var(--ring); }
  .tx-toolbar :global(.filter-select) {
    width: auto;
    max-width: 190px;
    height: 40px;
    font-size: 0.893rem;
    font-weight: 700;
    border-radius: 999px;
    padding-left: 16px;
    box-shadow: var(--shadow-xs);
    border-color: transparent;
    color: var(--color-text-secondary);
  }
  .tx-toolbar :global(.filter-select:hover) { color: var(--color-text-primary); border-color: var(--color-border-strong); }
  .tx-toolbar :global(.filter-btn) { height: 40px; border-radius: 999px; font-size: 0.893rem; border-color: transparent; }
  .tx-toolbar :global(.filter-btn.active) { background: var(--color-primary); color: var(--color-on-primary); border-color: var(--color-primary); }

  .adv-filters { margin-top: -24px; animation: dropIn 0.28s var(--ease-out) both; transform-origin: top; }
  @keyframes dropIn { from { opacity: 0; transform: translateY(-6px) scaleY(0.98); } to { opacity: 1; transform: none; } }

  :global(.active-filters-bar) {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: -24px;
  }
  .af-label { font-size: 0.786rem; color: var(--color-text-muted); margin-right: 2px; }

  .tx-sheet { background: var(--color-bg-card); border-radius: var(--radius-panel); padding: 8px 24px 20px; box-shadow: var(--shadow-xs); }

  /* Ledger table */
  .ledger-table thead th { position: sticky; top: 0; background: var(--color-bg-card); z-index: 2; }
  .day-row th {
    padding: 22px 0 8px !important;
    text-align: left;
    background: transparent !important;
    border-top: 0 !important;
    border-bottom: 0 !important;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    font-size: 0.786rem;
    font-weight: 800;
    color: var(--color-text-muted);
  }
  .tx-group:first-of-type .day-row th { padding-top: 14px !important; }
  .day-date { display: none; margin-left: 10px; font-weight: 400; font-size: 0.786rem; color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
  .day-row:hover { background: none !important; }

  .tx-row td { vertical-align: middle; }
  .tx-row { animation: fadeIn 0.3s var(--ease-out) both; }
  .tx-desc-cell { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .tx-avatar {
    width: 42px; height: 42px;
    border-radius: 50%;
    flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    font-size: 0.964rem; font-weight: 800;
    color: color-mix(in srgb, var(--c) 80%, var(--color-text-primary));
    background: color-mix(in srgb, var(--c) 16%, var(--color-bg-card));
    transition: transform 0.25s var(--ease-spring);
  }
  .tx-row:hover .tx-avatar { transform: scale(1.08) rotate(-6deg); }
  .tx-row { cursor: pointer; }
  .tx-row:focus-visible { outline: 2px solid var(--color-accent); outline-offset: -2px; }
  .tx-row td { border-bottom: 0; }
  .tx-desc { font-weight: 700; color: var(--color-text-primary); max-width: 420px; }
  .tx-meta { display: flex; align-items: center; gap: 6px; margin-top: 2px; min-width: 0; flex-wrap: wrap; }
  .tx-place { font-size: 0.786rem; color: var(--color-text-muted); max-width: 200px; text-decoration: none; }
  a.tx-place:hover { text-decoration: underline; }
  .tx-notes { font-size: 0.786rem; color: var(--color-text-muted); max-width: 260px; }
  .tag-chip {
    font-size: 0.75rem;
    color: var(--color-text-muted);
    padding: 0 2px;
    border-radius: 4px;
    transition: color var(--transition), background-color var(--transition);
  }
  .tag-chip:hover { color: var(--color-accent); background: var(--color-accent-subtle); }
  .tag-chip.on { color: var(--color-accent); font-weight: 600; }

  .cat-cell, .acct-cell { display: inline-flex; align-items: center; gap: 8px; font-size: 0.893rem; color: var(--color-text-secondary); white-space: nowrap; }
  .acct-cell svg { color: var(--color-text-muted); }
  .cat-swatch { width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; }

  .amt-cell { text-align: right; font-weight: 800; font-size: 0.964rem; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .amt-cell.in { color: var(--color-income); }
  .amt-native { font-size: 0.75rem; color: var(--color-text-muted); font-weight: 400; }

  .row-actions { display: flex; justify-content: flex-end; gap: 2px; opacity: 0; transform: translateX(4px); transition: opacity 0.15s ease, transform 0.2s var(--ease-out); }
  .tx-row:hover .row-actions, .tx-row:focus-within .row-actions { opacity: 1; transform: none; }
  .icon-act {
    width: 28px; height: 28px;
    display: inline-flex; align-items: center; justify-content: center;
    border-radius: 6px;
    color: var(--color-text-muted);
    transition: background-color var(--transition-fast), color var(--transition-fast), transform 90ms ease;
  }
  .icon-act:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .icon-act.danger:hover { background: var(--color-expense-subtle); color: var(--color-expense); }
  .icon-act:active { transform: scale(0.9); }

  .desktop-table-wrapper { display: block; overflow: visible; }
  .mobile-tx-cards { display: none; }

  @media (max-width: 768px) {
    .desktop-table-wrapper { display: none; }
    .adv-filters, :global(.active-filters-bar) { margin-top: -12px; }
    .tx-toolbar :global(.filter-select) { max-width: none; }
    .tx-sheet { padding: 6px 14px 14px; }
    .mobile-tx-cards { display: flex; flex-direction: column; }

    .mobile-tx-place { font-size: 0.786rem; color: var(--color-text-muted); margin-top: 3px; }
    .mobile-tx-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 0;
      background: var(--color-bg-card);
    }
    .mobile-tx-card:active { background: var(--color-bg-hover); }
    .mobile-tx-main { display: flex; align-items: center; gap: 12px; flex: 1; min-width: 0; }
    .mobile-cat-pill { width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .mobile-tx-tags :global(.badge) { height: 18px; padding: 0 5px; font-size: 0.714rem; box-shadow: none; background: transparent; color: var(--color-text-muted); }
    .mobile-tx-tags :global(.badge)::before { content: '#'; }
    .mobile-tx-details { display: flex; flex-direction: column; gap: 2px; }
    .mobile-tx-title { font-size: 0.964rem; font-weight: 500; color: var(--color-text-primary); }
    .mobile-tx-sub { display: flex; align-items: center; gap: 6px; font-size: 0.786rem; color: var(--color-text-muted); }
    .mobile-tx-tags { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
    .mobile-tx-right { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; flex-shrink: 0; }
    .mobile-tx-amount { font-size: 0.964rem; font-weight: 500; font-variant-numeric: tabular-nums; }

    .sw-action {
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 3px; width: 76px; border: none; cursor: pointer; color: #fff;
      font-size: 0.72rem; font-weight: 600;
      -webkit-tap-highlight-color: transparent;
    }
    .sw-action:active { filter: brightness(1.1); }
    .sw-edit { background: var(--color-text-secondary); }
    .sw-delete { background: var(--color-expense); }
  }

  .pagination-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding: 16px 0 0;
    margin-top: 4px;
    border-top: 1px solid var(--color-border);
  }
  .pagination-info { display: flex; align-items: center; gap: 16px; }
  .pagination-per-page { display: inline-flex; align-items: center; gap: 8px; }
  .pagination-size { width: auto; min-width: 72px; height: 30px; padding: 0 28px 0 10px; }
  .pagination-nav { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
  .pagination-nav :global(.btn-sm) { min-width: 30px; }
  .pagination-ellipsis { padding: 0 4px; color: var(--color-text-muted); }
  @media (max-width: 640px) { .pagination-bar { justify-content: center; } }
</style>
