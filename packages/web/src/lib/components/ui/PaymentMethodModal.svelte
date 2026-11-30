<script lang="ts">
  import Modal from './Modal.svelte';
  import { api } from '$lib/api/client';
  import type { PaymentMethod } from '$lib/api/client';
  import { toasts } from '$lib/stores';

  interface Props {
    open: boolean;
    editingMethod?: PaymentMethod | null;
    onclose: () => void;
    onSuccess: () => void;
  }

  let { open, editingMethod = null, onclose, onSuccess }: Props = $props();

  let name = $state('');
  let color = $state('#0F6B50');
  let icon = $state('credit-card');
  let isDefault = $state(false);
  let saving = $state(false);

  const PRESET_COLORS = [
    '#0F6B50', '#15803D', '#4D7C0F', '#A16207', '#C2410C', '#B91C1C', '#9D174D',
    '#7C5C9E', '#3A64A8', '#0369A1', '#0F766E', '#475569', '#78716C', '#854D0E',
  ];

  const PRESET_ICONS = [
    'credit-card', 'wallet', 'banknote', 'building-bank', 'dollar-sign',
    'smartphone', 'globe', 'qr-code', 'shield-check', 'coins',
  ];

  let wasOpen = false;
  $effect(() => {
    if (open && !wasOpen) {
      wasOpen = true;
      if (editingMethod) {
        name = editingMethod.name;
        color = editingMethod.color;
        icon = editingMethod.icon;
        isDefault = editingMethod.isDefault;
      } else {
        name = '';
        color = '#0F6B50';
        icon = 'credit-card';
        isDefault = false;
      }
    } else if (!open) {
      wasOpen = false;
    }
  });

  async function handleSubmit() {
    if (!name.trim()) {
      toasts.warning('Please enter a payment method name');
      return;
    }

    saving = true;
    try {
      if (editingMethod) {
        await api.paymentMethods.update(editingMethod.id, {
          name: name.trim(),
          color,
          icon,
          isDefault,
        });
        toasts.success('Payment method updated');
      } else {
        await api.paymentMethods.create({
          name: name.trim(),
          color,
          icon,
          isDefault,
        });
        toasts.success('Payment method added');
      }
      onSuccess();
      onclose();
    } catch (err: unknown) {
      toasts.error('Failed to save payment method', err instanceof Error ? err.message : '');
    } finally {
      saving = false;
    }
  }
</script>

<Modal
  {open}
  title={editingMethod ? 'Edit Payment Method' : 'Add Payment Method'}
  {onclose}
  size="sm"
>
  <form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }} class="pm-form">
    <div class="form-group">
      <label class="form-label" for="pm-name">Payment Method Name</label>
      <input
        id="pm-name"
        type="text"
        class="form-input"
        placeholder="e.g. Chase Visa, Cash, PayPal, Apple Pay"
        bind:value={name}
      />
    </div>

    <div class="form-group">
      <label class="form-label">Accent Color</label>
      <div class="color-palette">
        {#each PRESET_COLORS as c}
          <button
            type="button"
            class="color-dot"
            class:selected={color === c}
            style="background-color: {c}"
            onclick={() => color = c}
            aria-label="Color {c}"
          ></button>
        {/each}
      </div>
    </div>

    <div class="form-group checkbox-group">
      <label class="checkbox-label">
        <input type="checkbox" bind:checked={isDefault} />
        <span>Set as default payment method</span>
      </label>
    </div>

    <div class="modal-actions">
      <button type="button" class="btn btn-secondary" onclick={onclose}>Cancel</button>
      <button type="submit" class="btn btn-primary" disabled={saving}>
        {saving ? 'Saving...' : editingMethod ? 'Update' : 'Create'}
      </button>
    </div>
  </form>
</Modal>

<style>
  .pm-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .form-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .form-label {
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--text-secondary);
  }
  .form-input {
    width: 100%;
    padding: 10px 14px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border-strong);
    border-radius: 8px;
    color: var(--text-primary, var(--color-text-primary));
    font-size: 0.95rem;
  }
  .form-input:focus {
    outline: none;
    border-color: var(--accent-primary, var(--color-accent));
  }
  .color-palette {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .color-dot {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
    transition: transform 0.15s ease, border-color 0.15s ease;
  }
  .color-dot:hover {
    transform: scale(1.1);
  }
  .color-dot.selected {
    border-color: var(--color-bg-card);
    box-shadow: 0 0 0 2px var(--color-text-primary);
    transform: scale(1.1);
  }
  .checkbox-group {
    margin-top: 4px;
  }
  .checkbox-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.88rem;
    color: var(--text-secondary, var(--color-text-secondary));
    cursor: pointer;
  }
  .modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 12px;
  }
  .btn {
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 0.9rem;
    font-weight: 500;
    cursor: pointer;
    border: none;
  }
  .btn-secondary {
    background: var(--bg-tertiary, var(--color-border));
    color: var(--text-secondary, var(--color-text-secondary));
  }
  .btn-primary {
    background: var(--color-primary);
    color: var(--color-on-primary);
  }
</style>
