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
  <header class="page-header">
    <div class="page-title">
      <h1>Automations</h1>
      <p>Rules that categorise and tag new transactions the moment they match.</p>
    </div>
    <div class="page-actions">
      {#if rules.length > 0}
        <button
          type="button"
          class="btn btn-secondary"
          disabled={applyingRetroactively}
          aria-busy={applyingRetroactively}
          onclick={runRulesRetroactively}
          title="Evaluate rules retroactively on all existing past transactions"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
          {applyingRetroactively ? 'Applying…' : 'Run on past transactions'}
        </button>
      {/if}
      <button type="button" class="btn btn-primary" onclick={() => (showModal = true)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        New rule
      </button>
    </div>
  </header>

  {#if loading}
    <div style="padding:60px;text-align:center;"><LoadingSpinner label="Loading automation rules..." /></div>
  {:else if rules.length === 0}
    <div class="empty-state">
      <div style="font-weight:600;color:var(--color-text-primary);font-size:1.071rem;">No rules yet</div>
      <p>Create a rule like “when the description contains <em>Starbucks</em>, file it under Food &amp; Dining”. You can also ask the AI Assistant to make one.</p>
      <button class="btn btn-primary" onclick={() => (showModal = true)}>Create your first rule</button>
    </div>
  {:else}
    <section class="panel">
      <div class="list-head">
        <h2>{rules.length} {rules.length === 1 ? 'rule' : 'rules'}</h2>
        <span class="muted">{rules.filter((r) => r.isActive).length} active</span>
      </div>
      <ol class="rules">
        {#each rules as rule, i (rule.id)}
          <li class="rule" class:off={!rule.isActive} style="animation-delay:{i * 35}ms">
            <button
              type="button"
              class="toggle-switch"
              class:active={rule.isActive}
              onclick={() => toggleRuleActive(rule)}
              role="switch"
              aria-checked={rule.isActive}
              aria-label="{rule.isActive ? 'Disable' : 'Enable'} rule {rule.name}"
              title={rule.isActive ? 'Rule active — click to pause' : 'Rule paused — click to enable'}
            >
              <span class="toggle-thumb"></span>
            </button>
            <div class="rule-body min-w-0">
              <div class="rule-name">{rule.name}</div>
              <p class="rule-sentence">
                When the description contains <code class="kw">{rule.matchKeyword}</code>
                {#if rule.categoryName}
                  , file it under <strong>{rule.categoryName}</strong>
                {/if}
                {#if rule.autoTags && rule.autoTags.length > 0}
                  {rule.categoryName ? ' and' : ','} tag it
                  {#each rule.autoTags as tag, ti}<span class="tag">#{tag}</span>{ti < rule.autoTags.length - 1 ? ' ' : ''}{/each}
                {/if}.
              </p>
            </div>
            <button type="button" class="icon-act danger" onclick={() => deletingRuleId = rule.id} title="Delete rule" aria-label="Delete rule">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
            </button>
          </li>
        {/each}
      </ol>
    </section>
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
  .list-head { display: flex; align-items: baseline; justify-content: space-between; padding-bottom: 4px; }
  .list-head h2 { font-size: 1.286rem; font-weight: 800; letter-spacing: -0.025em; }
  .muted { font-size: 0.821rem; color: var(--color-text-muted); }

  .rules { list-style: none; isolation: isolate; }
  .rules { margin-top: 4px; }
  .rule {
    position: relative;
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) 32px;
    gap: 16px;
    align-items: start;
    padding: 16px 0;
    border-bottom: 1px solid var(--color-border-subtle);
    animation: fadeIn 0.3s var(--ease-out) both;
    transition: opacity 0.25s ease;
  }
  .rule::before { content: ''; position: absolute; inset: 0 -12px; border-radius: 18px; background: var(--color-bg-hover); opacity: 0; transition: opacity 0.15s ease; z-index: -1; }
  .rule:hover::before { opacity: 1; }
  .rule.off .rule-body { opacity: 0.5; }
  .rule-name { font-weight: 800; font-size: 1rem; }
  .rule-sentence { margin-top: 4px; font-size: 0.929rem; color: var(--color-text-secondary); line-height: 1.7; }
  .rule-sentence strong { color: var(--color-text-primary); font-weight: 600; }
  .kw {
    font-family: var(--font-mono);
    font-size: 0.857rem;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--color-accent-subtle);
    color: var(--color-accent);
  }
  .tag { color: var(--color-accent); font-weight: 500; }

  .icon-act { width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; color: var(--color-text-muted); opacity: 0; transition: opacity 0.15s ease, background-color var(--transition-fast), color var(--transition-fast); }
  .rule:hover .icon-act, .rule:focus-within .icon-act { opacity: 1; }
  .icon-act.danger:hover { background: var(--color-expense-subtle); color: var(--color-expense); }

  .toggle-switch {
    margin-top: 2px;
    width: 40px;
    height: 24px;
    border-radius: 999px;
    background: var(--color-bg-active);
    border: 0;
    position: relative;
    padding: 0;
    transition: background-color 0.22s ease, border-color 0.22s ease;
  }
  .toggle-switch.active { background: var(--color-accent); border-color: var(--color-accent); }
  .toggle-thumb {
    width: 20px; height: 20px;
    border-radius: 50%;
    background: #fff;
    position: absolute;
    top: 2px; left: 2px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
    transition: transform 0.3s var(--ease-spring), width 0.15s ease;
  }
  .toggle-switch:active .toggle-thumb { width: 24px; }
  .toggle-switch.active .toggle-thumb { transform: translateX(16px); }
  .rule:last-child { border-bottom: 0; }
  .toggle-switch.active:active .toggle-thumb { transform: translateX(12px); }
  @media (max-width: 768px) { .icon-act { opacity: 1; } }
</style>
