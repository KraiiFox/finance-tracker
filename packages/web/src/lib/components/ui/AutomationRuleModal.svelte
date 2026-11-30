<script lang="ts">
  import { onMount } from 'svelte';
  import Modal from './Modal.svelte';
  import LoadingSpinner from './LoadingSpinner.svelte';
  import TagInput from './TagInput.svelte';
  import { api } from '$lib/api/client';
  import type { Category } from '$lib/api/client';
  import { toasts } from '$lib/stores';

  interface Props {
    open: boolean;
    onclose: () => void;
    onSuccess?: () => void;
  }

  let { open, onclose, onSuccess }: Props = $props();

  let ruleName = $state('');
  let matchKeyword = $state('');
  let categoryId = $state('');
  let tags = $state<string[]>([]);
  let saving = $state(false);
  let categories = $state<Category[]>([]);

  async function fetchCategories() {
    if (categories.length > 0) return;
    try {
      categories = await api.categories.list();
    } catch {
      // fallback
    }
  }

  $effect(() => {
    if (open) {
      fetchCategories();
      ruleName = '';
      matchKeyword = '';
      categoryId = '';
      tags = [];
    }
  });

  async function handleSubmit() {
    if (!ruleName.trim() || !matchKeyword.trim()) {
      toasts.warning('Please enter rule name and matching keyword');
      return;
    }

    saving = true;
    try {
      await api.post('/rules', {
        name: ruleName.trim(),
        matchKeyword: matchKeyword.trim(),
        categoryId: categoryId || null,
        autoTags: tags,
      });

      toasts.success('Automation rule created successfully');
      onSuccess?.();
      onclose();
    } catch (err: unknown) {
      toasts.error('Failed to save rule', err instanceof Error ? err.message : '');
    } finally {
      saving = false;
    }
  }
</script>

<Modal
  {open}
  title="Create Automation Rule"
  {onclose}
  size="md"
>
  <div class="rule-modal-container">
    <!-- Rule Visual Flow Banner -->
    <div class="rule-flow-card">
      <div class="flow-step">
        <span class="flow-badge if">IF</span>
        <span class="flow-text">Transaction description matches <strong>"{matchKeyword || 'keyword'}"</strong></span>
      </div>
      <div class="flow-arrow">↓</div>
      <div class="flow-step">
        <span class="flow-badge then">THEN</span>
        <span class="flow-text">
          Auto-assign category & tags
        </span>
      </div>
    </div>

    <div class="form-grid">
      <div class="form-group">
        <label class="form-label" for="arm-name">Rule Name</label>
        <input
          id="arm-name"
          type="text"
          class="form-input"
          placeholder="e.g. Coffee Shops, Grocery Stores, Uber Trips"
          bind:value={ruleName}
        />
      </div>

      <div class="form-group">
        <label class="form-label" for="arm-keyword">Matching Keyword (case insensitive)</label>
        <input
          id="arm-keyword"
          type="text"
          class="form-input font-mono"
          placeholder="e.g. Starbucks, Target, Netflix, Shell"
          bind:value={matchKeyword}
        />
      </div>

      <div class="form-grid-2">
        <div class="form-group">
          <label class="form-label" for="arm-category">Auto Category</label>
          <select id="arm-category" class="form-input" bind:value={categoryId}>
            <option value="">No Category</option>
            {#each categories as cat}
              <option value={cat.id}>{cat.name}</option>
            {/each}
          </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="arm-tags">Auto Apply Tags</label>
          <TagInput bind:tags id="arm-tags" placeholder="Add tag..." />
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
        disabled={saving || !ruleName.trim() || !matchKeyword.trim()}
      >
        {#if saving}
          <LoadingSpinner size={16} color="currentColor" />
        {:else}
          Save Automation Rule
        {/if}
      </button>
    </div>
  </div>
</Modal>

<style>
  .rule-modal-container {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .rule-flow-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px 16px;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .flow-step {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .flow-badge {
    font-size: 0.688rem;
    font-weight: 800;
    padding: 3px 8px;
    border-radius: 6px;
    letter-spacing: 0.5px;
  }

  .flow-badge.if {
    background: color-mix(in srgb, var(--color-warning) 20%, transparent);
    color: var(--color-warning);
    border: 1px solid color-mix(in srgb, var(--color-warning) 30%, transparent);
  }

  .flow-badge.then {
    background: color-mix(in srgb, var(--color-accent) 20%, transparent);
    color: var(--color-accent);
    border: 1px solid color-mix(in srgb, var(--color-accent) 30%, transparent);
  }

  .flow-text {
    font-size: 0.84rem;
    color: var(--color-text-secondary);
  }

  .flow-arrow {
    font-size: 0.75rem;
    color: var(--color-text-muted);
    padding-left: 14px;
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
