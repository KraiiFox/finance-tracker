<script lang="ts">
  import { onMount } from 'svelte';
  import Modal from './Modal.svelte';
  import LoadingSpinner from './LoadingSpinner.svelte';
  import { api } from '$lib/api/client';
  import type { Budget, Category } from '$lib/api/client';
  import { toasts, settings as settingsStore } from '$lib/stores';

  interface Props {
    open: boolean;
    onclose: () => void;
    onSuccess?: () => void;
    budgetToEdit?: Budget | null;
  }

  let { open, onclose, onSuccess, budgetToEdit = null }: Props = $props();

  let name = $state('');
  let amount = $state('');
  let period = $state<'weekly' | 'monthly' | 'quarterly' | 'yearly'>('monthly');
  let categoryId = $state('');
  let startDate = $state(new Date().toISOString().slice(0, 10));
  let isActive = $state(true);

  let saving = $state(false);
  let categories = $state<Category[]>([]);
  let loadingCategories = $state(false);

  let isEditing = $derived(!!budgetToEdit);
  let currencySymbol = $derived($settingsStore?.currency || 'USD');

  async function fetchCategories() {
    if (categories.length > 0) return;
    try {
      loadingCategories = true;
      categories = await api.categories.list();
    } catch {
      // fallback
    } finally {
      loadingCategories = false;
    }
  }

  $effect(() => {
    if (open) {
      fetchCategories();
      if (budgetToEdit) {
        name = budgetToEdit.name;
        amount = String(budgetToEdit.amount);
        period = (budgetToEdit.period || 'monthly') as 'weekly' | 'monthly' | 'quarterly' | 'yearly';
        categoryId = budgetToEdit.categoryId ?? '';
        startDate = budgetToEdit.startDate;
        isActive = budgetToEdit.isActive;
      } else {
        name = '';
        amount = '';
        period = 'monthly';
        categoryId = '';
        startDate = new Date().toISOString().slice(0, 10);
        isActive = true;
      }
    }
  });

  async function handleSubmit() {
    if (!name.trim()) {
      toasts.warning('Please enter a budget name');
      return;
    }

    if (!amount || parseFloat(amount) <= 0) {
      toasts.warning('Please enter a valid budget limit amount');
      return;
    }

    saving = true;
    try {
      const payload = {
        name: name.trim(),
        amount: parseFloat(amount),
        period,
        categoryId: categoryId || null,
        startDate,
        isActive,
      };

      if (budgetToEdit) {
        await api.budgets.update(budgetToEdit.id, payload);
        toasts.success('Budget goal updated');
      } else {
        await api.budgets.create(payload);
        toasts.success('New budget goal created');
      }

      onSuccess?.();
      onclose();
    } catch (err: unknown) {
      toasts.error('Failed to save budget', err instanceof Error ? err.message : '');
    } finally {
      saving = false;
    }
  }
</script>

<Modal
  {open}
  title={isEditing ? 'Edit Budget Goal' : 'Create Budget Goal'}
  {onclose}
  size="md"
>
  <div class="budget-modal-container">
    <!-- Period Segmented Tabs -->
    <div class="period-tabs-container">
      <button
        type="button"
        class="period-tab"
        class:active={period === 'weekly'}
        onclick={() => period = 'weekly'}
      >Weekly</button>
      <button
        type="button"
        class="period-tab"
        class:active={period === 'monthly'}
        onclick={() => period = 'monthly'}
      >Monthly</button>
      <button
        type="button"
        class="period-tab"
        class:active={period === 'quarterly'}
        onclick={() => period = 'quarterly'}
      >Quarterly</button>
      <button
        type="button"
        class="period-tab"
        class:active={period === 'yearly'}
        onclick={() => period = 'yearly'}
      >Yearly</button>
    </div>

    <!-- Amount Hero Target -->
    <div class="amount-hero">
      <div class="currency-prefix">{currencySymbol}</div>
      <input
        type="number"
        step="0.01"
        placeholder="0.00"
        class="amount-input"
        bind:value={amount}
      />
      <div class="hero-sublabel">Spending Target Limit</div>
    </div>

    <!-- Form Fields -->
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label" for="bm-name">Budget Name</label>
        <input
          id="bm-name"
          type="text"
          class="form-input"
          placeholder="e.g. Monthly Dining, Groceries, Shopping Limit"
          bind:value={name}
        />
      </div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="bm-category">Linked Category (optional)</label>
          <select id="bm-category" class="form-input" bind:value={categoryId}>
            <option value="">All spending (no category filter)</option>
            {#each categories.filter(c => c.type === 'expense' || c.type === 'both') as cat}
              <option value={cat.id}>{cat.name}</option>
            {/each}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="bm-date">Start Date</label>
          <input id="bm-date" type="date" class="form-input" bind:value={startDate} />
        </div>
      </div>

      <div class="form-group checkbox-group">
        <label class="checkbox-label">
          <input type="checkbox" bind:checked={isActive} />
          <span>Active (track against current month spending)</span>
        </label>
      </div>
    </div>

    <!-- Actions -->
    <div class="form-actions">
      <button type="button" class="btn btn-secondary" onclick={onclose}>Cancel</button>
      <button
        type="button"
        class="btn btn-primary"
        onclick={handleSubmit}
        disabled={saving || !amount || !name.trim()}
      >
        {#if saving}
          <LoadingSpinner size={16} color="currentColor" />
        {:else}
          {isEditing ? 'Save Changes' : 'Create Budget Goal'}
        {/if}
      </button>
    </div>
  </div>
</Modal>

<style>
  .budget-modal-container {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .period-tabs-container {
    display: flex;
    background: color-mix(in srgb, var(--color-text-primary) 5%, transparent);
    padding: 4px;
    border-radius: var(--radius-lg);
    border: 1px solid color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    gap: 4px;
  }

  .period-tab {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 8px 12px;
    border: none;
    background: transparent;
    color: var(--color-text-muted);
    font-weight: 600;
    font-size: 0.812rem;
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .period-tab.active {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    box-shadow: var(--shadow-sm), 0 0 0 1px var(--color-border);
  }

  .amount-hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 16px;
    position: relative;
  }

  .currency-prefix {
    position: absolute;
    left: 20px;
    top: 20px;
    font-size: 1.25rem;
    font-weight: 600;
    color: var(--color-text-muted);
  }

  .amount-input {
    width: 100%;
    background: transparent;
    border: none;
    outline: none;
    font-size: 2.2rem;
    font-weight: 700;
    color: var(--color-text);
    text-align: center;
  }

  .amount-input::placeholder {
    color: color-mix(in srgb, var(--color-text-primary) 15%, transparent);
  }

  .hero-sublabel {
    font-size: 0.75rem;
    color: var(--color-text-muted);
    font-weight: 500;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    margin-top: 2px;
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

  .form-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 8px;
  }

  @media (max-width: 520px) {
    .form-grid-2 {
      grid-template-columns: 1fr;
    }
    .period-tab {
      padding: 6px 8px;
      font-size: 0.75rem;
    }
    .amount-input {
      font-size: 1.75rem;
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
