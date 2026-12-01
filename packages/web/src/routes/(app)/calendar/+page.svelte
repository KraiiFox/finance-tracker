<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { Transaction, RecurringBill, Category } from '$lib/api/client';
  import { toasts, formatCurrency, convertCurrency, autoConvert, activeTargetCurrency, settings as settingsStore } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import Modal from '$lib/components/ui/Modal.svelte';
  import TransactionModal from '$lib/components/ui/TransactionModal.svelte';
  import TransactionDetailSheet from '$lib/components/ui/TransactionDetailSheet.svelte';
  import { vibrate } from '$lib/components/ui/nativeFx';

  let loading = $state(true);
  let transactions = $state<Transaction[]>([]);
  let bills = $state<RecurringBill[]>([]);
  let categories = $state<Category[]>([]);

  // Current calendar month & year
  let currentDate = $state(new Date());
  let currentYear = $derived(currentDate.getFullYear());
  let currentMonth = $derived(currentDate.getMonth()); // 0 - 11

  // Selected day detail view state
  let selectedDateStr = $state<string | null>(null);
  let showDayModal = $state(false);
  let showQuickAdd = $state(false);
  let quickAddDate = $state<string | undefined>(undefined);
  let editingTx = $state<Transaction | null>(null);
  let editingBill = $state<RecurringBill | null>(null);
  let markingPaidId = $state<string | null>(null);

  // Filters
  let activeFilter = $state<'all' | 'bills' | 'income' | 'expenses'>('all');

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function toLocalYYYYMMDD(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseYearMonth(dateStr: string) {
    if (!dateStr) return { year: -1, month: -1 };
    const parts = dateStr.split('-');
    if (parts.length < 2) return { year: -1, month: -1 };
    return {
      year: parseInt(parts[0], 10),
      month: parseInt(parts[1], 10) - 1,
    };
  }

  async function loadData() {
    loading = true;
    try {
      const year = currentDate.getFullYear();
      const month = currentDate.getMonth();

      // Expand range slightly to capture surrounding days shown on calendar grid
      const fromDate = new Date(year, month, -6);
      const toDate = new Date(year, month + 1, 7);

      const fromStr = toLocalYYYYMMDD(fromDate);
      const toStr = toLocalYYYYMMDD(toDate);

      const [txRes, billRes, catRes] = await Promise.all([
        api.transactions.list({ from: fromStr, to: toStr, limit: '200' }),
        api.bills.list(),
        api.categories.list(),
      ]);

      transactions = txRes.data;
      bills = billRes;
      categories = catRes;
    } catch (err: unknown) {
      toasts.error('Failed to load calendar data', err instanceof Error ? err.message : '');
    } finally {
      loading = false;
    }
  }

  onMount(loadData);

  function prevMonth() {
    currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1);
    loadData();
  }

  function nextMonth() {
    currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
    loadData();
  }

  function goToday() {
    currentDate = new Date();
    loadData();
  }

  // ── Slide-between-months gesture (touch only) ──
  let slideDir = $state<'none' | 'left' | 'right'>('none');
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeArmed = false;

  function onCalPointerDown(e: PointerEvent) {
    if (window.innerWidth > 768) return;
    if ((e.target as HTMLElement).closest('button, .cal-day-cell, a')) return;
    swipeArmed = true;
    swipeStartX = e.clientX;
    swipeStartY = e.clientY;
  }

  function onCalPointerMove(e: PointerEvent) {
    if (!swipeArmed) return;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    if (Math.abs(dx) < 46 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
    const dir = dx < 0 ? 'left' : 'right';
    swipeArmed = false;
    slideDir = dir;
    vibrate(14);
    if (dir === 'left') nextMonth();
    else prevMonth();
  }

  function onCalPointerEnd() {
    swipeArmed = false;
  }

  $effect(() => {
    if (slideDir === 'none') return;
    const t = setTimeout(() => (slideDir = 'none'), 320);
    return () => clearTimeout(t);
  });

  // Generate calendar grid days
  let calendarDays = $derived.by(() => {
    const firstDay = new Date(currentYear, currentMonth, 1);
    const lastDay = new Date(currentYear, currentMonth + 1, 0);

    const startDayOfWeek = firstDay.getDay(); // 0 (Sun) - 6 (Sat)
    const daysInMonth = lastDay.getDate();

    const days = [];

    // Days from previous month
    const prevMonthLastDay = new Date(currentYear, currentMonth, 0).getDate();
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(currentYear, currentMonth - 1, prevMonthLastDay - i);
      days.push({
        date: d,
        dateStr: toLocalYYYYMMDD(d),
        isCurrentMonth: false,
        isToday: isSameDay(d, new Date()),
      });
    }

    // Days of current month
    for (let i = 1; i <= daysInMonth; i++) {
      const d = new Date(currentYear, currentMonth, i);
      days.push({
        date: d,
        dateStr: toLocalYYYYMMDD(d),
        isCurrentMonth: true,
        isToday: isSameDay(d, new Date()),
      });
    }

    // Trailing days for next month to complete grid (multiples of 7)
    const totalCells = Math.ceil(days.length / 7) * 7;
    const remainingCells = totalCells - days.length;
    for (let i = 1; i <= remainingCells; i++) {
      const d = new Date(currentYear, currentMonth + 1, i);
      days.push({
        date: d,
        dateStr: toLocalYYYYMMDD(d),
        isCurrentMonth: false,
        isToday: isSameDay(d, new Date()),
      });
    }

    return days;
  });

  function isSameDay(d1: Date, d2: Date) {
    return (
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate()
    );
  }

  let targetCurrency = $derived($activeTargetCurrency);

  // Convert an amount from its stored currency into the user's display currency.
  function toTarget(amount: number, currency?: string | null): number {
    return convertCurrency(amount, currency || 'USD', targetCurrency) ?? amount;
  }

  // Get data for a specific date string (YYYY-MM-DD)
  function getDayData(dateStr: string) {
    const dayTx = transactions.filter(t => t.date === dateStr);
    const dayBills = bills.filter(b => b.nextDueDate === dateStr && b.isActive);

    const incomeTx = dayTx.filter(t => t.type === 'income');
    const expenseTx = dayTx.filter(t => t.type === 'expense');

    const totalIncome = incomeTx.reduce((sum, t) => sum + toTarget(t.amount, t.currency), 0);
    const totalExpense = expenseTx.reduce((sum, t) => sum + toTarget(t.amount, t.currency), 0);

    return {
      transactions: dayTx,
      incomeTx,
      expenseTx,
      bills: dayBills,
      totalIncome,
      totalExpense,
      net: totalIncome - totalExpense,
    };
  }

  // Month stats summaries
  let monthStats = $derived.by(() => {
    const monthTx = transactions.filter(t => {
      const { year, month } = parseYearMonth(t.date);
      return year === currentYear && month === currentMonth;
    });

    const income = monthTx.filter(t => t.type === 'income').reduce((s, t) => s + toTarget(t.amount, t.currency), 0);
    const expense = monthTx.filter(t => t.type === 'expense').reduce((s, t) => s + toTarget(t.amount, t.currency), 0);
    const monthBills = bills.filter(b => {
      if (!b.isActive || !b.nextDueDate) return false;
      const { year, month } = parseYearMonth(b.nextDueDate);
      return year === currentYear && month === currentMonth;
    });

    return {
      income,
      expense,
      net: income - expense,
      billsCount: monthBills.length,
      billsTotal: monthBills.reduce((s, b) => s + toTarget(b.amount, b.currency), 0),
    };
  });

  function openDayDetail(dateStr: string) {
    selectedDateStr = dateStr;
    showDayModal = true;
  }

  function openQuickAddForDate(dateStr: string) {
    showDayModal = false;
    editingTx = null;
    editingBill = null;
    quickAddDate = dateStr;
    showQuickAdd = true;
  }

  let detailTx = $state<Transaction | null>(null);
  let showDetail = $state(false);

  function openDetailTx(tx: Transaction) {
    showDayModal = false;
    detailTx = tx;
    showDetail = true;
  }

  function openEditTx(tx: Transaction) {
    showDayModal = false;
    editingTx = tx;
    editingBill = null;
    showQuickAdd = true;
  }

  function openEditBill(bill: RecurringBill) {
    showDayModal = false;
    editingTx = null;
    editingBill = bill;
    showQuickAdd = true;
  }

  async function handleMarkPaid(billId: string) {
    markingPaidId = billId;
    try {
      await api.bills.markPaid(billId, selectedDateStr || undefined);
      toasts.success('Bill marked as paid', 'Expense transaction auto-generated');
      await loadData();
    } catch (err: unknown) {
      toasts.error('Failed to mark paid', err instanceof Error ? err.message : '');
    } finally {
      markingPaidId = null;
    }
  }

  let selectedDayData = $derived(selectedDateStr ? getDayData(selectedDateStr) : null);
</script>



<div class="page calendar-page">
  <!-- Header -->
  <div class="page-header cal-header">
    <div class="page-title">
      <span class="eyebrow">Calendar</span>
      <h1>{monthNames[currentMonth]} <span class="yr">{currentYear}</span></h1>
    </div>

    <!-- Month Navigation Controls -->
    <div class="cal-nav-controls">
      <button class="btn btn-secondary btn-sm" onclick={goToday}>Today</button>
      <div class="cal-month-switcher">
        <button class="btn btn-ghost btn-icon-sm" onclick={prevMonth} aria-label="Previous Month">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg>
        </button>
        {#key `${currentMonth}-${currentYear}`}
          <div class="cal-month-label">{monthNames[currentMonth].slice(0, 3)} {currentYear}</div>
        {/key}
        <button class="btn btn-ghost btn-icon-sm" onclick={nextMonth} aria-label="Next Month">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
    </div>
  </div>

  <!-- Month Overview Stats Bar -->
  <div class="kpi-strip cal-stats-grid">
    <div class="stat-card">
      <div class="stat-label">Income logged</div>
      <div class="stat-value text-success">{formatCurrency(monthStats.income)}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Expenses logged</div>
      <div class="stat-value text-danger">{formatCurrency(monthStats.expense)}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Net cash flow</div>
      <div class="stat-value" class:text-success={monthStats.net >= 0} class:text-danger={monthStats.net < 0}>
        {formatCurrency(monthStats.net)}
      </div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Bills due this month</div>
      <div class="stat-value">{formatCurrency(monthStats.billsTotal)} <small class="bills-n">· {monthStats.billsCount} bills</small></div>
    </div>
  </div>

  <!-- Filter Pills -->
  <div class="cal-filter-bar">
    <span class="filter-label">Show</span>
    <button class="pill-btn" class:active={activeFilter === 'all'} onclick={() => activeFilter = 'all'}>All Items</button>
    <button class="pill-btn" class:active={activeFilter === 'bills'} onclick={() => activeFilter = 'bills'}>
      <span class="dot dot-bill"></span> Bills Only
    </button>
    <button class="pill-btn" class:active={activeFilter === 'income'} onclick={() => activeFilter = 'income'}>
      <span class="dot dot-income"></span> Income
    </button>
    <button class="pill-btn" class:active={activeFilter === 'expenses'} onclick={() => activeFilter = 'expenses'}>
      <span class="dot dot-expense"></span> Expenses
    </button>
  </div>

  {#if loading}
    <div class="loading-container">
      <LoadingSpinner size={36} />
    </div>
  {:else}
    <!-- Calendar Grid -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="cal-grid-container"
      class:slide-left={slideDir === 'left'}
      class:slide-right={slideDir === 'right'}
      onpointerdown={onCalPointerDown}
      onpointermove={onCalPointerMove}
      onpointerup={onCalPointerEnd}
      onpointercancel={onCalPointerEnd}
    >
      <!-- Weekday headers -->
      <div class="cal-weekdays">
        {#each weekDays as day}
          <div class="cal-weekday"><span class="wd-full">{day}</span><span class="wd-short">{day[0]}</span></div>
        {/each}
      </div>

      <!-- Days Grid -->
      <div class="cal-days-grid">
        {#each calendarDays as dayCell}
          {@const dayData = getDayData(dayCell.dateStr)}
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <!-- svelte-ignore a11y_no_static_element_interactions -->
          <div
            class="cal-day-cell"
            class:other-month={!dayCell.isCurrentMonth}
            class:is-today={dayCell.isToday}
            onclick={() => openDayDetail(dayCell.dateStr)}
          >
            <div class="cal-day-header">
              <span class="cal-day-number" class:today-num={dayCell.isToday}>{dayCell.date.getDate()}</span>
              {#if dayData.transactions.length > 0 || dayData.bills.length > 0}
                <button
                  class="cal-quick-add-btn"
                  onclick={(e) => { e.stopPropagation(); openQuickAddForDate(dayCell.dateStr); }}
                  title="Add transaction on this date"
                >+</button>
              {/if}
            </div>

            <div class="cal-day-content">
              <!-- Recurring Bills -->
              {#if (activeFilter === 'all' || activeFilter === 'bills') && dayData.bills.length > 0}
                {#each dayData.bills as bill}
                  <div class="cal-event-chip bill-chip" title="Bill Due: {bill.name}">
                    <span class="chip-icon">🗓️</span>
                    <span class="chip-name truncate">{bill.name}</span>
                    <span class="chip-amount">{formatCurrency(bill.amount, bill.currency)}</span>
                  </div>
                {/each}
              {/if}

              <!-- Income Summary Chip -->
              {#if (activeFilter === 'all' || activeFilter === 'income') && dayData.totalIncome > 0}
                <div class="cal-event-chip income-chip">
                  <span class="chip-icon">↑</span>
                  <span class="chip-name">+{formatCurrency(dayData.totalIncome)}</span>
                </div>
              {/if}

              <!-- Expense Summary Chip -->
              {#if (activeFilter === 'all' || activeFilter === 'expenses') && dayData.totalExpense > 0}
                <div class="cal-event-chip expense-chip">
                  <span class="chip-icon">↓</span>
                  <span class="chip-name">-{formatCurrency(dayData.totalExpense)}</span>
                </div>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </div>
  {/if}
</div>

<!-- Day Details Modal -->
{#if showDayModal && selectedDateStr}
  <Modal open={showDayModal} title="Activity for {selectedDateStr}" onclose={() => showDayModal = false} size="md">
    {#if selectedDayData}
      <div class="day-modal-body">
        <!-- Summary Cards for Date -->
        <div class="day-modal-summary">
          <div class="summary-mini">
            <span>Total Income</span>
            <strong class="text-success">+{formatCurrency(selectedDayData.totalIncome)}</strong>
          </div>
          <div class="summary-mini">
            <span>Total Expenses</span>
            <strong class="text-danger">-{formatCurrency(selectedDayData.totalExpense)}</strong>
          </div>
        </div>

        <!-- Section: Recurring Bills Due -->
        {#if selectedDayData.bills.length > 0}
          <div class="day-section">
            <h3>Recurring Bills Due ({selectedDayData.bills.length})</h3>
            <div class="day-items-list">
              {#each selectedDayData.bills as bill}
                <div
                  class="day-item-card bill-item clickable-item"
                  role="button"
                  tabindex="0"
                  onclick={() => openEditBill(bill)}
                  onkeydown={(e) => e.key === 'Enter' && openEditBill(bill)}
                >
                  <div class="item-left">
                    <div class="item-icon-box bill-icon">🗓️</div>
                    <div>
                      <div class="item-title">{bill.name}</div>
                      <div class="item-subtext">Frequency: {bill.frequency}</div>
                    </div>
                  </div>
                  <div class="item-right">
                    <div class="item-amount">{formatCurrency(bill.amount, bill.currency)}</div>
                    <button
                      class="btn btn-sm btn-primary"
                      disabled={markingPaidId === bill.id}
                      onclick={(e) => { e.stopPropagation(); handleMarkPaid(bill.id); }}
                    >
                      {markingPaidId === bill.id ? 'Marking...' : 'Mark Paid'}
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Section: Transactions -->
        <div class="day-section">
          <div class="section-header-row">
            <h3>Logged Transactions ({selectedDayData.transactions.length})</h3>
            <button class="btn btn-secondary btn-sm" onclick={() => openQuickAddForDate(selectedDateStr!)}>
              + Add Transaction
            </button>
          </div>

          {#if selectedDayData.transactions.length === 0}
            <div class="empty-day-state">No transactions logged on this date.</div>
          {:else}
            <div class="day-items-list">
              {#each selectedDayData.transactions as tx}
                <div
                  class="day-item-card clickable-item"
                  role="button"
                  tabindex="0"
                  onclick={() => openDetailTx(tx)}
                  onkeydown={(e) => e.key === 'Enter' && openDetailTx(tx)}
                >
                  <div class="item-left">
                    <div class="item-icon-box" class:income-icon={tx.type === 'income'} class:expense-icon={tx.type === 'expense'}>
                      {tx.type === 'income' ? '↑' : '↓'}
                    </div>
                    <div>
                      <div class="item-title">{tx.description}</div>
                      <div class="item-subtext">{tx.categoryName || 'Uncategorized'}{tx.locationName ? ` · 📍 ${tx.locationName}` : ''}</div>
                    </div>
                  </div>
                  <div class="item-right">
                    <div class="item-amount" class:text-success={tx.type === 'income'} class:text-danger={tx.type === 'expense'}>
                      {tx.type === 'income' ? '+' : '-'}{formatCurrency(tx.amount, tx.currency)}
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    {/if}
  </Modal>
{/if}

<TransactionDetailSheet
  open={showDetail}
  transaction={detailTx}
  onclose={() => (showDetail = false)}
  onedit={(tx) => { showDetail = false; openEditTx(tx); }}
/>

<TransactionModal
  open={showQuickAdd}
  transactionToEdit={editingTx}
  billToEdit={editingBill}
  initialDate={quickAddDate}
  onclose={() => { showQuickAdd = false; editingTx = null; editingBill = null; }}
  onSuccess={loadData}
/>

<style>
  .calendar-page { gap: 32px; }
  .cal-header { align-items: flex-end; }
  .yr { color: var(--color-text-muted); font-weight: 700; }
  .cal-nav-controls { display: flex; align-items: center; gap: 10px; }
  .cal-month-switcher {
    display: flex;
    align-items: center;
    background: var(--color-bg-card);
    border-radius: 999px;
    padding: 4px;
    box-shadow: var(--shadow-xs);
  }
  .cal-month-label {
    font-size: 0.893rem;
    font-weight: 500;
    padding: 0 10px;
    min-width: 92px;
    text-align: center;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    animation: fadeIn 0.25s var(--ease-out) both;
  }
  
  .stat-label { font-size: 0.821rem; color: var(--color-text-muted); font-weight: 500; }
  .stat-value { font-size: 1.5rem; font-weight: 800; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .bills-n { font-size: 0.6em; color: var(--color-text-muted); font-weight: 400; letter-spacing: 0; }
  .text-success { color: var(--color-income); }
  .text-danger { color: var(--color-text-primary); }

  .cal-filter-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .filter-label { font-size: 0.821rem; color: var(--color-text-muted); margin-right: 6px; }
  .pill-btn {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 16px;
    border-radius: 999px;
    font-size: 0.857rem;
    font-weight: 700;
    background: var(--color-bg-card);
    border: 1px solid transparent;
    box-shadow: var(--shadow-xs);
    color: var(--color-text-secondary);
    transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease, transform 90ms ease;
  }
  .pill-btn:hover { border-color: var(--color-border-strong); color: var(--color-text-primary); }
  .pill-btn:active { transform: scale(0.96); }
  .pill-btn.active { background: var(--color-primary); border-color: var(--color-primary); color: var(--color-on-primary); }
  .dot { width: 6px; height: 6px; border-radius: 50%; }
  .dot-bill { background: var(--color-warning); }
  .dot-income { background: var(--color-income); }
  .dot-expense { background: var(--color-expense); }

  .loading-container { padding: 80px; display: flex; align-items: center; justify-content: center; }

  .cal-grid-container {
    background: var(--color-bg-card);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-xs);
    padding: 8px;
    overflow: hidden;
    touch-action: pan-y;
  }
  .cal-grid-container.slide-left { animation: calInLeft 320ms var(--ease-out) both; }
  .cal-grid-container.slide-right { animation: calInRight 320ms var(--ease-out) both; }
  @keyframes calInLeft { from { opacity: 0.3; transform: translateX(-18px); } to { opacity: 1; transform: none; } }
  @keyframes calInRight { from { opacity: 0.3; transform: translateX(18px); } to { opacity: 1; transform: none; } }

  .cal-weekdays { display: grid; grid-template-columns: repeat(7, 1fr); }
  .cal-weekday {
    padding: 10px 10px;
    font-size: 0.75rem;
    font-weight: 800;
    color: var(--color-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .wd-short { display: none; }

  .cal-days-grid { display: grid; grid-template-columns: repeat(7, 1fr); grid-auto-rows: minmax(118px, auto); }
  .cal-day-cell {
    border: 0;
    border-radius: 16px;
    margin: 2px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    cursor: pointer;
    transition: background-color 0.15s ease;
    min-height: 118px;
    min-width: 0;
  }
  
  .cal-day-cell:hover { background: var(--color-bg-hover); }
  .cal-day-cell.other-month { background: transparent; }
  .cal-day-cell.other-month .cal-day-number { color: var(--color-text-muted); opacity: 0.6; }
  .cal-day-cell.other-month .cal-day-content { opacity: 0.5; }
  .cal-day-header { display: flex; align-items: center; justify-content: space-between; }
  .cal-day-number {
    font-size: 0.893rem;
    font-weight: 500;
    color: var(--color-text-primary);
    min-width: 26px;
    height: 26px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    font-variant-numeric: tabular-nums;
    transition: transform 0.2s var(--ease-spring);
  }
  .cal-day-cell:hover .cal-day-number { transform: scale(1.08); }
  .cal-day-number.today-num { background: var(--color-coral); color: var(--color-on-coral); font-weight: 800; }
  .cal-quick-add-btn {
    width: 22px; height: 22px;
    border-radius: 6px;
    color: var(--color-text-muted);
    font-size: 15px;
    line-height: 1;
    opacity: 0;
    transform: scale(0.8);
    transition: opacity 0.15s ease, transform 0.2s var(--ease-spring), background-color 0.15s ease;
  }
  .cal-day-cell:hover .cal-quick-add-btn { opacity: 1; transform: none; }
  .cal-quick-add-btn:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .cal-day-content { display: flex; flex-direction: column; gap: 3px; overflow: hidden; }
  .cal-event-chip {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 700;
    white-space: nowrap;
    overflow: hidden;
    border: 0;
    color: var(--color-text-primary);
    animation: fadeIn 0.3s var(--ease-out) both;
  }
  .bill-chip { background: var(--color-warning-subtle); border-left-color: var(--color-warning); }
  .income-chip { background: var(--color-income-subtle); border-left-color: var(--color-income); }
  .expense-chip { background: var(--color-coral-subtle); }
  .chip-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .chip-amount { font-weight: 500; font-variant-numeric: tabular-nums; color: var(--color-text-secondary); }

  /* Day Modal Styles */
  .day-modal-body {
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-bottom: 24px;
  }

  .day-modal-summary {
    display: flex;
    gap: 12px;
    padding: 12px 0;
    border-top: 1px solid var(--color-rule);
    border-bottom: 1px solid var(--color-border);
  }

  .summary-mini {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 0.812rem;
  }

  .day-section h3 {
    font-size: 0.938rem;
    font-weight: 600;
    margin: 0 0 10px 0;
  }

  .section-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .day-items-list {
    display: flex;
    flex-direction: column;
    gap: 0;
    border-top: 1px solid var(--color-border);
  }

  .day-item-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 10px 6px;
    margin: 0 -6px;
    background: transparent;
    border-bottom: 1px solid var(--color-border-subtle);
    border-radius: 6px;
  }

  .item-left {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .item-icon-box {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: color-mix(in srgb, var(--color-text-primary) 5%, transparent);
    font-weight: bold;
  }

  .income-icon { background: color-mix(in srgb, var(--color-income) 20%, transparent); color: var(--color-income); }
  .expense-icon { background: color-mix(in srgb, var(--color-expense) 20%, transparent); color: var(--color-expense); }
  .bill-icon { background: color-mix(in srgb, var(--color-warning) 20%, transparent); color: var(--color-warning); }

  .item-title {
    font-size: 0.875rem;
    font-weight: 500;
  }

  .item-subtext {
    font-size: 0.75rem;
    color: var(--color-text-muted);
  }

  .item-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .item-amount {
    font-weight: 500;
    font-size: 0.938rem;
    font-variant-numeric: tabular-nums;
  }

  .clickable-item {
    cursor: pointer;
    transition: background 0.15s ease, border-color 0.15s ease;
  }

  .clickable-item:hover { background: var(--color-bg-hover); }

  .empty-day-state {
    padding: 20px;
    text-align: center;
    color: var(--color-text-muted);
    font-size: 0.875rem;
    background: var(--color-bg-elevated);
    border-radius: var(--radius);
  }

  @media (max-width: 768px) {
    .calendar-page {
      gap: 20px;
    }

    .cal-title-group h1 {
      font-size: 1.25rem;
    }

    .cal-title-group p {
      font-size: 0.812rem;
    }

    .cal-header {
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
    }

    .cal-nav-controls {
      width: 100%;
      justify-content: space-between;
    }

    .cal-month-switcher {
      flex: 1;
    }

    .cal-month-label {
      flex: 1;
      min-width: 0;
      padding: 0 4px;
      font-size: 0.95rem;
      text-overflow: ellipsis;
      overflow: hidden;
    }

    /* Month stats: compact 2x2 grid */
    .cal-stats-grid {
      grid-template-columns: repeat(2, 1fr);
      gap: 0;
      margin-top: 0;
    }

    .stat-card.compact {
      padding: 10px 12px;
    }

    .stat-value {
      font-size: 1rem;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .stat-value.text-accent {
      font-size: 0.875rem;
    }

    /* Filters: horizontally scrollable pills */
    .cal-filter-bar {
      flex-wrap: nowrap;
      overflow-x: auto;
      -webkit-overflow-scrolling: touch;
      padding-bottom: 4px;
      scrollbar-width: none;
    }

    .cal-filter-bar::-webkit-scrollbar {
      display: none;
    }

    .filter-label {
      display: none;
    }

    .pill-btn {
      flex-shrink: 0;
      padding: 6px 12px;
      font-size: 0.786rem;
    }

    /* Calendar grid: compact touch-friendly cells */
    .cal-grid-container {
      border-radius: var(--radius-lg);
    }

    .cal-weekday {
      padding: 8px 2px;
      font-size: 0.66rem;
    }

    .wd-full {
      display: none;
    }

    .wd-short {
      display: block;
    }

    .cal-days-grid {
      grid-auto-rows: 52px;
      gap: 2px;
      padding: 0 4px 6px 4px;
    }

    .cal-day-cell {
      padding: 3px;
      min-height: 0;
      border: none;
      border-radius: 8px;
      gap: 2px;
    }

    .cal-day-cell.other-month {
      opacity: 0.3;
    }

    .cal-day-header {
      justify-content: center;
    }

    .cal-day-number {
      width: 30px;
      height: 30px;
      font-size: 0.812rem;
    }

    /* No hover on touch; open the day instead */
    .cal-quick-add-btn {
      display: none;
    }

    /* Collapse chips into tiny color dots */
    .cal-day-content {
      flex-direction: row;
      justify-content: center;
      gap: 3px;
      min-height: 6px;
    }

    .cal-event-chip {
      width: 6px;
      height: 6px;
      padding: 0;
      border: none;
      border-radius: 50%;
      font-size: 0;
      flex: 0 0 auto;
    }

    .cal-event-chip * {
      display: none;
    }

    .cal-event-chip.bill-chip {
      background: var(--color-warning);
    }

    .cal-event-chip.income-chip {
      background: var(--color-income);
    }

    .cal-event-chip.expense-chip {
      background: var(--color-expense);
    }

    /* Day modal refinements */
    .section-header-row {
      flex-wrap: wrap;
      gap: 8px;
    }

    .day-modal-summary {
      flex-direction: column;
      gap: 8px;
    }

    .day-item-card {
      padding: 10px 8px;
      gap: 8px;
    }

    .item-right {
      gap: 6px;
      flex-wrap: wrap;
      justify-content: flex-end;
    }
  }
</style>
