<script lang="ts">
  import { untrack } from 'svelte';
  import Modal from './Modal.svelte';
  import { api, type TaxIncomeRow } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import { MONTHS } from '$lib/tax';

  interface Props {
    open: boolean;
    year: number;
    row: TaxIncomeRow | null;
    /** Pre-filled on a new record, since most people have one employer */
    lastEmployer?: string;
    onclose: () => void;
    onsaved: () => void;
  }
  let { open, year, row, lastEmployer = '', onclose, onsaved }: Props = $props();

  type Amounts = 'gross' | 'epf' | 'socso' | 'pcb' | 'zakat';
  let source = $state<TaxIncomeRow['source']>('payslip');
  let employer = $state('');
  let month = $state(1);
  let amounts = $state<Record<Amounts, number | null>>({ gross: null, epf: null, socso: null, pcb: null, zakat: null });
  let saving = $state(false);

  $effect(() => {
    if (!open) return;
    untrack(() => {
      source = row?.source ?? 'payslip';
      employer = row?.employer ?? lastEmployer;
      month = row?.month ?? new Date().getMonth() + 1;
      amounts = { gross: row?.gross ?? null, epf: row?.epf || null, socso: row?.socso || null, pcb: row?.pcb || null, zakat: row?.zakat || null };
    });
  });

  const TYPES = [['payslip', 'Payslip'], ['ea_form', 'EA form'], ['other', 'Other']] as const;
  const HINT = {
    payslip: 'One month from one employer.',
    ea_form: 'The whole year from one employer. It replaces any payslips you added for them.',
    other: 'Anything else taxable from work, such as a bonus not on a payslip. Also use this for zakat you paid yourself (enter 0 as pay).',
  };
  const DEDUCTIONS: [Amounts, string][] = [['epf', 'EPF (your share)'], ['socso', 'SOCSO and EIS'], ['pcb', 'PCB (monthly tax)'], ['zakat', 'Zakat']];

  async function save(e: SubmitEvent) {
    e.preventDefault();
    if (saving) return;
    saving = true;
    const data = {
      year, source, employer: employer.trim(), month: source === 'payslip' ? month : null,
      gross: amounts.gross ?? 0, epf: amounts.epf ?? 0, socso: amounts.socso ?? 0, pcb: amounts.pcb ?? 0, zakat: amounts.zakat ?? 0,
    };
    try {
      if (row) await api.tax.updateIncome(row.id, data);
      else await api.tax.addIncome(data);
      onsaved();
      onclose();
    } catch (err) {
      toasts.error('Could not save', err instanceof Error ? err.message : undefined);
    } finally {
      saving = false;
    }
  }
</script>

<Modal {open} title={row ? 'Edit income' : `Add income for ${year}`} {onclose}>
  <form class="f" onsubmit={save}>
    <div>
      <div class="period-tabs-container" role="group" aria-label="Where the figures come from">
        {#each TYPES as [id, label]}
          <button type="button" class="period-tab" class:active={source === id} aria-pressed={source === id} onclick={() => (source = id)}>{label}</button>
        {/each}
      </div>
      <p class="hint">{HINT[source]}</p>
    </div>
    <div class="two">
      <div class="form-group">
        <label class="form-label" for="ti-emp">Employer</label>
        <input id="ti-emp" class="form-input" bind:value={employer} required maxlength="200" />
      </div>
      {#if source === 'payslip'}
        <div class="form-group">
          <label class="form-label" for="ti-month">Month</label>
          <select id="ti-month" class="form-input" bind:value={month}>{#each MONTHS as m, i}<option value={i + 1}>{m}</option>{/each}</select>
        </div>
      {/if}
    </div>
    <div class="form-group">
      <label class="form-label" for="ti-gross">Pay before deductions (RM)</label>
      <input id="ti-gross" class="form-input" type="number" inputmode="decimal" min="0" step="0.01" bind:value={amounts.gross} required />
      <p class="hint">Include an internship allowance. Leave out money your employer paid back to you for expenses.</p>
    </div>
    <div class="two">
      {#each DEDUCTIONS as [key, label]}
        <div class="form-group">
          <label class="form-label" for="ti-{key}">{label}</label>
          <input id="ti-{key}" class="form-input" type="number" inputmode="decimal" min="0" step="0.01" placeholder="0.00" bind:value={amounts[key]} />
        </div>
      {/each}
    </div>
    <div class="form-actions">
      <button type="button" class="btn btn-secondary" onclick={onclose}>Cancel</button>
      <button class="btn btn-primary" disabled={saving}>Save</button>
    </div>
  </form>
</Modal>

<style>
  .f { display: flex; flex-direction: column; gap: 14px; }
  .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
  .hint { margin: 6px 0 0; font-size: 0.821rem; color: var(--color-text-muted); }
</style>
