<script lang="ts">
  import { onMount } from 'svelte';
  import { flip } from 'svelte/animate';
  import { api } from '$lib/api/client';
  import { toasts, formatCurrency } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
  import AutomationRuleModal from '$lib/components/ui/AutomationRuleModal.svelte';
  import { TEMPLATES, describeRule, emptyRule, type Rule, type RuleDraft, type Lookups } from '$lib/automation';

  interface Suggestion {
    keyword: string; label: string; categoryId: string; categoryName: string | null; color: string | null;
    occurrences: number; consistent: number; uncategorized: number;
  }

  let rules = $state<Rule[]>([]);
  let lookups = $state<Lookups>({ categories: [], paymentMethods: [] });
  let suggestions = $state<Suggestion[]>([]);
  let loose = $state<{ label: string; n: number }[]>([]);
  let loading = $state(true);
  let applyingAll = $state(false);
  let busyRule = $state<string | null>(null);

  let modalOpen = $state(false);
  let editing = $state<Rule | null>(null);
  let prefill = $state<RuleDraft | null>(null);

  let deletingRuleId = $state<string | null>(null);
  let deletingRule = $state(false);

  async function loadData() {
    try {
      const [r, l, s] = await Promise.all([
        api.get<Rule[]>('/rules'),
        api.get<Lookups>('/rules/lookups'),
        api.get<{ suggestions: Suggestion[]; uncategorizedRepeats: { label: string; n: number }[] }>('/rules/suggestions').catch(() => ({ suggestions: [], uncategorizedRepeats: [] })),
      ]);
      rules = r; lookups = l; suggestions = s.suggestions; loose = s.uncategorizedRepeats;
    } catch (err: unknown) {
      toasts.error('Failed to load rules', err instanceof Error ? err.message : '');
    } finally {
      loading = false;
    }
  }
  onMount(loadData);

  function openNew(draft: RuleDraft | null = null) { editing = null; prefill = draft; modalOpen = true; }
  function openEdit(r: Rule) { editing = r; prefill = null; modalOpen = true; }
  function duplicate(r: Rule) {
    openNew({ name: `${r.name} (copy)`, matchMode: r.matchMode, conditions: JSON.parse(JSON.stringify(r.conditions)), actions: JSON.parse(JSON.stringify(r.actions)), overwrite: r.overwrite, stopProcessing: r.stopProcessing, isActive: true });
  }
  function fromSuggestion(s: Suggestion) {
    openNew({
      ...emptyRule(), name: s.label,
      conditions: [{ field: 'description', operator: 'contains', value: s.keyword }],
      actions: [{ type: 'set_category', value: s.categoryId }],
    });
  }
  function fromLoose(l: { label: string }) {
    const kw = l.label.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w && !/\d/.test(w)).slice(0, 3).join(' ');
    openNew({ ...emptyRule(), name: l.label, conditions: [{ field: 'description', operator: 'contains', value: kw }] });
  }

  async function toggle(r: Rule) {
    const next = !r.isActive;
    r.isActive = next;
    try { await api.put(`/rules/${r.id}`, { isActive: next }); }
    catch (err: unknown) { r.isActive = !next; toasts.error('Could not update rule', err instanceof Error ? err.message : ''); }
  }

  async function move(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= rules.length) return;
    const next = [...rules];
    [next[i], next[j]] = [next[j], next[i]];
    rules = next;
    try { await api.post('/rules/reorder', { ids: next.map((r) => r.id) }); }
    catch { toasts.error('Could not reorder rules'); loadData(); }
  }

  async function runOne(r: Rule) {
    busyRule = r.id;
    try {
      const res = await api.post<{ updatedCount: number }>(`/rules/${r.id}/apply`, {});
      toasts.success(`Ran “${r.name}”`, res.updatedCount ? `${res.updatedCount} transaction${res.updatedCount === 1 ? '' : 's'} updated` : 'Everything was already up to date');
      loadData();
    } catch (err: unknown) { toasts.error('Could not run rule', err instanceof Error ? err.message : ''); }
    finally { busyRule = null; }
  }

  async function runAll() {
    applyingAll = true;
    try {
      const res = await api.post<{ updatedCount: number; scanned: number }>('/rules/apply-all', {});
      toasts.success('Rules applied', `${res.updatedCount} of ${res.scanned} transactions updated`);
      loadData();
    } catch (err: unknown) { toasts.error('Could not apply rules', err instanceof Error ? err.message : ''); }
    finally { applyingAll = false; }
  }

  async function confirmDeleteRule() {
    if (!deletingRuleId) return;
    deletingRule = true;
    try {
      await api.delete(`/rules/${deletingRuleId}`);
      rules = rules.filter((r) => r.id !== deletingRuleId);
      toasts.success('Rule deleted');
      deletingRuleId = null;
    } catch (err: unknown) { toasts.error('Could not delete rule', err instanceof Error ? err.message : ''); }
    finally { deletingRule = false; }
  }

  let totalMatches = $derived(rules.reduce((s, r) => s + (r.matchCount ?? 0), 0));
  let activeCount = $derived(rules.filter((r) => r.isActive).length);

  function ago(iso: string | null) {
    if (!iso) return 'never';
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)}m ago`;
    if (s < 86400) return `${Math.round(s / 3600)}h ago`;
    return `${Math.round(s / 86400)}d ago`;
  }
</script>

<div class="page">
  <header class="page-header">
    <div class="page-title">
      <h1>Automations</h1>
      <p>If this, then that — rules that tidy up every transaction the moment it arrives.</p>
    </div>
    <div class="page-actions">
      {#if rules.length > 0}
        <button class="btn btn-secondary" onclick={runAll} disabled={applyingAll} aria-busy={applyingAll} title="Run every active rule over your existing transactions">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>
          Run all on past
        </button>
      {/if}
      <button class="btn btn-primary" onclick={() => openNew()}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
        New rule
      </button>
    </div>
  </header>

  {#if loading}
    <div style="padding:60px;display:flex;justify-content:center;"><LoadingSpinner size={28} /></div>
  {:else}
    {#if rules.length > 0}
      <section class="hero-card summary">
        <div>
          <div class="hero-label">Sorted automatically</div>
          <div class="hero-figure">{totalMatches.toLocaleString()}</div>
          <div class="hero-chip">{activeCount} of {rules.length} rules active</div>
        </div>
        <p class="sum-copy">Rules run top to bottom on every new transaction — typed in, imported, paid bills, auto-logged bills and anything the AI assistant adds. Later rules see what earlier ones changed.</p>
      </section>
    {/if}

    <!-- Suggestions from your data -->
    {#if suggestions.length > 0 || loose.length > 0}
      <section class="panel">
        <div class="panel-head">
          <div><h2>Suggested for you</h2><p class="sub">Payees you always file the same way, but no rule covers yet</p></div>
        </div>
        <div class="sugg-grid">
          {#each suggestions as s, i (s.label)}
            <button class="sugg" onclick={() => fromSuggestion(s)} style="animation-delay:{i * 50}ms">
              <span class="sg-top">
                <span class="sg-name truncate">{s.label}</span>
                <span class="sg-arrow">→</span>
                <span class="sg-cat"><span class="dot" style="background:{s.color ?? 'var(--color-text-muted)'}"></span>{s.categoryName}</span>
              </span>
              <span class="sg-sub">Seen {s.occurrences}×{s.uncategorized ? ` · ${s.uncategorized} still uncategorized` : ' · always filed here'}</span>
              <span class="sg-cta">Create rule</span>
            </button>
          {/each}
          {#each loose as l (l.label)}
            <button class="sugg loose" onclick={() => fromLoose(l)}>
              <span class="sg-top"><span class="sg-name truncate">{l.label}</span></span>
              <span class="sg-sub">{l.n} uncategorized transactions</span>
              <span class="sg-cta">Sort these</span>
            </button>
          {/each}
        </div>
      </section>
    {/if}

    <!-- Rules -->
    <section class="panel">
      <div class="panel-head">
        <div><h2>Your rules</h2><p class="sub">{rules.length ? 'Order matters: drag priority with the arrows' : 'Start from a template below or build your own'}</p></div>
      </div>

      {#if rules.length === 0}
        <div class="empty">
          <p>No rules yet. A rule looks like: <em>when the description contains “uber” and the amount is over $20, file it under Transport and tag #ride</em>.</p>
          <button class="btn btn-primary" onclick={() => openNew()}>Build your first rule</button>
        </div>
      {:else}
        <ol class="rules">
          {#each rules as r, i (r.id)}
            <li class="rule" class:off={!r.isActive} animate:flip={{ duration: 300 }}>
              <div class="order">
                <button class="ord-btn" onclick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="18 15 12 9 6 15"/></svg>
                </button>
                <span class="ord-n">{i + 1}</span>
                <button class="ord-btn" onclick={() => move(i, 1)} disabled={i === rules.length - 1} aria-label="Move down">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="6 9 12 15 18 9"/></svg>
                </button>
              </div>

              <div class="body min-w-0">
                <div class="top">
                  <span class="name">{r.name}</span>
                  {#if r.overwrite}<span class="flag">overrides</span>{/if}
                  {#if r.stopProcessing}<span class="flag">stops here</span>{/if}
                </div>
                <p class="desc">
                  {#each describeRule(r, lookups, (n) => formatCurrency(n)) as seg}
                    {#if seg.code}<code>{seg.t}</code>{:else if seg.tag}<span class="tg">{seg.t}</span>{:else if seg.strong}<strong>{seg.t}</strong>{:else}{seg.t}{/if}
                  {/each}
                </p>
                <div class="stats">Matched <strong>{(r.matchCount ?? 0).toLocaleString()}</strong>× · last {ago(r.lastMatchedAt)}</div>
              </div>

              <div class="side">
                <button type="button" class="toggle-switch" class:active={r.isActive} onclick={() => toggle(r)} role="switch" aria-checked={r.isActive} aria-label="{r.isActive ? 'Pause' : 'Enable'} {r.name}">
                  <span class="toggle-thumb"></span>
                </button>
                <div class="acts">
                  <button class="act" onclick={() => runOne(r)} disabled={busyRule === r.id} title="Run on past transactions" aria-label="Run on past transactions">
                    {#if busyRule === r.id}<LoadingSpinner size={14} color="currentColor" />{:else}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polygon points="6 4 20 12 6 20 6 4"/></svg>{/if}
                  </button>
                  <button class="act" onclick={() => openEdit(r)} title="Edit" aria-label="Edit rule">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                  </button>
                  <button class="act" onclick={() => duplicate(r)} title="Duplicate" aria-label="Duplicate rule">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  </button>
                  <button class="act danger" onclick={() => (deletingRuleId = r.id)} title="Delete" aria-label="Delete rule">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
                  </button>
                </div>
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    </section>

    <!-- Templates -->
    <section>
      <div class="sec-head"><h2>Start from a template</h2></div>
      <div class="tpl-grid">
        {#each TEMPLATES as t, i (t.id)}
          <button class="tpl" onclick={() => openNew(t.build(lookups))} style="animation-delay:{i * 40}ms">
            <span class="tpl-ic" aria-hidden="true">{t.icon}</span>
            <span class="tpl-title">{t.title}</span>
            <span class="tpl-blurb">{t.blurb}</span>
          </button>
        {/each}
      </div>
    </section>
  {/if}
</div>

<AutomationRuleModal open={modalOpen} rule={editing} {prefill} {lookups} onclose={() => (modalOpen = false)} onSuccess={loadData} />

<ConfirmModal
  open={deletingRuleId !== null}
  title="Delete rule"
  message="This rule will stop running. Transactions it already changed stay as they are."
  confirmText="Delete rule"
  loading={deletingRule}
  oncancel={() => (deletingRuleId = null)}
  onconfirm={confirmDeleteRule}
/>

<style>
  .sub { font-size: 0.857rem; color: var(--color-text-muted); font-weight: 500; margin-top: 2px; }
  .sec-head { margin-bottom: 12px; }
  .sec-head h2 { font-size: 1.286rem; font-weight: 800; letter-spacing: -0.025em; }

  .summary { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 40px; align-items: end; padding: 26px 32px; }
  .summary::after { width: 160px; height: 160px; right: -40px; bottom: -100px; }
  .summary::before { right: -120px; top: -160px; }
  .sum-copy { color: rgba(255, 255, 255, 0.75); font-weight: 500; max-width: 52ch; position: relative; }

  /* Suggestions */
  .sugg-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px; }
  .sugg {
    text-align: left; display: flex; flex-direction: column; gap: 4px;
    padding: 14px 16px; border-radius: 20px; background: var(--color-bg-elevated);
    animation: fadeIn 0.35s var(--ease-out) both;
    transition: transform 0.2s var(--ease-spring), box-shadow 0.2s ease, background-color 0.2s ease;
  }
  .sugg:hover { transform: translateY(-2px); background: var(--color-bg-card); box-shadow: var(--shadow); }
  .sg-top { display: flex; align-items: center; gap: 8px; min-width: 0; font-weight: 800; }
  .sg-name { min-width: 0; }
  .sg-arrow { color: var(--color-text-muted); }
  .sg-cat { display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0; color: var(--color-accent); }
  .dot { width: 8px; height: 8px; border-radius: 50%; display: inline-block; }
  .sg-sub { font-size: 0.821rem; color: var(--color-text-muted); font-weight: 600; }
  .sg-cta { margin-top: 6px; font-size: 0.857rem; font-weight: 800; color: var(--color-accent); }
  .sugg.loose .sg-cta { color: var(--color-warning); }

  /* Rule list */
  .empty { display: flex; flex-direction: column; align-items: flex-start; gap: 14px; }
  .empty p { color: var(--color-text-secondary); font-weight: 500; max-width: 60ch; }
  .rules { list-style: none; display: flex; flex-direction: column; gap: 10px; }
  .rule {
    display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: 14px; align-items: center;
    padding: 14px 16px 14px 10px; border-radius: 22px; background: var(--color-bg-elevated);
    transition: opacity 0.25s ease, background-color 0.2s ease, box-shadow 0.2s ease;
  }
  .rule:hover { background: var(--color-bg-card); box-shadow: var(--shadow); }
  .rule.off .body { opacity: 0.5; }
  .order { display: flex; flex-direction: column; align-items: center; gap: 2px; }
  .ord-btn { width: 24px; height: 22px; border-radius: 8px; display: flex; align-items: center; justify-content: center; color: var(--color-text-muted); opacity: 0; transition: opacity 0.15s ease, background-color 0.15s ease; }
  .rule:hover .ord-btn:not(:disabled) { opacity: 1; }
  .ord-btn:hover:not(:disabled) { background: var(--color-bg-active); color: var(--color-text-primary); }
  .ord-btn:disabled { cursor: default; }
  .ord-n { font-size: 0.786rem; font-weight: 800; color: var(--color-text-muted); font-variant-numeric: tabular-nums; }
  .top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .name { font-weight: 800; font-size: 1rem; }
  .flag { font-size: 0.714rem; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: var(--color-warning-subtle); color: var(--color-warning); }
  .desc { margin-top: 4px; color: var(--color-text-secondary); font-weight: 500; line-height: 1.7; font-size: 0.929rem; }
  .desc strong { color: var(--color-text-primary); font-weight: 800; }
  .desc code { font-family: var(--font-mono); font-size: 0.821rem; padding: 2px 8px; border-radius: 999px; background: var(--color-accent-subtle); color: var(--color-accent); }
  .desc .tg { color: var(--color-expense); font-weight: 800; }
  .stats { margin-top: 4px; font-size: 0.786rem; color: var(--color-text-muted); font-weight: 600; }
  .stats strong { color: var(--color-text-secondary); }
  .side { display: flex; flex-direction: column; align-items: flex-end; gap: 10px; }
  .acts { display: flex; gap: 2px; opacity: 0; transform: translateX(4px); transition: opacity 0.15s ease, transform 0.2s var(--ease-out); }
  .rule:hover .acts, .rule:focus-within .acts { opacity: 1; transform: none; }
  .act { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--color-text-muted); transition: background-color 0.15s ease, color 0.15s ease; }
  .act:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .act.danger:hover { background: var(--color-expense-subtle); color: var(--color-expense); }

  .toggle-switch { width: 40px; height: 24px; border-radius: 999px; background: var(--color-bg-active); position: relative; padding: 0; transition: background-color 0.22s ease; flex-shrink: 0; }
  .toggle-switch.active { background: var(--color-accent); }
  .toggle-thumb { width: 20px; height: 20px; border-radius: 50%; background: #fff; position: absolute; top: 2px; left: 2px; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25); transition: transform 0.3s var(--ease-spring), width 0.15s ease; }
  .toggle-switch:active .toggle-thumb { width: 24px; }
  .toggle-switch.active .toggle-thumb { transform: translateX(16px); }
  .toggle-switch.active:active .toggle-thumb { transform: translateX(12px); }

  /* Templates */
  .tpl-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
  .tpl {
    text-align: left; display: flex; flex-direction: column; gap: 4px;
    padding: 18px; border-radius: 22px; background: var(--color-bg-card); box-shadow: var(--shadow-xs);
    animation: fadeIn 0.35s var(--ease-out) both;
    transition: transform 0.2s var(--ease-spring), box-shadow 0.2s ease;
  }
  .tpl:hover { transform: translateY(-3px); box-shadow: var(--shadow); }
  .tpl:hover .tpl-ic { transform: rotate(-10deg) scale(1.1); }
  .tpl-ic { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--color-bg-elevated); font-size: 1.2rem; margin-bottom: 6px; transition: transform 0.25s var(--ease-spring); }
  .tpl-title { font-weight: 800; }
  .tpl-blurb { font-size: 0.857rem; color: var(--color-text-muted); font-weight: 500; line-height: 1.45; }

  @media (max-width: 768px) {
    .summary { grid-template-columns: 1fr; gap: 12px; padding: 22px; }
    .rule { grid-template-columns: minmax(0, 1fr) auto; padding: 14px; }
    .order { display: none; }
    .acts { opacity: 1; transform: none; }
  }
</style>
