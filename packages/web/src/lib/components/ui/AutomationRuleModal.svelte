<script lang="ts">
  import Modal from './Modal.svelte';
  import TagInput from './TagInput.svelte';
  import { api } from '$lib/api/client';
  import { toasts, formatCurrency } from '$lib/stores';
  import {
    FIELDS, OP_LABELS, ACTIONS, WEEKDAYS, NO_VALUE_OPS, fieldDef, defaultCondition, defaultAction, emptyRule,
    describeRule, toPayload, ruleProblems,
    type Rule, type RuleDraft, type Lookups, type Condition, type ConditionField, type ActionType,
  } from '$lib/automation';

  interface Props {
    open: boolean;
    onclose: () => void;
    onSuccess?: () => void;
    rule?: Rule | null;          // edit an existing rule
    prefill?: RuleDraft | null;  // start from a template / suggestion
    lookups: Lookups;
  }
  let { open, onclose, onSuccess, rule = null, prefill = null, lookups }: Props = $props();

  let draft = $state<RuleDraft>(emptyRule());
  let saving = $state(false);
  let preview = $state<null | { total: number; matches: number; changes: number; sample: { id: string; date: string; description: string; amount: number; type: string; before: { categoryId: string | null; tags: string[]; description: string }; after: { categoryId: string | null; tags: string[]; description: string }; changes: boolean }[] }>(null);
  let previewing = $state(false);

  // Reset whenever the dialog opens
  $effect(() => {
    if (!open) return;
    const src = rule ?? prefill;
    draft = src
      ? JSON.parse(JSON.stringify({ name: src.name, matchMode: src.matchMode, conditions: src.conditions, actions: src.actions, overwrite: src.overwrite, stopProcessing: src.stopProcessing, isActive: src.isActive }))
      : emptyRule();
    preview = null;
  });

  let problems = $derived(ruleProblems(draft));
  let sentence = $derived(describeRule(draft, lookups, (n) => formatCurrency(n)));

  // Live preview against history (debounced)
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reqId = 0;
  $effect(() => {
    if (!open) return;
    const payload = JSON.stringify(toPayload(draft));
    const ok = problems.filter((p) => !p.startsWith('Complete')).length === 0 && draft.conditions.length > 0;
    clearTimeout(timer);
    if (!ok) { preview = null; return; }
    previewing = true;
    timer = setTimeout(async () => {
      const id = ++reqId;
      try {
        const body = JSON.parse(payload);
        if (body.actions.length === 0) body.actions = [{ type: 'notify_webhook' }];
        const res = await api.post<typeof preview>('/rules/preview', body);
        if (id === reqId) preview = res;
      } catch { if (id === reqId) preview = null; }
      finally { if (id === reqId) previewing = false; }
    }, 380);
  });

  // ── Editing helpers ───────────────────────────────────────────
  function setField(i: number, field: ConditionField) { draft.conditions[i] = defaultCondition(field); }
  function setOp(i: number, op: Condition['operator']) {
    const c = draft.conditions[i];
    c.operator = op;
    if ((op === 'contains_any' || op === 'is_any') && !c.values) c.values = c.value ? [String(c.value)] : [];
  }
  function addCondition() { draft.conditions.push(defaultCondition(draft.conditions.length === 0 ? 'description' : 'amount')); }
  function removeCondition(i: number) { draft.conditions.splice(i, 1); }
  function setActionType(i: number, t: ActionType) { draft.actions[i] = defaultAction(t); }
  function addAction() {
    const used = new Set(draft.actions.map((a) => a.type));
    const next = (['set_category', 'add_tags', 'set_payment_method', 'rename', 'append_note', 'set_type', 'remove_tags', 'notify_webhook'] as ActionType[]).find((t) => !used.has(t)) ?? 'add_tags';
    draft.actions.push(defaultAction(next));
  }
  function removeAction(i: number) { draft.actions.splice(i, 1); }
  function toggleWeekday(i: number, d: number) {
    const c = draft.conditions[i];
    const vs = new Set((c.values ?? []).map(Number));
    vs.has(d) ? vs.delete(d) : vs.add(d);
    c.values = [...vs].sort();
  }
  function toggleRef(i: number, id: string) {
    const c = draft.conditions[i];
    const vs = new Set((c.values ?? []).map(String));
    vs.has(id) ? vs.delete(id) : vs.add(id);
    c.values = [...vs];
  }
  const strList = (c: Condition) => (c.values ?? []).map(String);
  const numOrNull = (v: string) => (v === '' ? null : Number(v));

  async function save(applyToPast: boolean) {
    if (!draft.name.trim()) draft.name = autoName();
    if (problems.length) { toasts.error('Rule is incomplete', problems[0]); return; }
    saving = true;
    try {
      const body = toPayload(draft);
      const saved = rule
        ? await api.put<Rule>(`/rules/${rule.id}`, body)
        : await api.post<Rule>('/rules', body);
      if (applyToPast) {
        const r = await api.post<{ updatedCount: number }>(`/rules/${saved.id}/apply`, {});
        toasts.success(rule ? 'Rule updated' : 'Rule created', `${r.updatedCount} past transaction${r.updatedCount === 1 ? '' : 's'} updated`);
      } else {
        toasts.success(rule ? 'Rule updated' : 'Rule created', 'It will run on new transactions');
      }
      onSuccess?.();
      onclose();
    } catch (err: unknown) {
      toasts.error('Could not save rule', err instanceof Error ? err.message : '');
    } finally {
      saving = false;
    }
  }

  function autoName() {
    const c = draft.conditions[0];
    if (c && typeof c.value === 'string' && c.value) return c.value.slice(0, 40);
    if (c?.values?.length) return String(c.values[0]).slice(0, 40);
    return 'New rule';
  }

  const catName = (id: string | null) => lookups.categories.find((c) => c.id === id)?.name ?? null;
  const fmtDate = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: '2-digit' });
</script>

<Modal {open} title={rule ? 'Edit rule' : 'New rule'} {onclose} size="lg">
  <div class="builder">
    <!-- Sentence -->
    <div class="sentence" aria-live="polite">
      <span class="s-label">This rule says</span>
      <p>
        {#each sentence as seg}
          {#if seg.code}<code>{seg.t}</code>{:else if seg.tag}<span class="tg">{seg.t}</span>{:else if seg.strong}<strong>{seg.t}</strong>{:else}{seg.t}{/if}
        {/each}
      </p>
    </div>

    <div class="form-group">
      <label class="form-label" for="rb-name">Name</label>
      <input id="rb-name" class="form-input" placeholder="e.g. Coffee habit" bind:value={draft.name} maxlength="100" />
    </div>

    <!-- WHEN -->
    <section class="block">
      <div class="block-head">
        <span class="step">If</span>
        <div class="mode">
          <button type="button" class:on={draft.matchMode === 'all'} onclick={() => (draft.matchMode = 'all')}>all</button>
          <button type="button" class:on={draft.matchMode === 'any'} onclick={() => (draft.matchMode = 'any')}>any</button>
        </div>
        <span class="muted">of these are true</span>
      </div>

      <div class="rows">
        {#each draft.conditions as c, i (i)}
          {@const f = fieldDef(c.field)}
          <div class="row">
            <select class="form-input sel" value={c.field} onchange={(e) => setField(i, (e.target as HTMLSelectElement).value as ConditionField)} aria-label="Field">
              {#each FIELDS as fd}<option value={fd.key}>{fd.label}</option>{/each}
            </select>
            <select class="form-input sel" value={c.operator} onchange={(e) => setOp(i, (e.target as HTMLSelectElement).value as Condition['operator'])} aria-label="Operator">
              {#each f.ops as op}<option value={op}>{f.kind === 'tags' && op !== 'is_empty' ? `${OP_LABELS[op]}` : OP_LABELS[op]}</option>{/each}
            </select>

            <div class="val">
              {#if NO_VALUE_OPS.includes(c.operator) || (f.kind === 'tags' && c.operator === 'is_empty')}
                <span class="muted small">—</span>
              {:else if f.kind === 'text' && c.operator === 'contains_any'}
                <TagInput tags={strList(c)} onchange={(t: string[]) => (c.values = t)} placeholder="Type and press Enter" />
              {:else if f.kind === 'text'}
                <input class="form-input" class:mono={c.operator === 'matches_regex'} placeholder={c.operator === 'matches_regex' ? '^(uber|grab)' : 'e.g. starbucks'} bind:value={c.value} />
              {:else if f.kind === 'number' || f.kind === 'dayOfMonth'}
                <div class="pair">
                  <input class="form-input" type="number" step={f.kind === 'number' ? '0.01' : '1'} min="0" placeholder={f.kind === 'number' ? '0.00' : '1'} value={c.value ?? ''} oninput={(e) => (c.value = numOrNull((e.target as HTMLInputElement).value))} />
                  {#if c.operator === 'between'}
                    <span class="muted small">and</span>
                    <input class="form-input" type="number" step={f.kind === 'number' ? '0.01' : '1'} min="0" placeholder={f.kind === 'number' ? '100.00' : '31'} value={c.value2 ?? ''} oninput={(e) => (c.value2 = numOrNull((e.target as HTMLInputElement).value))} />
                  {/if}
                </div>
              {:else if f.kind === 'type'}
                <select class="form-input" bind:value={c.value}><option value="expense">an expense</option><option value="income">income</option></select>
              {:else if f.kind === 'currency'}
                <input class="form-input mono" maxlength="6" placeholder="USD" value={c.value ?? ''} oninput={(e) => (c.value = (e.target as HTMLInputElement).value.toUpperCase())} />
              {:else if f.kind === 'tags'}
                <input class="form-input" placeholder="tag name" bind:value={c.value} />
              {:else if f.kind === 'weekday'}
                <div class="chips">
                  {#each WEEKDAYS as d, di}
                    <button type="button" class="chip" class:on={strList(c).includes(String(di))} onclick={() => toggleWeekday(i, di)}>{d}</button>
                  {/each}
                </div>
              {:else if f.kind === 'category' || f.kind === 'paymentMethod'}
                {@const list = f.kind === 'category' ? lookups.categories : lookups.paymentMethods}
                {#if c.operator === 'is_any'}
                  <div class="chips">
                    {#each list as it}
                      <button type="button" class="chip" class:on={strList(c).includes(it.id)} onclick={() => toggleRef(i, it.id)}>
                        <span class="dot" style="background:{it.color ?? 'var(--color-text-muted)'}"></span>{it.name}
                      </button>
                    {/each}
                    {#if list.length === 0}<span class="muted small">None yet</span>{/if}
                  </div>
                {:else}
                  <select class="form-input" bind:value={c.value}>
                    <option value="">Choose…</option>
                    {#each list as it}<option value={it.id}>{it.name}</option>{/each}
                  </select>
                {/if}
              {/if}
            </div>

            <button type="button" class="x" onclick={() => removeCondition(i)} aria-label="Remove condition" disabled={draft.conditions.length === 1}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        {/each}
      </div>
      <button type="button" class="add" onclick={addCondition} disabled={draft.conditions.length >= 20}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
        Add condition
      </button>
    </section>

    <!-- THEN -->
    <section class="block">
      <div class="block-head"><span class="step then">Then</span><span class="muted">do all of this</span></div>
      <div class="rows">
        {#each draft.actions as a, i (i)}
          <div class="row">
            <select class="form-input sel wide" value={a.type} onchange={(e) => setActionType(i, (e.target as HTMLSelectElement).value as ActionType)} aria-label="Action">
              {#each ACTIONS as ad}<option value={ad.key}>{ad.label}</option>{/each}
            </select>
            <div class="val">
              {#if a.type === 'set_category'}
                <select class="form-input" bind:value={a.value}>
                  <option value="">Choose a category…</option>
                  {#each lookups.categories as it}<option value={it.id}>{it.name}</option>{/each}
                </select>
              {:else if a.type === 'set_payment_method'}
                <select class="form-input" bind:value={a.value}>
                  <option value="">Choose a payment method…</option>
                  {#each lookups.paymentMethods as it}<option value={it.id}>{it.name}</option>{/each}
                </select>
                {#if lookups.paymentMethods.length === 0}<span class="hint">Add payment methods in Settings first.</span>{/if}
              {:else if a.type === 'set_type'}
                <select class="form-input" bind:value={a.value}><option value="expense">Expense</option><option value="income">Income</option></select>
              {:else if a.type === 'add_tags' || a.type === 'remove_tags'}
                <TagInput tags={a.values ?? []} onchange={(t: string[]) => (a.values = t)} placeholder="Type a tag and press Enter" />
              {:else if a.type === 'rename'}
                <input class="form-input" placeholder="Clean name, or use {'{original}'}" bind:value={a.value} maxlength="300" />
              {:else if a.type === 'append_note'}
                <input class="form-input" placeholder="e.g. Reimbursable — submit to work" bind:value={a.value} maxlength="300" />
              {:else}
                <span class="hint">Fires a <code>rule.matched</code> event to your webhooks (Settings → Webhooks).</span>
              {/if}
            </div>
            <button type="button" class="x" onclick={() => removeAction(i)} aria-label="Remove action" disabled={draft.actions.length === 1}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        {/each}
      </div>
      <button type="button" class="add" onclick={addAction} disabled={draft.actions.length >= 20}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
        Add action
      </button>
    </section>

    <!-- Options -->
    <div class="opts">
      <label class="opt">
        <input type="checkbox" bind:checked={draft.overwrite} />
        <span><strong>Override what's already set</strong><small>Replace a category or payment method even if one was chosen</small></span>
      </label>
      <label class="opt">
        <input type="checkbox" bind:checked={draft.stopProcessing} />
        <span><strong>Stop after this rule</strong><small>Rules lower in the list won't run on a match</small></span>
      </label>
    </div>

    <!-- Preview -->
    <section class="preview" class:busy={previewing}>
      <div class="pv-head">
        <span class="pv-title">Test against your history</span>
        {#if preview}
          <span class="pv-count"><strong>{preview.matches}</strong> of {preview.total} match{preview.matches > 0 ? ' · ' : ''}{#if preview.matches > 0}<strong>{preview.changes}</strong> would change{/if}</span>
        {:else if problems.length}
          <span class="pv-count muted">{problems[0]}</span>
        {/if}
      </div>
      {#if preview && preview.sample.length > 0}
        <ul class="pv-list">
          {#each preview.sample.slice(0, 6) as s (s.id)}
            <li>
              <span class="pv-date">{fmtDate(s.date)}</span>
              <span class="pv-desc truncate">
                {#if s.after.description !== s.before.description}<s>{s.before.description}</s> → {s.after.description}{:else}{s.description}{/if}
              </span>
              <span class="pv-chg">
                {#if s.after.categoryId !== s.before.categoryId}<span class="pill">{catName(s.after.categoryId) ?? '—'}</span>{/if}
                {#each s.after.tags.filter((t) => !s.before.tags.includes(t)) as t}<span class="pill tag">#{t}</span>{/each}
                {#if !s.changes}<span class="pill same">no change</span>{/if}
              </span>
              <span class="pv-amt">{s.type === 'income' ? '+' : ''}{formatCurrency(s.amount)}</span>
            </li>
          {/each}
        </ul>
      {:else if preview}
        <p class="pv-empty">No past transactions match yet. The rule will still run on new ones.</p>
      {/if}
    </section>
  </div>

  {#snippet footer()}
    <button type="button" class="btn btn-secondary" onclick={onclose}>Cancel</button>
    <button type="button" class="btn btn-secondary" onclick={() => save(false)} disabled={saving} aria-busy={saving}>Save</button>
    <button type="button" class="btn btn-primary" onclick={() => save(true)} disabled={saving || (preview?.changes ?? 0) === 0} title="Save and update matching past transactions">
      {preview?.changes ? `Save & apply to ${preview.changes}` : 'Save & apply'}
    </button>
  {/snippet}
</Modal>

<style>
  .builder { display: flex; flex-direction: column; gap: 18px; }

  .sentence {
    position: relative; overflow: hidden; isolation: isolate;
    background: var(--color-hero); color: var(--color-on-hero);
    border-radius: 22px; padding: 16px 18px;
  }
  .sentence::after { content: ''; position: absolute; z-index: -1; width: 130px; height: 130px; right: -46px; bottom: -70px; border-radius: 50%; background: var(--color-coral); }
  .s-label { font-size: 0.75rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.6; }
  .sentence p { color: inherit; font-weight: 600; line-height: 1.75; margin-top: 4px; max-width: 92%; }
  .sentence code { font-family: var(--font-mono); font-size: 0.857rem; background: rgba(255, 255, 255, 0.16); padding: 2px 8px; border-radius: 999px; }
  .sentence strong { font-weight: 800; }
  .sentence .tg { color: #FFC2AF; font-weight: 800; }

  .block { display: flex; flex-direction: column; gap: 10px; }
  .block-head { display: flex; align-items: center; gap: 10px; }
  .step { font-size: 0.75rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; padding: 4px 10px; border-radius: 999px; background: var(--color-accent-subtle); color: var(--color-accent); }
  .step.then { background: var(--color-coral-subtle); color: var(--color-expense); }
  .mode { display: inline-flex; padding: 3px; gap: 2px; background: var(--color-bg-elevated); border-radius: 999px; }
  .mode button { padding: 4px 12px; border-radius: 999px; font-weight: 800; font-size: 0.821rem; color: var(--color-text-secondary); transition: background-color 0.15s ease, color 0.15s ease; }
  .mode button.on { background: var(--color-bg-card); color: var(--color-text-primary); box-shadow: var(--shadow-sm); }
  .muted { color: var(--color-text-muted); font-weight: 600; font-size: 0.893rem; }
  .small { font-size: 0.821rem; }

  .rows { display: flex; flex-direction: column; gap: 8px; }
  .row {
    display: grid;
    grid-template-columns: 150px 150px minmax(0, 1fr) 32px;
    gap: 8px;
    align-items: start;
    padding: 8px;
    background: var(--color-bg-elevated);
    border-radius: 18px;
    animation: fadeIn 0.25s var(--ease-out) both;
  }
  .block:last-of-type .row, .row:has(.sel.wide) { grid-template-columns: 180px minmax(0, 1fr) 32px; }
  .row :global(.form-input) { height: 40px; }
  .val { min-width: 0; display: flex; flex-direction: column; gap: 4px; justify-content: center; min-height: 40px; }
  .pair { display: flex; align-items: center; gap: 8px; }
  .mono { font-family: var(--font-mono); }
  .hint { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 600; }
  .hint code { font-family: var(--font-mono); background: var(--color-bg-card); padding: 1px 6px; border-radius: 999px; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip {
    display: inline-flex; align-items: center; gap: 6px;
    height: 32px; padding: 0 12px; border-radius: 999px;
    background: var(--color-bg-card); color: var(--color-text-secondary);
    font-weight: 700; font-size: 0.821rem;
    box-shadow: var(--shadow-xs);
    transition: background-color 0.15s ease, color 0.15s ease, transform 0.15s var(--ease-spring);
  }
  .chip:active { transform: scale(0.94); }
  .chip.on { background: var(--color-primary); color: var(--color-on-primary); }
  .dot { width: 8px; height: 8px; border-radius: 50%; }
  .x {
    width: 32px; height: 32px; margin-top: 4px; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    color: var(--color-text-muted);
    transition: background-color 0.15s ease, color 0.15s ease, transform 0.2s var(--ease-spring);
  }
  .x:hover:not(:disabled) { background: var(--color-expense-subtle); color: var(--color-expense); transform: rotate(90deg); }
  .x:disabled { opacity: 0.3; cursor: not-allowed; }
  .add {
    align-self: flex-start;
    display: inline-flex; align-items: center; gap: 6px;
    height: 34px; padding: 0 14px; border-radius: 999px;
    font-weight: 800; font-size: 0.857rem; color: var(--color-accent);
    transition: background-color 0.15s ease;
  }
  .add:hover:not(:disabled) { background: var(--color-accent-subtle); }

  .opts { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .opt { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px; border-radius: 18px; background: var(--color-bg-elevated); cursor: pointer; }
  .opt input { margin-top: 3px; }
  .opt span { display: flex; flex-direction: column; }
  .opt strong { font-size: 0.893rem; font-weight: 800; }
  .opt small { font-size: 0.786rem; color: var(--color-text-muted); font-weight: 600; }

  .preview { border-radius: 20px; border: 1px dashed var(--color-border-strong); padding: 14px 16px; transition: opacity 0.2s ease; }
  .preview.busy { opacity: 0.6; }
  .pv-head { display: flex; justify-content: space-between; gap: 12px; align-items: baseline; flex-wrap: wrap; }
  .pv-title { font-weight: 800; }
  .pv-count { font-size: 0.857rem; color: var(--color-text-secondary); font-weight: 600; }
  .pv-count strong { color: var(--color-text-primary); font-weight: 800; }
  .pv-list { list-style: none; margin-top: 10px; display: flex; flex-direction: column; }
  .pv-list li {
    display: grid; grid-template-columns: 70px minmax(0, 1fr) auto auto; gap: 10px; align-items: center;
    padding: 7px 0; border-top: 1px solid var(--color-border-subtle); font-size: 0.857rem;
    animation: fadeIn 0.25s var(--ease-out) both;
  }
  .pv-date { color: var(--color-text-muted); font-weight: 600; font-variant-numeric: tabular-nums; }
  .pv-desc { font-weight: 700; }
  .pv-desc s { color: var(--color-text-muted); font-weight: 500; }
  .pv-chg { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
  .pill { font-size: 0.75rem; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: var(--color-accent-subtle); color: var(--color-accent); white-space: nowrap; }
  .pill.tag { background: var(--color-coral-subtle); color: var(--color-expense); }
  .pill.same { background: var(--color-bg-active); color: var(--color-text-muted); }
  .pv-amt { font-weight: 800; font-variant-numeric: tabular-nums; }
  .pv-empty { margin-top: 8px; font-size: 0.857rem; color: var(--color-text-muted); font-weight: 600; }

  @media (max-width: 720px) {
    .row, .block:last-of-type .row, .row:has(.sel.wide) { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 32px; }
    .row .val { grid-column: 1 / 3; }
    .row:has(.sel.wide) .val { grid-column: 1 / 3; }
    .row .x { grid-column: 3; grid-row: 1; }
    .opts { grid-template-columns: 1fr; }
    .pv-list li { grid-template-columns: minmax(0, 1fr) auto; }
    .pv-date, .pv-chg { display: none; }
  }
</style>
