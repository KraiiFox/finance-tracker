<script lang="ts">
  import Modal from './Modal.svelte';
  import LoadingSpinner from './LoadingSpinner.svelte';
  import CategoryIcon from './CategoryIcon.svelte';
  import { api } from '$lib/api/client';
  import type { Category } from '$lib/api/client';
  import { toasts } from '$lib/stores';

  interface Props {
    open: boolean;
    onclose: () => void;
    onSuccess?: () => void;
    categoryToEdit?: Category | null;
  }

  let { open, onclose, onSuccess, categoryToEdit = null }: Props = $props();

  let name = $state('');
  let type = $state<'expense' | 'income' | 'both'>('expense');
  let color = $state('#0F6B50');
  let icon = $state('🛒');
  let saving = $state(false);

  let isEditing = $derived(!!categoryToEdit);

  const POPULAR_EMOJIS = [
    '🛒', '🍕', '🍔', '☕', '🏠', '🚗', '✈️', '🎮', '📱', '💊', '🍿', '🎁', '💼',
    '💰', '⚡', '🏋️', '🐾', '🎓', '💸', '🎬', '🍺', '👗', '💡', '🛠️', '💈', '🛍️',
    '🚌', '⛽', '🚑', '🏦', '📚', '🎨', '🎵', '🎟️', '🏖️', '📈', '💳', '💵', '🧾'
  ];

  const PRESET_COLORS = [
    '#0F6B50', '#15803D', '#4D7C0F', '#A16207', '#C2410C', '#B91C1C', '#9D174D',
    '#7C5C9E', '#3A64A8', '#0369A1', '#0F766E', '#475569', '#78716C', '#854D0E'
  ];

  let wasOpen = false;

  $effect(() => {
    if (open && !wasOpen) {
      wasOpen = true;
      if (categoryToEdit) {
        name = categoryToEdit.name;
        type = categoryToEdit.type || 'expense';
        color = categoryToEdit.color || '#0F6B50';
        icon = categoryToEdit.icon || '🛒';
      } else {
        name = '';
        type = 'expense';
        color = '#0F6B50';
        icon = '🛒';
      }
    } else if (!open) {
      wasOpen = false;
    }
  });

  async function handleSubmit() {
    if (!name.trim()) {
      toasts.warning('Please enter a category name');
      return;
    }

    saving = true;
    try {
      const payload = {
        name: name.trim(),
        type,
        color,
        icon: icon.trim() || '📁',
      };

      if (categoryToEdit) {
        await api.categories.update(categoryToEdit.id, payload);
        toasts.success('Category updated');
      } else {
        await api.categories.create(payload);
        toasts.success('New category created');
      }

      onSuccess?.();
      onclose();
    } catch (err: unknown) {
      toasts.error('Failed to save category', err instanceof Error ? err.message : '');
    } finally {
      saving = false;
    }
  }
</script>

<Modal
  {open}
  title={isEditing ? 'Edit Category' : 'Create Custom Category'}
  {onclose}
  size="md"
>
  <div class="cat-modal-container">
    <!-- Type Switcher Tabs -->
    <div class="type-tabs-container">
      <button
        type="button"
        class="type-tab expense"
        class:active={type === 'expense'}
        onclick={() => type = 'expense'}
      >Expense</button>
      <button
        type="button"
        class="type-tab income"
        class:active={type === 'income'}
        onclick={() => type = 'income'}
      >Income</button>
      <button
        type="button"
        class="type-tab both"
        class:active={type === 'both'}
        onclick={() => type = 'both'}
      >Both</button>
    </div>

    <!-- Live Preview Card -->
    <div class="preview-card" style="border-color: color-mix(in srgb, {color} 31%, transparent); background: color-mix(in srgb, {color} 6%, var(--color-bg-card));">
      <CategoryIcon {icon} {color} size={46} />
      <div class="preview-text">
        <div class="preview-title">{name || 'Category Name'}</div>
        <div class="preview-type" style="color:{color};">{type.toUpperCase()} CATEGORY</div>
      </div>
    </div>

    <!-- Form Fields -->
    <div class="form-grid">
      <div class="form-group">
        <label class="form-label" for="cm-name">Category Name</label>
        <input
          id="cm-name"
          type="text"
          class="form-input"
          placeholder="e.g. Groceries, Coffee, Salary, Rent"
          bind:value={name}
        />
      </div>

      <!-- Emoji Selection -->
      <div class="form-group">
        <div class="label-row">
          <label class="form-label" for="cm-icon">Category Emoji / Icon</label>
          <input
            type="text"
            id="cm-icon"
            class="custom-emoji-input"
            placeholder="Type custom emoji..."
            bind:value={icon}
            maxlength="4"
          />
        </div>
        <div class="emoji-picker-grid">
          {#each POPULAR_EMOJIS as emo}
            <button
              type="button"
              class="emoji-btn"
              class:selected={icon === emo}
              onclick={() => icon = emo}
              aria-label="Select emoji {emo}"
            >
              {emo}
            </button>
          {/each}
        </div>
      </div>

      <!-- Theme Color & Custom Color Picker -->
      <div class="form-group">
        <div class="label-row">
          <label class="form-label" for="cm-color">Theme Color</label>
          <div class="color-picker-wrapper">
            <span class="color-hex-label">{color.toUpperCase()}</span>
            <input
              type="color"
              id="cm-color"
              class="color-picker-input"
              bind:value={color}
              aria-label="Custom Color Picker"
            />
          </div>
        </div>
        <div class="color-swatch-grid">
          {#each PRESET_COLORS as swatch}
            <button
              type="button"
              class="color-swatch-btn"
              class:selected={color.toLowerCase() === swatch.toLowerCase()}
              style="background:{swatch};"
              onclick={() => color = swatch}
              aria-label="Select color {swatch}"
            ></button>
          {/each}
        </div>
      </div>
    </div>

    <!-- Actions -->
    <div class="form-actions">
      <button type="button" class="btn btn-secondary" onclick={onclose}>Cancel</button>
      <button
        type="button"
        class="btn btn-primary"
        onclick={handleSubmit}
        disabled={saving || !name.trim()}
      >
        {#if saving}
          <LoadingSpinner size={16} color="currentColor" />
        {:else}
          {isEditing ? 'Save Category' : 'Create Category'}
        {/if}
      </button>
    </div>
  </div>
</Modal>

<style>
  .cat-modal-container {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .type-tabs-container {
    display: flex;
    background: color-mix(in srgb, var(--color-text-primary) 5%, transparent);
    padding: 4px;
    border-radius: var(--radius-lg);
    border: 1px solid color-mix(in srgb, var(--color-text-primary) 8%, transparent);
    gap: 4px;
  }

  .type-tab {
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

  .type-tab.expense.active {
    background: var(--color-bg-card);
    color: var(--color-expense);
    box-shadow: var(--shadow-sm), 0 0 0 1px var(--color-border);
  }

  .type-tab.income.active {
    background: var(--color-bg-card);
    color: var(--color-income);
    box-shadow: var(--shadow-sm), 0 0 0 1px var(--color-border);
  }

  .type-tab.both.active {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    box-shadow: var(--shadow-sm), 0 0 0 1px var(--color-border);
  }

  .preview-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 16px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    transition: all 0.15s ease;
  }

  .preview-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .preview-title {
    font-size: 1rem;
    font-weight: 600;
    color: var(--color-text);
  }

  .preview-type {
    font-size: 0.688rem;
    font-weight: 700;
    letter-spacing: 0.5px;
  }

  .form-grid {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .label-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 6px;
  }

  .custom-emoji-input {
    width: 150px;
    padding: 4px 8px;
    background: color-mix(in srgb, var(--color-text-primary) 5%, transparent);
    border: 1px solid var(--color-border);
    border-radius: 8px;
    color: var(--color-text);
    font-size: 0.812rem;
    outline: none;
    text-align: center;
  }

  .emoji-picker-grid {
    display: grid;
    grid-template-columns: repeat(13, 1fr);
    gap: 4px;
    max-height: 120px;
    overflow-y: auto;
    padding: 6px;
    background: rgba(0, 0, 0, 0.2);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .emoji-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.15rem;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 8px;
    padding: 4px 0;
    cursor: pointer;
    transition: all 0.12s ease;
  }

  .emoji-btn:hover {
    background: color-mix(in srgb, var(--color-text-primary) 10%, transparent);
    transform: scale(1.15);
  }

  .emoji-btn.selected {
    background: color-mix(in srgb, var(--color-accent) 25%, transparent);
    border-color: var(--color-accent);
    transform: scale(1.2);
  }

  .color-picker-wrapper {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .color-hex-label {
    font-size: 0.75rem;
    font-family: monospace;
    color: var(--color-text-muted);
  }

  .color-picker-input {
    width: 26px;
    height: 26px;
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
    border-radius: 50%;
  }

  .color-swatch-grid {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
    padding-top: 4px;
  }

  .color-swatch-btn {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
    transition: transform 0.15s ease, box-shadow 0.15s ease;
  }

  .color-swatch-btn:hover {
    transform: scale(1.15);
  }

  .color-swatch-btn.selected {
    border-color: var(--color-bg-card);
    transform: scale(1.15);
    box-shadow: 0 0 0 2px var(--color-text-primary);
  }

  .form-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 8px;
  }

  @media (max-width: 520px) {
    .emoji-picker-grid {
      grid-template-columns: repeat(7, 1fr);
    }
    .color-swatch-btn {
      width: 26px;
      height: 26px;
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
