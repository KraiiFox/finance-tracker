<script lang="ts">
  import { onMount } from 'svelte';
  import Modal from './Modal.svelte';
  import LoadingSpinner from './LoadingSpinner.svelte';
  import TagInput from './TagInput.svelte';
  import { api } from '$lib/api/client';
  import type { Category, Transaction, RecurringBill, PaymentMethod } from '$lib/api/client';
  import { toasts, settings as settingsStore } from '$lib/stores';
  import { categoryIconEmoji } from './categoryIcons';
  import { aiImportOpen } from '$lib/stores/assistant';

  interface Props {
    open: boolean;
    onclose: () => void;
    onSuccess?: () => void;
    transactionToEdit?: Transaction | null;
    billToEdit?: RecurringBill | null;
    initialDate?: string;
    initialTab?: 'transaction' | 'bill';
    initialType?: 'expense' | 'income';
  }

  let {
    open,
    onclose,
    onSuccess,
    transactionToEdit = null,
    billToEdit = null,
    initialDate,
    initialTab = 'transaction',
    initialType = 'expense'
  }: Props = $props();

  let activeTab = $state<'transaction' | 'bill'>('transaction');
  let type = $state<'expense' | 'income'>('expense');
  let amount = $state('');
  let currency = $state('USD');
  let description = $state('');
  let categoryId = $state('');
  let paymentMethodId = $state('');
  let date = $state(new Date().toISOString().slice(0, 10));
  let frequency = $state('monthly');
  let autoLog = $state(false);
  let notes = $state('');
  let tags = $state<string[]>([]);
  let locationName = $state('');
  let locationAddress = $state('');
  let latitude = $state<number | null>(null);
  let longitude = $state<number | null>(null);
  let locating = $state(false);
  let showMoreDetails = $state(false);

  let saving = $state(false);
  let categories = $state<Category[]>([]);
  let paymentMethodsList = $state<PaymentMethod[]>([]);
  let loadingData = $state(false);

  let isEditing = $derived(!!(transactionToEdit || billToEdit));

  // ── Quick entry: "lunch 12.50 grab yesterday" → filled-in form ──
  let quickText = $state('');
  let quickBusy = $state(false);
  let quickFilled = $state(false);

  async function fillFromText() {
    const text = quickText.trim();
    if (!text || quickBusy) return;
    quickBusy = true;
    try {
      const { draft } = await api.transactions.parseText(text);
      type = draft.type;
      amount = String(draft.amount);
      currency = draft.currency || currency;
      description = draft.description;
      date = draft.date;
      // Only keep a category that fits the type
      categoryId = draft.categoryId && categories.some((c) => c.id === draft.categoryId && (c.type === draft.type || c.type === 'both')) ? draft.categoryId : '';
      if (draft.paymentMethodId) paymentMethodId = draft.paymentMethodId;
      if (draft.notes) { notes = draft.notes; showMoreDetails = true; }
      quickFilled = true;
    } catch (err) {
      toasts.error("Couldn't fill that in", err instanceof Error ? err.message : undefined);
    } finally {
      quickBusy = false;
    }
  }

  function openImport() {
    onclose();
    aiImportOpen.set(true);
  }

  async function fetchData() {
    try {
      loadingData = true;
      const [cats, pms] = await Promise.all([
        categories.length === 0 ? api.categories.list() : Promise.resolve(categories),
        api.paymentMethods.list().catch(() => []),
      ]);
      categories = cats;
      paymentMethodsList = pms;
    } catch {
      // fallback
    } finally {
      loadingData = false;
    }
  }
  function getCategoryEmoji(cat: Category): string {
    const emoji = categoryIconEmoji(cat.icon);
    return emoji ? emoji + ' ' : '';
  }

  let wasOpen = false;

  $effect(() => {
    if (open && !wasOpen) {
      wasOpen = true;
      fetchData();
      if (transactionToEdit) {
        activeTab = 'transaction';
        type = transactionToEdit.type;
        amount = String(transactionToEdit.amount);
        currency = transactionToEdit.currency || $settingsStore?.currency || 'USD';
        description = transactionToEdit.description;
        date = transactionToEdit.date;
        categoryId = transactionToEdit.categoryId ?? '';
        paymentMethodId = transactionToEdit.paymentMethodId ?? '';
        notes = transactionToEdit.notes ?? '';
        tags = transactionToEdit.tags ? [...transactionToEdit.tags] : [];
        locationName = transactionToEdit.locationName ?? '';
        locationAddress = transactionToEdit.locationAddress ?? '';
        latitude = transactionToEdit.latitude ?? null;
        longitude = transactionToEdit.longitude ?? null;
        showMoreDetails = !!(transactionToEdit.notes || (transactionToEdit.tags && transactionToEdit.tags.length > 0) || transactionToEdit.locationName || transactionToEdit.locationAddress || transactionToEdit.latitude != null);
      } else if (billToEdit) {
        activeTab = 'bill';
        type = 'expense';
        amount = String(billToEdit.amount);
        currency = billToEdit.currency || $settingsStore?.currency || 'USD';
        description = billToEdit.name;
        date = billToEdit.nextDueDate;
        frequency = billToEdit.frequency;
        autoLog = billToEdit.autoLog ?? false;
        categoryId = billToEdit.categoryId ?? '';
        paymentMethodId = billToEdit.paymentMethodId ?? '';
        notes = billToEdit.notes ?? '';
        tags = [];
        showMoreDetails = !!billToEdit.notes;
      } else {
        // Reset form for creation
        activeTab = initialTab;
        type = initialType;
        amount = '';
        description = '';
        date = initialDate || new Date().toISOString().slice(0, 10);
        frequency = 'monthly';
        autoLog = false;
        categoryId = '';
        paymentMethodId = '';
        notes = '';
        tags = [];
        locationName = '';
        locationAddress = '';
        latitude = null;
        longitude = null;
        showMoreDetails = false;
        currency = $settingsStore?.currency || 'USD';
        quickText = '';
        quickFilled = false;
      }
    } else if (!open) {
      wasOpen = false;
    }
  });

  let filteredCategories = $derived(
    categories.filter(c => c.type === type || c.type === 'both')
  );

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      toasts.warning('Location is not available in this browser');
      return;
    }
    locating = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        latitude = Math.round(pos.coords.latitude * 1e6) / 1e6;
        longitude = Math.round(pos.coords.longitude * 1e6) / 1e6;
        locating = false;
      },
      (err) => {
        locating = false;
        toasts.error('Could not get location', err.message);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function clearCoords() {
    latitude = null;
    longitude = null;
  }

  async function handleSubmit() {
    if (!amount || parseFloat(amount) <= 0) {
      toasts.warning('Please enter a valid amount');
      return;
    }

    if (!description.trim()) {
      toasts.warning(`Please enter a ${activeTab === 'transaction' ? 'description' : 'bill name'}`);
      return;
    }

    saving = true;
    try {
      if (activeTab === 'transaction') {
        const payload = {
          type,
          amount: parseFloat(amount),
          currency: currency || $settingsStore?.currency || 'USD',
          description: description.trim(),
          date,
          categoryId: categoryId || null,
          paymentMethodId: paymentMethodId || null,
          notes: notes.trim() || undefined,
          tags,
          locationName: locationName.trim() || null,
          locationAddress: locationAddress.trim() || null,
          latitude,
          longitude,
        };

        if (transactionToEdit) {
          await api.transactions.update(transactionToEdit.id, payload);
          toasts.success('Transaction updated successfully');
        } else {
          await api.transactions.create(payload);
          toasts.success('Transaction logged successfully');
        }
      } else {
        const payload = {
          name: description.trim(),
          amount: parseFloat(amount),
          currency: currency || $settingsStore?.currency || 'USD',
          frequency: frequency as any,
          nextDueDate: date,
          categoryId: categoryId || null,
          paymentMethodId: paymentMethodId || null,
          notes: notes.trim() || undefined,
          isActive: true,
          autoLog,
        };

        if (billToEdit) {
          await api.bills.update(billToEdit.id, payload);
          toasts.success('Recurring bill updated');
        } else {
          await api.bills.create(payload);
          toasts.success('Recurring bill added');
        }
      }

      onSuccess?.();
      onclose();
    } catch (err: unknown) {
      toasts.error('Failed to save entry', err instanceof Error ? err.message : '');
    } finally {
      saving = false;
    }
  }
</script>

<Modal
  {open}
  title={isEditing ? (transactionToEdit ? 'Edit transaction' : 'Edit bill') : 'New entry'}
  {onclose}
  size="md"
>
  <div class="quick-add-container">
    <!-- Mode Switcher Tabs (Only if creating new entry) -->
    {#if !isEditing}
      <div class="mode-tabs">
        <button
          type="button"
          class="mode-tab"
          class:active={activeTab === 'transaction'}
          onclick={() => activeTab = 'transaction'}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>
          </svg>
          Transaction
        </button>
        <button
          type="button"
          class="mode-tab"
          class:active={activeTab === 'bill'}
          onclick={() => activeTab = 'bill'}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>
          </svg>
          Recurring Bill
        </button>
      </div>
    {/if}

    <!-- Quick entry with AI -->
    {#if !isEditing && activeTab === 'transaction'}
      <div class="ai-quick">
        <div class="ai-quick-box">
          <svg class="ai-quick-ic" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
          <input
            class="ai-quick-input"
            placeholder="Type it: lunch 12.50 grab yesterday"
            bind:value={quickText}
            maxlength="500"
            aria-label="Describe the transaction in your own words"
            onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fillFromText(); } }}
          />
          <button type="button" class="btn btn-secondary btn-sm ai-quick-btn" disabled={!quickText.trim() || quickBusy} onclick={fillFromText}>
            {#if quickBusy}<LoadingSpinner size={13} color="currentColor" />{/if}
            Fill in
          </button>
        </div>
        <div class="ai-quick-foot">
          {#if quickFilled}
            <span class="ai-quick-done">Filled in from your note. Check it, then save.</span>
          {:else}
            <span></span>
          {/if}
          <button type="button" class="ai-quick-link" onclick={openImport}>Scan a receipt or statement</button>
        </div>
      </div>
    {/if}

    <!-- Type Switcher (Expense / Income) -->
    {#if activeTab === 'transaction'}
      <div class="type-toggle">
        <button
          type="button"
          class="type-btn expense"
          class:active={type === 'expense'}
          onclick={() => type = 'expense'}
        >
          Expense
        </button>
        <button
          type="button"
          class="type-btn income"
          class:active={type === 'income'}
          onclick={() => type = 'income'}
        >
          Income
        </button>
      </div>
    {/if}

    <!-- Amount Hero Input -->
    <div class="amount-hero">
      <div class="currency-selector-group">
        <input
          type="text"
          class="currency-code-input"
          placeholder="USD"
          maxlength="6"
          bind:value={currency}
          oninput={(e) => currency = (e.target as HTMLInputElement).value.toUpperCase()}
          aria-label="Currency Code"
        />
        <select
          class="currency-dropdown"
          value={currency}
          onchange={(e) => currency = (e.target as HTMLSelectElement).value}
          aria-label="Select Preset Currency"
        >
          <option value="USD">USD ($)</option>
          <option value="EUR">EUR (€)</option>
          <option value="GBP">GBP (£)</option>
          <option value="MYR">MYR (RM)</option>
          <option value="SGD">SGD (S$)</option>
          <option value="JPY">JPY (¥)</option>
          <option value="CAD">CAD (C$)</option>
          <option value="AUD">AUD (A$)</option>
          <option value="CNY">CNY (¥)</option>
          <option value="INR">INR (₹)</option>
          <option value="CHF">CHF</option>
          <option value="NZD">NZD ($)</option>
          <option value="HKD">HKD ($)</option>
          <option value="KRW">KRW (₩)</option>
          <option value="PHP">PHP (₱)</option>
          <option value="THB">THB (฿)</option>
          <option value="IDR">IDR (Rp)</option>
          <option value="VND">VND (₫)</option>
          <option value="BRL">BRL (R$)</option>
        </select>
      </div>
      <input
        type="number"
        step="0.01"
        placeholder="0.00"
        class="amount-input"
        bind:value={amount}
      />
    </div>

    <!-- Details Grid -->
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label" for="tm-description">{activeTab === 'transaction' ? 'Description' : 'Bill Name'}</label>
        <input
          id="tm-description"
          type="text"
          class="form-input"
          placeholder={activeTab === 'transaction' ? 'e.g. Lunch, Uber, Salary' : 'e.g. Netflix, Gym, Rent'}
          bind:value={description}
        />
      </div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="tm-category">Category</label>
          <select id="tm-category" class="form-input" bind:value={categoryId}>
            <option value="">Select category...</option>
            {#each filteredCategories as cat}
              <option value={cat.id}>{getCategoryEmoji(cat)}{cat.name}</option>
            {/each}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="tm-payment-method">Payment Method (Optional)</label>
          <select id="tm-payment-method" class="form-input" bind:value={paymentMethodId}>
            <option value="">None / Not specified</option>
            {#each paymentMethodsList as pm}
              <option value={pm.id}>{pm.name}</option>
            {/each}
          </select>
        </div>
      </div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="tm-date">{activeTab === 'transaction' ? 'Date' : 'Next Due Date'}</label>
          <input id="tm-date" type="date" class="form-input" bind:value={date} />
        </div>

        {#if activeTab === 'bill'}
          <div class="form-group">
            <label class="form-label" for="tm-frequency">Frequency</label>
            <select id="tm-frequency" class="form-input" bind:value={frequency}>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="biweekly">Every 2 Weeks</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </select>
          </div>
        {/if}
      </div>

      {#if activeTab === 'bill'}
        <div class="form-group checkbox-group">
          <label class="checkbox-label">
            <input type="checkbox" bind:checked={autoLog} />
            <span>Auto-create transaction on due date</span>
          </label>
        </div>
      {/if}

      <!-- Toggle Additional Details (Tags & Notes) -->
      <button
        type="button"
        class="toggle-details-btn"
        onclick={() => showMoreDetails = !showMoreDetails}
      >
        <span>{showMoreDetails ? 'Hide' : 'Add'} {activeTab === 'transaction' ? 'Tags, Notes & Location' : 'Notes'}</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class:rotated={showMoreDetails}>
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {#if showMoreDetails}
        <div class="more-details-panel">
          {#if activeTab === 'transaction'}
            <div class="form-group">
              <label class="form-label" for="tm-tags">Tags</label>
              <TagInput bind:tags id="tm-tags" placeholder="Add tag and press Enter..." />
            </div>
          {/if}

          <div class="form-group">
            <label class="form-label" for="tm-notes">Notes (optional)</label>
            <textarea
              id="tm-notes"
              class="form-input"
              rows="2"
              placeholder="Additional details..."
              bind:value={notes}
            ></textarea>
          </div>

          {#if activeTab === 'transaction'}
            <div class="form-group">
              <label class="form-label" for="tm-location">Location (optional)</label>
              <input id="tm-location" class="form-input" placeholder="Place name, e.g. Blue Bottle Coffee" bind:value={locationName} maxlength="200" />
              <input class="form-input location-address" placeholder="Address" aria-label="Location address" bind:value={locationAddress} maxlength="500" />
              <div class="location-coords">
                {#if latitude != null && longitude != null}
                  <a class="coords-link" href={`https://maps.apple.com/?ll=${latitude},${longitude}&q=${encodeURIComponent(locationName || 'Transaction')}`} target="_blank" rel="noopener noreferrer">
                    📍 {latitude.toFixed(5)}, {longitude.toFixed(5)}
                  </a>
                  <button type="button" class="coords-btn" onclick={clearCoords}>Clear</button>
                {:else}
                  <span class="text-muted">No coordinates</span>
                {/if}
                <button type="button" class="coords-btn locate" onclick={useCurrentLocation} disabled={locating}>
                  {locating ? 'Locating…' : 'Use current location'}
                </button>
              </div>
            </div>
          {/if}
        </div>
      {/if}
    </div>

    <!-- Actions -->
    <div class="form-actions">
      <button type="button" class="btn btn-secondary" onclick={onclose}>Cancel</button>
      <button
        type="button"
        class="btn btn-primary"
        onclick={handleSubmit}
        disabled={saving || !amount || !description.trim()}
      >
        {#if saving}
          <LoadingSpinner size={16} color="currentColor" />
        {:else}
          {isEditing ? 'Save changes' : (activeTab === 'transaction' ? 'Save entry' : 'Save bill')}
        {/if}
      </button>
    </div>
  </div>
</Modal>

<style>
  .ai-quick { display: flex; flex-direction: column; gap: 6px; }
  .ai-quick-box {
    display: flex; align-items: center; gap: 8px;
    padding: 6px 6px 6px 14px; border-radius: 999px;
    background: var(--color-bg-elevated);
    transition: box-shadow 0.15s ease;
  }
  .ai-quick-box:focus-within { box-shadow: var(--ring); }
  .ai-quick-ic { color: var(--color-coral); flex-shrink: 0; }
  .ai-quick-input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; font: inherit; font-size: 0.929rem; font-weight: 600; color: var(--color-text-primary); }
  .ai-quick-input::placeholder { color: var(--color-text-muted); font-weight: 500; }
  .ai-quick-btn { flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; border-radius: 999px; }
  .ai-quick-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 0 6px; font-size: 0.786rem; }
  .ai-quick-done { color: var(--color-income); font-weight: 700; }
  .ai-quick-link { font-weight: 700; color: var(--color-accent); }
  .ai-quick-link:hover { text-decoration: underline; }
  .quick-add-container {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }









  .currency-selector-group {
    display: flex;
    align-items: center;
    background: var(--color-bg-card);
    border: 0;
    border-radius: 999px;
    padding: 4px 10px;
    gap: 2px;
    flex-shrink: 0;
    box-shadow: var(--shadow-xs);
    transition: box-shadow 0.15s ease;
  }

  .currency-selector-group:focus-within,
  .currency-selector-group:hover {
    box-shadow: var(--shadow-sm), 0 0 0 2px var(--color-accent-muted);
  }

  .currency-code-input {
    width: 48px;
    background: transparent;
    border: none;
    outline: none;
    color: var(--color-text);
    font-size: 0.938rem;
    font-weight: 700;
    text-transform: uppercase;
    text-align: center;
  }

  .currency-dropdown {
    background: transparent;
    border: none;
    outline: none;
    color: var(--color-text-muted);
    font-size: 0.812rem;
    font-weight: 600;
    cursor: pointer;
    padding: 2px 2px;
  }

  .currency-dropdown option {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
  }

  .amount-input {
    width: 100%;
    background: transparent;
    border: none;
    outline: none;
    font-size: 2.6rem;
    font-weight: 800;
    letter-spacing: -0.04em;
    font-variant-numeric: lining-nums tabular-nums;
    color: var(--color-text);
    text-align: center;
  }

  .amount-input::placeholder {
    color: color-mix(in srgb, var(--color-text-primary) 15%, transparent);
  }

  .form-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .form-grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }

  .checkbox-group {
    display: flex;
    align-items: center;
  }

  .checkbox-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.812rem;
    color: var(--color-text-secondary);
    cursor: pointer;
  }

  .toggle-details-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: transparent;
    border: none;
    color: var(--color-accent);
    font-size: 0.812rem;
    font-weight: 500;
    cursor: pointer;
    padding: 4px 0;
  }

  .toggle-details-btn svg {
    transition: transform 0.2s ease;
  }

  .toggle-details-btn svg.rotated {
    transform: rotate(180deg);
  }

  .more-details-panel {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-top: 4px;
  }

  .location-address { margin-top: 8px; }
  .location-coords {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
    font-size: 0.857rem;
  }
  .coords-link { color: var(--color-text-secondary, inherit); text-decoration: none; font-variant-numeric: tabular-nums; }
  .coords-link:hover { text-decoration: underline; }
  .coords-btn {
    background: none;
    border: 1px solid var(--color-border);
    border-radius: 8px;
    padding: 4px 10px;
    color: inherit;
    font-size: inherit;
    cursor: pointer;
  }
  .coords-btn.locate { margin-left: auto; }
  .coords-btn:disabled { opacity: 0.6; cursor: default; }


  @media (max-width: 520px) {
    .form-grid-2 {
      grid-template-columns: 1fr;
    }
    .amount-input {
      font-size: 1.65rem;
    }
    .form-actions {
      flex-direction: column-reverse;
      gap: 8px;
    }
    .form-actions button {
      width: 100%;
      padding: 10px;
    }
  }
</style>
