<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { commandPaletteOpen, autoConvert, formatCurrency, toasts, settings } from '$lib/stores';
  import { api } from '$lib/api/client';
  import type { Transaction, RecurringBill } from '$lib/api/client';
  import QuickAddModal from './QuickAddModal.svelte';

  let searchInput = $state<HTMLInputElement | null>(null);
  let query = $state('');
  let selectedIndex = $state(0);
  let showQuickAdd = $state(false);
  let quickAddTab = $state<'transaction' | 'bill'>('transaction');

  let liveTransactions = $state<Transaction[]>([]);
  let liveBills = $state<RecurringBill[]>([]);
  let searching = $state(false);

  const navItems = [
    { label: 'Dashboard', href: '/dashboard', category: 'Navigation', icon: 'layout-dashboard' },
    { label: 'Transactions', href: '/transactions', category: 'Navigation', icon: 'arrow-left-right' },
    { label: 'Calendar', href: '/calendar', category: 'Navigation', icon: 'calendar' },
    { label: 'Map', href: '/map', category: 'Navigation', icon: 'map-pin' },
    { label: 'Bills & Subscriptions', href: '/bills', category: 'Navigation', icon: 'repeat' },
    { label: 'Budgets', href: '/budgets', category: 'Navigation', icon: 'wallet' },
    { label: 'Categories', href: '/categories', category: 'Navigation', icon: 'tag' },
    { label: 'Automations', href: '/automations', category: 'Navigation', icon: 'zap' },
    { label: 'Tax Center', href: '/tax', category: 'Navigation', icon: 'receipt' },
    { label: 'AI Assistant', href: '/ai', category: 'Navigation', icon: 'sparkles' },
    { label: 'API & Integrations', href: '/settings?tab=apikeys', category: 'Navigation', icon: 'key' },
    { label: 'Export Data', href: '/settings?tab=export', category: 'Navigation', icon: 'download' },
    { label: 'Settings', href: '/settings', category: 'Navigation', icon: 'settings' },
  ];

  interface ActionItem {
    id: string;
    label: string;
    subtext?: string;
    category: string;
    icon: string;
    badge?: string;
    action: () => void;
  }

  let actionsList = $derived.by(() => {
    const list: ActionItem[] = [
      {
        id: 'action-log-tx',
        label: 'Log New Transaction',
        subtext: 'Quick add income or expense',
        category: 'Actions',
        icon: 'plus-circle',
        badge: 'Action',
        action: () => {
          quickAddTab = 'transaction';
          showQuickAdd = true;
          closePalette();
        }
      },
      {
        id: 'action-add-bill',
        label: 'Add Recurring Bill',
        subtext: 'Create a new subscription or bill',
        category: 'Actions',
        icon: 'repeat',
        badge: 'Action',
        action: () => {
          quickAddTab = 'bill';
          showQuickAdd = true;
          closePalette();
        }
      },
      {
        id: 'action-toggle-autoconvert',
        label: $autoConvert ? 'Disable Auto-Currency Conversion' : 'Enable Auto-Currency Conversion',
        subtext: 'Automatically normalize values to preferred currency',
        category: 'Actions',
        icon: 'refresh-cw',
        badge: $autoConvert ? 'ON' : 'OFF',
        action: () => {
          const next = !$autoConvert;
          autoConvert.set(next);
          toasts.info('Currency Conversion', `Auto-convert is now ${next ? 'enabled' : 'disabled'}`);
          closePalette();
        }
      },
    ];

    // Append navigation
    for (const item of navItems) {
      list.push({
        id: `nav-${item.href}`,
        label: `Go to ${item.label}`,
        category: 'Navigation',
        icon: item.icon,
        action: () => {
          goto(item.href);
          closePalette();
        }
      });
    }

    // Append live searched transactions
    for (const tx of liveTransactions) {
      list.push({
        id: `tx-${tx.id}`,
        label: tx.description,
        subtext: `${tx.date} • ${tx.categoryName || 'Uncategorized'}`,
        category: 'Transactions',
        icon: tx.type === 'income' ? 'arrow-up-right' : 'arrow-down-right',
        badge: formatCurrency(tx.amount, tx.currency),
        action: () => {
          goto(`/transactions?search=${encodeURIComponent(tx.description)}`);
          closePalette();
        }
      });
    }

    // Append live searched bills
    for (const bill of liveBills) {
      list.push({
        id: `bill-${bill.id}`,
        label: bill.name,
        subtext: `Next due: ${bill.nextDueDate} • ${bill.frequency}`,
        category: 'Bills',
        icon: 'calendar',
        badge: formatCurrency(bill.amount, bill.currency),
        action: () => {
          goto('/bills');
          closePalette();
        }
      });
    }

    return list;
  });

  let filteredItems = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actionsList;
    return actionsList.filter(item =>
      item.label.toLowerCase().includes(q) ||
      (item.subtext && item.subtext.toLowerCase().includes(q)) ||
      item.category.toLowerCase().includes(q)
    );
  });

  function closePalette() {
    commandPaletteOpen.set(false);
    query = '';
    selectedIndex = 0;
    liveTransactions = [];
    liveBills = [];
  }

  function handleKeydown(e: KeyboardEvent) {
    // Global Cmd+K or Ctrl+K trigger
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      commandPaletteOpen.update(v => !v);
      return;
    }

    if (!$commandPaletteOpen) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      closePalette();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      selectedIndex = (selectedIndex + 1) % Math.max(1, filteredItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      selectedIndex = (selectedIndex - 1 + filteredItems.length) % Math.max(1, filteredItems.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filteredItems[selectedIndex]) {
        filteredItems[selectedIndex].action();
      }
    }
  }

  // Live search debounce effect
  let searchTimeout: any;
  $effect(() => {
    const q = query.trim();
    if (searchTimeout) clearTimeout(searchTimeout);
    selectedIndex = 0;

    if (q.length >= 2) {
      searchTimeout = setTimeout(async () => {
        searching = true;
        try {
          const [txRes, billRes] = await Promise.all([
            api.transactions.list({ search: q, limit: '5' }),
            api.bills.list(),
          ]);
          liveTransactions = txRes.data;
          liveBills = billRes.filter(b => b.name.toLowerCase().includes(q.toLowerCase())).slice(0, 5);
        } catch {
          // ignore
        } finally {
          searching = false;
        }
      }, 200);
    } else {
      liveTransactions = [];
      liveBills = [];
    }
  });

  // Auto focus input when opened
  $effect(() => {
    if ($commandPaletteOpen) {
      selectedIndex = 0;
      setTimeout(() => {
        if (searchInput) searchInput.focus();
      }, 50);
    }
  });

  // Keep the highlighted item in view while navigating with the keyboard
  $effect(() => {
    if (!$commandPaletteOpen || typeof document === 'undefined') return;
    selectedIndex;
    const el = document.querySelector('.cmd-body .cmd-item.active');
    if (el) el.scrollIntoView({ block: 'nearest' });
  });

  onMount(() => {
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  });
</script>

{#if $commandPaletteOpen}
  <!-- Backdrop -->
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="cmd-backdrop" onclick={closePalette}>
    <div class="cmd-modal" onclick={e => e.stopPropagation()}>
      <div class="cmd-header">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
        </svg>
        <input
          bind:this={searchInput}
          type="text"
          class="cmd-input"
          placeholder="Type a command, page name, or search transaction..."
          bind:value={query}
        />
        {#if query}
          <button class="cmd-clear-btn" onclick={() => (query = '')}>Clear</button>
        {/if}
        <span class="cmd-kbd-badge">ESC</span>
      </div>

      <div class="cmd-body">
        {#if filteredItems.length === 0}
          <div class="cmd-empty">
            No matching actions or transactions found for "{query}"
          </div>
        {:else}
          <div class="cmd-list">
            {#each filteredItems as item, idx}
              {@const showSectionHeader = idx === 0 || filteredItems[idx - 1].category !== item.category}
              {#if showSectionHeader}
                <div class="cmd-section">{item.category}</div>
              {/if}
              <button
                class="cmd-item"
                class:active={idx === selectedIndex}
                onclick={item.action}
                onmouseenter={() => (selectedIndex = idx)}
              >
                <div class="cmd-item-left">
                  <span class="cmd-item-icon">
                    {#if item.icon === 'layout-dashboard'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>
                    {:else if item.icon === 'arrow-left-right'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>
                    {:else if item.icon === 'calendar'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                    {:else if item.icon === 'map-pin'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>
                    {:else if item.icon === 'repeat'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
                    {:else if item.icon === 'wallet'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3v4a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V7"/></svg>
                    {:else if item.icon === 'tag'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2H2v10l11.29 11.29a1 1 0 0 0 1.41 0l7.3-7.3a1 1 0 0 0 0-1.41L12 2z"/><circle cx="7" cy="7" r="1.5" fill="currentColor"/></svg>
                    {:else if item.icon === 'sparkles'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>
                    {:else if item.icon === 'key'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>
                    {:else if item.icon === 'download'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    {:else if item.icon === 'plus-circle'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
                    {:else if item.icon === 'arrow-up-right'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-income)" stroke-width="2"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>
                    {:else if item.icon === 'arrow-down-right'}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-expense)" stroke-width="2"><line x1="7" y1="7" x2="17" y2="17"/><polyline points="17 7 17 17 7 17"/></svg>
                    {:else}
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/></svg>
                    {/if}
                  </span>
                  <div class="cmd-item-text">
                    <span class="cmd-item-title">{item.label}</span>
                    {#if item.subtext}
                      <span class="cmd-item-subtext">{item.subtext}</span>
                    {/if}
                  </div>
                </div>
                <div class="cmd-item-right">
                  {#if item.badge}
                    <span class="cmd-item-badge">{item.badge}</span>
                  {/if}
                </div>
              </button>
            {/each}
          </div>
        {/if}
      </div>

      <div class="cmd-footer">
        <div class="cmd-hints">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> select</span>
          <span><kbd>ESC</kbd> close</span>
        </div>
        <div class="cmd-brand">Finance Tracker</div>
      </div>
    </div>
  </div>
{/if}

<QuickAddModal open={showQuickAdd} initialTab={quickAddTab} onclose={() => (showQuickAdd = false)} />

<style>
  .cmd-backdrop {
    position: fixed;
    inset: 0;
    z-index: 9999;
    background: var(--color-bg-overlay);
    backdrop-filter: blur(8px);
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 12vh 16px 16px;
    animation: overlayIn 0.18s ease both;
  }
  .cmd-modal {
    width: 100%;
    max-width: 620px;
    background: var(--color-bg-card);
    border: 0;
    border-radius: 28px;
    box-shadow: var(--shadow-lg);
    overflow: hidden;
    display: flex;
    flex-direction: column;
    max-height: 70vh;
    animation: cmdPop 0.28s var(--ease-spring) both;
  }
  @keyframes cmdPop {
    from { opacity: 0; transform: scale(0.95) translateY(-10px); }
    to { opacity: 1; transform: none; }
  }
  .cmd-header {
    display: flex;
    align-items: center;
    gap: 12px;
    margin: 10px 10px 0;
    padding: 0 10px 0 16px;
    height: 56px;
    border-radius: 999px;
    background: var(--color-bg-elevated);
    color: var(--color-text-muted);
    transition: box-shadow 0.2s ease, background-color 0.2s ease;
  }
  .cmd-header:focus-within { background: var(--color-bg-card); box-shadow: var(--ring), inset 0 0 0 1px var(--color-accent-muted); color: var(--color-accent); }
  .cmd-input {
    flex: 1;
    background: transparent;
    border: none;
    outline: none;
    color: var(--color-text-primary);
    font-size: 1.071rem;
    font-weight: 600;
  }
  .cmd-input::placeholder { color: var(--color-text-muted); font-weight: 500; }
  .cmd-clear-btn {
    background: var(--color-bg-active);
    border: none;
    color: var(--color-text-secondary);
    font-size: 0.786rem;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 999px;
    cursor: pointer;
  }
  .cmd-kbd-badge {
    font-size: 0.714rem;
    font-weight: 800;
    background: var(--color-bg-card);
    color: var(--color-text-muted);
    padding: 4px 9px;
    border-radius: 999px;
    border: 0;
    box-shadow: var(--shadow-xs);
  }
  .cmd-body {
    flex: 1;
    overflow-y: auto;
    padding: 6px 10px 10px;
    max-height: 440px;
  }
  .cmd-empty {
    padding: 40px 20px;
    text-align: center;
    color: var(--color-text-muted);
    font-weight: 600;
  }
  .cmd-list { display: flex; flex-direction: column; gap: 2px; }
  .cmd-section {
    padding: 14px 12px 6px;
    font-size: 0.75rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--color-text-muted);
    position: sticky;
    top: -6px;
    background: var(--color-bg-card);
    z-index: 1;
  }
  .cmd-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px;
    border-radius: 18px;
    background: transparent;
    border: none;
    width: 100%;
    text-align: left;
    cursor: pointer;
    transition: background-color 0.12s ease;
  }
  .cmd-item.active { background: var(--color-bg-elevated); }
  .cmd-item-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
  .cmd-item-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: var(--color-bg-elevated);
    color: var(--color-text-secondary);
    flex-shrink: 0;
    transition: background-color 0.15s ease, color 0.15s ease, transform 0.25s var(--ease-spring);
  }
  .cmd-item.active .cmd-item-icon { background: var(--color-primary); color: var(--color-on-primary); transform: scale(1.06); }
  .cmd-item-text { display: flex; flex-direction: column; min-width: 0; }
  .cmd-item-title { color: var(--color-text-primary); font-size: 0.964rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cmd-item-subtext { color: var(--color-text-muted); font-size: 0.821rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cmd-item-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; margin-left: 12px; }
  .cmd-item-badge {
    font-size: 0.75rem;
    font-weight: 800;
    background: var(--color-accent-subtle);
    color: var(--color-accent);
    padding: 3px 10px;
    border-radius: 999px;
  }
  .cmd-item:not(.active) .cmd-item-badge { opacity: 0.7; }
  .cmd-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 22px;
    border-top: 1px solid var(--color-border-subtle);
    background: var(--color-bg-card);
    font-size: 0.786rem;
    font-weight: 600;
    color: var(--color-text-muted);
  }
  .cmd-hints { display: flex; gap: 14px; }
  .cmd-hints kbd {
    background: var(--color-bg-elevated);
    padding: 2px 7px;
    border-radius: 999px;
    border: 0;
    font-family: var(--font);
    font-weight: 800;
    font-size: 0.714rem;
    color: var(--color-text-secondary);
    margin-right: 4px;
  }
  .cmd-brand { font-size: 0.75rem; color: var(--color-text-muted); font-weight: 700; }
  @media (max-width: 600px) {
    .cmd-backdrop { padding: 12px; align-items: flex-start; padding-top: calc(env(safe-area-inset-top, 0px) + 12px); }
    .cmd-modal { max-height: 85vh; border-radius: 24px; }
    .cmd-input { font-size: 16px; }
    .cmd-hints { display: none; }
  }
</style>
