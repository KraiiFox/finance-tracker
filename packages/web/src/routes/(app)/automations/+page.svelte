<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
  import AutomationRuleModal from '$lib/components/ui/AutomationRuleModal.svelte';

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
  let applyingRetroactively = $state(false);

  // Modal
  let showModal = $state(false);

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
      toasts.error(err instanceof Error ? err.message : 'Failed to load automation rules');
    } finally {
      loading = false;
    }
  }

  async function toggleRuleActive(rule: Rule) {
    const updatedStatus = !rule.isActive;
    try {
      await api.put(`/rules/${rule.id}`, { isActive: updatedStatus });
      rule.isActive = updatedStatus;
      toasts.success(`Rule "${rule.name}" ${updatedStatus ? 'enabled' : 'disabled'}`);
    } catch (err: unknown) {
      toasts.error('Failed to update rule status', err instanceof Error ? err.message : '');
    }
  }

  async function runRulesRetroactively() {
    applyingRetroactively = true;
    try {
      const res = await api.post<{ updatedCount: number; matchedRulesCount: number }>('/rules/apply-all', {});
      toasts.success(
        'Rules applied to past transactions!',
        `Updated ${res.updatedCount} transaction(s) across ${res.matchedRulesCount} rule match(es).`
      );
      await loadData();
    } catch (err: unknown) {
      toasts.error('Failed to execute rules retroactively', err instanceof Error ? err.message : '');
    } finally {
      applyingRetroactively = false;
    }
  }

  async function confirmDeleteRule() {
    if (!deletingRuleId) return;
    deletingRule = true;
    try {
      await api.delete(`/rules/${deletingRuleId}`);
      toasts.success('Automation rule deleted');
      deletingRuleId = null;
      await loadData();
    } catch (err: unknown) {
      toasts.error(err instanceof Error ? err.message : 'Failed to delete rule');
    } finally {
      deletingRule = false;
    }
  }

  onMount(() => {
    loadData();
  });
</script>

<div class="page">
  <div class="page-header">
    <div>
      <h1 class="page-title">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="text-accent"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
        Automations & Rules
      </h1>
      <p class="text-muted text-sm">Automatically assign categories and tags when new transactions match keyword patterns.</p>
    </div>
    <div class="page-actions">
      {#if rules.length > 0}
        <button
          type="button"
          class="btn btn-secondary"
          disabled={applyingRetroactively}
          onclick={runRulesRetroactively}
          title="Evaluate rules retroactively on all existing past transactions"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6"/><path d="M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
          {applyingRetroactively ? 'Applying Rules...' : 'Run Rules on Past Txns'}
        </button>
      {/if}
      <button type="button" class="btn btn-primary" onclick={() => (showModal = true)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        Create Auto-Rule
      </button>
    </div>
  </div>

  {#if loading}
    <div style="padding:60px;text-align:center;"><LoadingSpinner label="Loading automation rules..." /></div>
  {:else}
    <div class="card p-5">
      {#if rules.length > 0}
        <div class="table-wrapper">
          <table class="table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Rule Name</th>
                <th>Keyword Match</th>
                <th>Auto Category</th>
                <th>Auto Tags</th>
                <th style="width:80px;text-align:right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              {#each rules as rule}
                <tr class:opacity-50={!rule.isActive}>
                  <td>
                    <button
                      type="button"
                      class="toggle-switch"
                      class:active={rule.isActive}
                      onclick={() => toggleRuleActive(rule)}
                      role="switch"
                      aria-checked={rule.isActive}
                      title={rule.isActive ? 'Rule Active (Click to disable)' : 'Rule Inactive (Click to enable)'}
                    >
                      <span class="toggle-thumb"></span>
                    </button>
                  </td>
                  <td class="font-semibold text-sm">{rule.name}</td>
                  <td>
                    <code class="keyword-code">"{rule.matchKeyword}"</code>
                  </td>
                  <td>
                    {#if rule.categoryName}
                      <span class="badge badge-accent">{rule.categoryName}</span>
                    {:else}
                      <span class="text-muted text-xs">—</span>
                    {/if}
                  </td>
                  <td>
                    {#if rule.autoTags && rule.autoTags.length > 0}
                      <div class="flex gap-1 flex-wrap">
                        {#each rule.autoTags as tag}
                          <span class="badge badge-default text-xs">#{tag}</span>
                        {/each}
                      </div>
                    {:else}
                      <span class="text-muted text-xs">—</span>
                    {/if}
                  </td>
                  <td style="text-align:right;">
                    <button type="button" class="btn btn-ghost btn-icon-sm text-expense" onclick={() => deletingRuleId = rule.id} title="Delete Rule">
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>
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
<AutomationRuleModal
  open={showModal}
  onclose={() => (showModal = false)}
  onSuccess={loadData}
/>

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

<style>
  .keyword-code {
    background: rgba(99, 102, 241, 0.12);
    border: 1px solid rgba(99, 102, 241, 0.25);
    padding: 2px 8px;
    border-radius: 6px;
    color: var(--color-accent);
    font-family: monospace;
    font-size: 0.85rem;
  }

  .opacity-50 {
    opacity: 0.55;
  }

  /* Toggle Switch */
  .toggle-switch {
    width: 38px;
    height: 22px;
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.12);
    border: 1px solid var(--color-border);
    position: relative;
    cursor: pointer;
    padding: 0;
    transition: background 0.2s ease, border-color 0.2s ease;
    display: inline-flex;
    align-items: center;
    vertical-align: middle;
  }

  .toggle-switch:hover {
    border-color: rgba(99, 102, 241, 0.4);
  }

  .toggle-switch.active {
    background: var(--color-accent);
    border-color: var(--color-accent);
  }

  .toggle-thumb {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #ffffff;
    position: absolute;
    left: 2px;
    transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  }

  .toggle-switch.active .toggle-thumb {
    transform: translateX(16px);
  }
</style>
