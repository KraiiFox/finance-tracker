<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import Modal from '$lib/components/ui/Modal.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';

  interface Rule {
    id: string;
    name: string;
    matchKeyword: string;
    categoryId: string | null;
    categoryName: string | null;
    autoTags: string[];
    isActive: boolean;
    createdAt: string;
  }

  let rules = $state<Rule[]>([]);
  let categoriesList = $state<Array<{ id: string; name: string }>>([]);
  let loading = $state(true);

  // Modal
  let showModal = $state(false);
  let ruleName = $state('');
  let matchKeyword = $state('');
  let selectedCategoryId = $state('');
  let ruleTags = $state('');
  let savingRule = $state(false);

  // Delete Confirmation Modal
  let deletingRuleId = $state<string | null>(null);
  let deletingRule = $state(false);

  async function loadData() {
    loading = true;
    try {
      const [r, c] = await Promise.all([
        api.get<Rule[]>('/rules'),
        api.categories.list(),
      ]);
      rules = r;
      categoriesList = c;
    } catch (err: unknown) {
      toasts.error(err instanceof Error ? err.message : 'Failed to load rules');
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    loadData();
  });

  async function createRule() {
    if (!ruleName || !matchKeyword) {
      toasts.error('Please enter a rule name and keyword');
      return;
    }
    savingRule = true;
    try {
      const tags = ruleTags.split(',').map(t => t.trim()).filter(Boolean);
      await api.post('/rules', {
        name: ruleName,
        matchKeyword,
        categoryId: selectedCategoryId || null,
        autoTags: tags,
      });
      toasts.success(`Rule "${ruleName}" created`);
      showModal = false;
      ruleName = '';
      matchKeyword = '';
      selectedCategoryId = '';
      ruleTags = '';
      await loadData();
    } catch (err: unknown) {
      toasts.error(err instanceof Error ? err.message : 'Failed to create rule');
    } finally {
      savingRule = false;
    }
  }

  async function confirmDeleteRule() {
    if (!deletingRuleId) return;
    deletingRule = true;
    try {
      await api.delete(`/rules/${deletingRuleId}`);
      toasts.success('Rule deleted');
      deletingRuleId = null;
      await loadData();
    } catch (err: unknown) {
      toasts.error(err instanceof Error ? err.message : 'Failed to delete rule');
    } finally {
      deletingRule = false;
    }
  }
</script>

<svelte:head>
  <title>Automations & Rules — Finance Tracker</title>
</svelte:head>

<div class="page">
  <div class="page-header">
    <div>
      <h1 class="page-title">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-accent"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
        Automations & Rules
      </h1>
      <p class="text-muted text-sm">Automatically assign categories and tags when new transactions match keyword patterns.</p>
    </div>
    <button class="btn btn-primary" onclick={() => (showModal = true)}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
      Create Auto-Rule
    </button>
  </div>

  {#if loading}
    <div style="padding:60px;text-align:center;"><LoadingSpinner label="Loading automation rules..." /></div>
  {:else}
    <div class="card p-5">
      {#if rules.length > 0}
        <div class="table-wrapper">
          <table>
            <thead>
              <tr>
                <th>Rule Name</th>
                <th>Keyword Match</th>
                <th>Auto Category</th>
                <th>Auto Tags</th>
                <th style="width:80px;text-align:right;">Action</th>
              </tr>
            </thead>
            <tbody>
              {#each rules as rule}
                <tr>
                  <td class="font-semibold text-sm">{rule.name}</td>
                  <td><code style="background:rgba(99,102,241,0.15);padding:2px 8px;border-radius:4px;color:var(--color-accent);">"{rule.matchKeyword}"</code></td>
                  <td>{rule.categoryName ?? '—'}</td>
                  <td>
                    {#each rule.autoTags as tag}
                      <span class="badge badge-default text-xs" style="margin-right:4px;">{tag}</span>
                    {/each}
                  </td>
                  <td style="text-align:right;">
                    <button class="btn btn-ghost btn-icon-sm" onclick={() => deletingRuleId = rule.id} title="Delete Rule">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                    </button>
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {:else}
        <div class="empty-state text-sm text-muted" style="padding:48px 0;text-align:center;">
          No automation rules configured yet. Click <strong>Create Auto-Rule</strong> above or ask the AI Assistant (e.g. <em>"Create an auto rule for Starbucks"</em>).
        </div>
      {/if}
    </div>
  {/if}
</div>

<!-- Modal: Create Rule -->
<Modal open={showModal} title="Create Automation Rule" onclose={() => (showModal = false)}>
  <form onsubmit={(e) => { e.preventDefault(); createRule(); }} class="flex-col gap-4">
    <div>
      <label class="label" for="ruleNameInput">Rule Name</label>
      <input id="ruleNameInput" class="input" placeholder="e.g. Coffee Shops" bind:value={ruleName} required />
    </div>

    <div>
      <label class="label" for="keywordInput">Matching Keyword (in Description)</label>
      <input id="keywordInput" class="input" placeholder="e.g. Starbucks" bind:value={matchKeyword} required />
    </div>

    <div>
      <label class="label" for="catSelect">Auto Assign Category</label>
      <select id="catSelect" class="input" bind:value={selectedCategoryId}>
        <option value="">None</option>
        {#each categoriesList as cat}
          <option value={cat.id}>{cat.name}</option>
        {/each}
      </select>
    </div>

    <div>
      <label class="label" for="tagsInput">Auto Apply Tags (comma separated)</label>
      <input id="tagsInput" class="input" placeholder="e.g. #Daily, #Coffee" bind:value={ruleTags} />
    </div>

    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
      <button type="button" class="btn btn-secondary" onclick={() => (showModal = false)}>Cancel</button>
      <button type="submit" class="btn btn-primary" disabled={savingRule}>
        {savingRule ? 'Saving...' : 'Save Rule'}
      </button>
    </div>
  </form>
</Modal>

<!-- Modal: Delete Confirmation -->
<ConfirmModal
  open={deletingRuleId !== null}
  title="Delete Automation Rule"
  message="Are you sure you want to delete this automation rule?"
  confirmText="Delete Rule"
  loading={deletingRule}
  oncancel={() => deletingRuleId = null}
  onconfirm={confirmDeleteRule}
/>
