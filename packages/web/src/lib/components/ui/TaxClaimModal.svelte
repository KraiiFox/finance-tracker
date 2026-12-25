<script lang="ts">
  import { untrack } from 'svelte';
  import Modal from './Modal.svelte';
  import ReceiptList from './ReceiptList.svelte';
  import { api, type ReceiptRef, type TaxAnswers, type TaxClaim, type TaxClaimStatus, type TaxRelief, type TaxSuggestion } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import { rm, STATUS_BADGE, STATUS_LABEL } from '$lib/tax';

  /** What the form was opened for: a new claim, a spotted purchase, or an existing claim */
  export type ClaimTarget = { suggestion?: TaxSuggestion; claim?: TaxClaim };
  interface Props {
    open: boolean;
    year: number;
    reliefs: TaxRelief[];
    target: ClaimTarget;
    onclose: () => void;
    onsaved: () => void;
  }
  let { open, year, reliefs, target, onclose, onsaved }: Props = $props();

  let reliefId = $state('');
  let description = $state('');
  let amount = $state<number | null>(null);
  let date = $state('');
  let answers = $state<TaxAnswers>({});
  let receipts = $state<ReceiptRef[]>([]);
  let saving = $state(false);
  let confirmDelete = $state(false);

  $effect(() => {
    if (!open) return;
    const { claim, suggestion } = target;
    untrack(() => {
      reliefId = claim?.reliefId ?? suggestion?.reliefId ?? '';
      description = claim?.description ?? suggestion?.description ?? '';
      amount = claim?.amount ?? suggestion?.amount ?? null;
      date = claim?.date ?? suggestion?.date ?? '';
      answers = { ...(claim?.answers ?? {}) };
      receipts = claim?.receipts ?? [];
      confirmDelete = false;
    });
  });

  let options = $derived(reliefs.filter((r) => !r.automatic));
  let groups = $derived([...new Set(options.map((r) => r.group))]);
  let relief = $derived(options.find((r) => r.id === reliefId));
  let fromTransaction = $derived(!!(target.suggestion || target.claim?.transactionId));
  let status = $derived.by<TaxClaimStatus>(() => {
    if (!relief) return 'needs_info';
    if (relief.conditions.some((c) => answers[c.id] === 'no')) return 'does_not_qualify';
    return relief.conditions.every((c) => answers[c.id] === 'yes') ? 'qualifies' : 'needs_info';
  });
  const OUTCOME: Record<TaxClaimStatus, string> = {
    qualifies: 'This will count towards your reliefs.',
    needs_info: 'You can save now and answer the rest later. It won’t count until then.',
    does_not_qualify: 'One of your answers rules this out, so it won’t count.',
  };

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (saving || !relief) return;
    saving = true;
    const ids = new Set(relief.conditions.map((c) => c.id));
    const data = {
      reliefId, description: description.trim() || relief.name, date: date || null,
      amount: relief.fixed ? undefined : (amount ?? undefined),
      answers: Object.fromEntries(Object.entries(answers).filter(([k]) => ids.has(k))) as TaxAnswers,
    };
    try {
      if (target.claim) await api.tax.updateClaim(target.claim.id, data);
      else await api.tax.addClaim({ ...data, year, transactionId: target.suggestion?.transactionId });
      onsaved();
      onclose();
    } catch (err) {
      toasts.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      saving = false;
    }
  }

  async function remove() {
    if (!target.claim) return;
    if (!confirmDelete) { confirmDelete = true; return; }
    try {
      await api.tax.deleteClaim(target.claim.id);
      onsaved();
      onclose();
    } catch (err) {
      toasts.error('Could not delete', err instanceof Error ? err.message : undefined);
    }
  }
</script>

<Modal {open} title={target.claim ? 'Edit claim' : 'Add a claim'} {onclose}>
  <form class="f" onsubmit={save}>
    <div class="form-group">
      <label class="form-label" for="tc-relief">Relief</label>
      <select id="tc-relief" class="form-input" bind:value={reliefId} onchange={() => (answers = {})} required>
        <option value="" disabled>Choose a relief</option>
        {#each groups as g}
          <optgroup label={g}>{#each options.filter((r) => r.group === g) as r}<option value={r.id}>{r.name}</option>{/each}</optgroup>
        {/each}
      </select>
      {#if relief}
        <p class="hint">{relief.summary} {relief.fixed ? `Amount: ${rm(relief.limit, 0)}.` : `Limit: ${rm(relief.limit, 0)} a year.`}</p>
        {#if relief.check}<p class="hint warn">{relief.check}</p>{/if}
      {/if}
    </div>

    <div class="form-group">
      <label class="form-label" for="tc-desc">What was it?</label>
      <input id="tc-desc" class="form-input" bind:value={description} maxlength="300" placeholder={relief?.name} />
    </div>
    <div class="two">
      {#if !relief?.fixed}
        <div class="form-group">
          <label class="form-label" for="tc-amt">Amount (RM)</label>
          <input id="tc-amt" class="form-input" type="number" inputmode="decimal" min="0.01" step="0.01" bind:value={amount} required />
          {#if target.suggestion && target.suggestion.originalCurrency !== 'MYR'}
            <p class="hint">Paid {target.suggestion.originalCurrency} {target.suggestion.originalAmount.toFixed(2)}. {target.suggestion.amount === null ? 'No exchange rate was available, so enter the RM amount.' : 'Converted at today’s rate, so check it against your statement.'}</p>
          {/if}
        </div>
      {/if}
      <div class="form-group">
        <label class="form-label" for="tc-date">Date{fromTransaction ? '' : ' (optional)'}</label>
        <input id="tc-date" class="form-input" type="date" min="{year}-01-01" max="{year}-12-31" bind:value={date} disabled={fromTransaction} />
      </div>
    </div>

    {#if relief}
      <fieldset class="conds">
        <legend class="form-label">Are these true?</legend>
        {#each relief.conditions as c (c.id)}
          <div class="cond">
            <span id="cond-{c.id}">{c.text}</span>
            <span class="yn" role="group" aria-labelledby="cond-{c.id}">
              {#each ['yes', 'no'] as const as v}
                <button type="button" class:on={answers[c.id] === v} class:no={v === 'no'} aria-pressed={answers[c.id] === v} onclick={() => (answers = { ...answers, [c.id]: v })}>{v === 'yes' ? 'Yes' : 'No'}</button>
              {/each}
            </span>
          </div>
        {/each}
      </fieldset>
      <div class="outcome" role="status"><span class="badge {STATUS_BADGE[status]}">{STATUS_LABEL[status]}</span><span>{OUTCOME[status]}</span></div>
      <p class="hint">Keep for 7 years: {relief.documents}.</p>
    {/if}
    {#if target.claim}
      <ReceiptList {receipts} target="claim" targetId={target.claim.id} addLabel="Add proof" onchange={(r) => { receipts = r; onsaved(); }} />
    {/if}

    <div class="form-actions">
      {#if target.claim}<button type="button" class="btn btn-ghost del" onclick={remove}>{confirmDelete ? 'Press again to delete' : 'Delete'}</button>{/if}
      <button type="button" class="btn btn-secondary" onclick={onclose}>Cancel</button>
      <button class="btn btn-primary" disabled={saving || !relief}>Save</button>
    </div>
  </form>
</Modal>

<style>
  .f { display: flex; flex-direction: column; gap: 14px; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
  .hint { margin: 0; font-size: 0.821rem; color: var(--color-text-muted); }
  .hint.warn { color: var(--color-warning); }
  .conds { border: 0; margin: 0; padding: 4px 14px; border-radius: var(--radius-lg); background: var(--color-bg-elevated); }
  .conds legend { float: left; width: 100%; padding: 10px 0 4px; }
  .cond { clear: both; display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 10px 0; border-top: 1px solid var(--color-border-subtle); font-size: 0.893rem; }
  .yn { display: inline-flex; gap: 4px; flex-shrink: 0; }
  .yn button { min-width: 44px; height: 34px; border-radius: 999px; font-weight: 700; font-size: 0.821rem; background: var(--color-bg-card); color: var(--color-text-secondary); border: 1px solid var(--color-border); }
  .yn button.on { background: var(--color-income); border-color: var(--color-income); color: var(--color-bg-card); }
  .yn button.on.no { background: var(--color-expense); border-color: var(--color-expense); }
  .outcome { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 0.857rem; color: var(--color-text-secondary); }
  .del { color: var(--color-expense); margin-right: auto; }
</style>
