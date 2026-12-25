<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { api, type TaxClaim, type TaxIncomeRow, type TaxSuggestion, type TaxSummary } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import { MONTHS, rm, STATUS_BADGE, STATUS_LABEL } from '$lib/tax';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
  import ReceiptList from '$lib/components/ui/ReceiptList.svelte';
  import TaxIncomeModal from '$lib/components/ui/TaxIncomeModal.svelte';
  import TaxClaimModal, { type ClaimTarget } from '$lib/components/ui/TaxClaimModal.svelte';

  let years = $state<{ year: number; status: string }[]>([]);
  let year = $state(new Date().getFullYear());
  let data = $state<TaxSummary | null>(null);
  let loading = $state(true);
  let error = $state('');

  let incomeOpen = $state(false);
  let incomeRow = $state<TaxIncomeRow | null>(null);
  let deletingIncome = $state<TaxIncomeRow | null>(null);
  let claimOpen = $state(false);
  let claimTarget = $state<ClaimTarget>({});
  let showAll = $state(false);

  async function load() {
    const asked = year;
    try {
      const res = await api.tax.summary(asked);
      if (asked !== year) return; // the year was changed while this loaded
      data = res;
      error = '';
    } catch (err) {
      if (asked === year) error = err instanceof Error ? err.message : 'Could not load';
    } finally {
      if (asked === year) loading = false;
    }
  }

  onMount(async () => {
    try {
      years = await api.tax.years();
      if (!years.some((y) => y.year === year)) year = Math.max(...years.map((y) => y.year));
    } catch { /* load() reports the problem */ }
    const txId = $page.url.searchParams.get('tx');
    if (txId) await claimTransaction(txId);
    else await load();
  });

  /** Opened from a transaction: go to its year and start (or reopen) its claim */
  async function claimTransaction(id: string) {
    goto('/tax', { replaceState: true, keepFocus: true, noScroll: true });
    try {
      const tx = await api.transactions.get(id);
      const txYear = Number(tx.date.slice(0, 4));
      const known = years.some((y) => y.year === txYear);
      if (known) year = txYear;
      await load();
      if (!known) { toasts.warning(`There are no tax rules for ${txYear} here`, 'You can claim expenses from 2025 onwards.'); return; }
      const claim = data?.claims.find((c) => c.transactionId === id);
      const suggestion = data?.suggestions.find((s) => s.transactionId === id);
      const hidden = data?.dismissed.find((d) => d.transactionId === id);
      if (hidden) { await api.tax.deleteClaim(hidden.id); await load(); }
      openClaim(claim ? { claim } : { suggestion: suggestion ?? {
        transactionId: id, date: tx.date, description: tx.description, categoryName: tx.categoryName ?? null,
        amount: tx.currency === 'MYR' ? tx.amount : null, originalAmount: tx.amount, originalCurrency: tx.currency,
        reliefId: '', reliefName: '',
      } });
    } catch (err) {
      toasts.error('Could not open that expense', err instanceof Error ? err.message : undefined);
      await load();
    }
  }

  function changeYear() { loading = true; data = null; load(); }

  let k = $derived(data?.calculation);
  let undecided = $derived(data?.claims.filter((c) => c.status === 'needs_info') ?? []);
  let topReliefs = $derived(data?.reliefs.filter((r) => !r.parent) ?? []);
  /** Start with what's in use, plus the everyday ones most people can claim */
  const COMMON = new Set(['lifestyle', 'sports', 'tourism', 'medical', 'education', 'medical_insurance']);
  let shownReliefs = $derived(topReliefs.filter((r) => showAll || r.allowed > 0 || COMMON.has(r.id)));
  let missingProof = $derived(data?.claims.filter((c) => c.status === 'qualifies' && c.receipts.length === 0).length ?? 0);

  const subReliefs = (id: string) => data?.reliefs.filter((r) => r.parent === id) ?? [];
  const day = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const incomeLabel = (r: TaxIncomeRow) => (r.source === 'payslip' ? `${MONTHS[(r.month ?? 1) - 1]} payslip` : r.source === 'ea_form' ? 'EA form' : 'Other');

  function openIncome(row: TaxIncomeRow | null) { incomeRow = row; incomeOpen = true; }
  function openClaim(target: ClaimTarget) { claimTarget = target; claimOpen = true; }

  async function run(action: () => Promise<unknown>, failed: string) {
    try { await action(); await load(); }
    catch (err) { toasts.error(failed, err instanceof Error ? err.message : undefined); }
  }
  const dismiss = (s: TaxSuggestion) =>
    run(() => api.tax.addClaim({ year, reliefId: s.reliefId, transactionId: s.transactionId, dismissed: true }), 'Could not update');
  const restore = (id: string) => run(() => api.tax.deleteClaim(id), 'Could not restore');
  async function removeIncome() {
    const row = deletingIncome;
    deletingIncome = null;
    if (row) await run(() => api.tax.deleteIncome(row.id), 'Could not delete');
  }
</script>

{#snippet claimRow(c: TaxClaim)}
  <li>
    <button class="line" onclick={() => openClaim({ claim: c })}>
      <span class="grow">
        <span class="t">{c.description}</span>
        <span class="s">{c.reliefName}{c.date ? ` · ${day(c.date)}` : ''}{c.receipts.length ? ` · ${c.receipts.length} file${c.receipts.length === 1 ? '' : 's'}` : c.status === 'qualifies' ? ' · no proof attached' : ''}</span>
      </span>
      <span class="badge {STATUS_BADGE[c.status]}">{STATUS_LABEL[c.status]}</span>
      <span class="amt">{rm(c.amount)}</span>
    </button>
  </li>
{/snippet}

<div class="page">
  <header class="page-header">
    <div class="page-title">
      <h1>Tax {year}</h1>
      <p>Malaysian income tax for employees (Form BE). An estimate to prepare from, not a tax return.</p>
    </div>
    <div class="page-actions">
      {#if years.length}
        <select class="form-input year" aria-label="Year of Assessment" bind:value={year} onchange={changeYear}>
          {#each years as y}<option value={y.year}>YA {y.year}{y.status === 'proposed' ? ' (proposed)' : ''}</option>{/each}
        </select>
      {/if}
      <button class="btn btn-secondary" onclick={() => window.print()} disabled={!data}>Print worksheet</button>
    </div>
  </header>

  {#if loading}
    <div class="center"><LoadingSpinner size={28} /></div>
  {:else if error || !data || !k}
    <div class="empty-state"><p>{error || 'Could not load your tax summary.'}</p><button class="btn btn-secondary" onclick={changeYear}>Try again</button></div>
  {:else}
    <div class="no-print stack">
      {#if data.status === 'proposed'}<p class="notice">{data.note}</p>{/if}

      <section class="hero-card top">
        <div>
          {#if data.income.length === 0}
            <div class="section-title">Estimated tax</div>
            <div class="figure">Add your income to start</div>
            <p class="sub">Enter a payslip or EA form and this page works out whether you owe anything.</p>
            <button class="btn btn-accent" onclick={() => openIncome(null)}>Add income</button>
          {:else}
            <div class="section-title">{k.balance < 0 ? 'Estimated refund' : 'Estimated tax still to pay'}</div>
            <div class="figure">{rm(Math.abs(k.balance))}</div>
            <p class="sub">
              {#if k.tax === 0}No tax is due on the income you’ve added.{:else}Your tax for the year is {rm(k.tax)}.{/if}
              {#if k.pcb > 0}{rm(k.pcb)} was already taken from your pay as PCB.{/if}
              {#if k.savedByClaims > 0}Your claims save you {rm(k.savedByClaims)}.{/if}
            </p>
          {/if}
        </div>
        {#if data.income.length}
          <dl class="sums">
            <div><dt>Income</dt><dd>{rm(k.gross)}</dd></div>
            <div><dt>Reliefs</dt><dd>−{rm(k.totalRelief)}</dd></div>
            <div><dt>Taxed on</dt><dd>{rm(k.chargeable)}</dd></div>
          </dl>
        {/if}
      </section>

      {#if data.suggestions.length || undecided.length}
        <section class="panel">
          <h2>To check</h2>
          <p class="hint">Purchases that might reduce your tax. Everyday spending is left out.</p>
          <ul class="list">
            {#each data.suggestions as s (s.transactionId)}
              <li class="line static">
                <span class="grow">
                  <span class="t">{s.description}</span>
                  <span class="s">Maybe {s.reliefName} · {day(s.date)}</span>
                </span>
                <span class="amt">{s.amount === null ? `${s.originalCurrency} ${s.originalAmount.toFixed(2)}` : rm(s.amount)}</span>
                <span class="acts">
                  <button class="btn btn-primary btn-sm" onclick={() => openClaim({ suggestion: s })}>Check</button>
                  <button class="btn btn-ghost btn-sm" onclick={() => dismiss(s)}>Not for tax</button>
                </span>
              </li>
            {/each}
            {#each undecided as c (c.id)}{@render claimRow(c)}{/each}
          </ul>
        </section>
      {/if}

      <section class="panel">
        <div class="head">
          <div><h2>Reliefs</h2><p class="hint">How much of each yearly limit you’ve used.</p></div>
          <button class="btn btn-secondary btn-sm" onclick={() => openClaim({})}>Add a claim</button>
        </div>
        <ul class="reliefs">
          {#each shownReliefs as r (r.id)}
            <li>
              <div class="r-top">
                <span class="t">{r.name}</span>
                <span class="amt">{rm(r.allowed, 0)}<small>{r.perClaim ? ' (per child)' : ` of ${rm(r.limit, 0)}`}</small></span>
              </div>
              {#if !r.perClaim}<div class="track"><span style="width:{Math.min(100, (r.allowed / r.limit) * 100)}%"></span></div>{/if}
              <p class="s">
                {r.summary}
                {#if r.claimed > r.allowed}{rm(r.claimed)} claimed, but only {rm(r.allowed, 0)} counts.{/if}
              </p>
              {#each subReliefs(r.id).filter((x) => x.allowed > 0) as x}
                <p class="s inner">{x.name}: {rm(x.allowed, 0)} of {rm(x.limit, 0)}</p>
              {/each}
              {#if r.check}<p class="s warn">{r.check}</p>{/if}
            </li>
          {/each}
        </ul>
        <button class="btn btn-ghost btn-sm" onclick={() => (showAll = !showAll)}>{showAll ? 'Show fewer' : `Show all ${topReliefs.length} reliefs`}</button>
      </section>

      <section class="panel">
        <div class="head">
          <div><h2>Income</h2><p class="hint">From payslips during the year, or the EA form your employer gives you after it ends.</p></div>
          <button class="btn btn-secondary btn-sm" onclick={() => openIncome(null)}>Add income</button>
        </div>
        {#if data.income.length === 0}
          <p class="hint">Nothing added yet.</p>
        {:else}
          <ul class="list">
            {#each data.income as r (r.id)}
              <li class="line static" class:off={!r.counted}>
                <span class="grow">
                  <span class="t">{r.employer}</span>
                  <span class="s">{incomeLabel(r)}{r.epf ? ` · EPF ${rm(r.epf)}` : ''}{r.pcb ? ` · PCB ${rm(r.pcb)}` : ''}{r.counted ? '' : ' · covered by the EA form'}</span>
                  <ReceiptList receipts={r.receipts} target="income" targetId={r.id} addLabel="Attach file" onchange={load} />
                </span>
                <span class="amt">{rm(r.gross)}</span>
                <span class="acts">
                  <button class="btn btn-ghost btn-sm" onclick={() => openIncome(r)}>Edit</button>
                  <button class="btn btn-ghost btn-sm" onclick={() => (deletingIncome = r)}>Delete</button>
                </span>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      {#if data.claims.some((c) => c.status !== 'needs_info')}
        <section class="panel">
          <h2>Checked claims</h2>
          {#if missingProof}<p class="hint">{missingProof} {missingProof === 1 ? 'claim has' : 'claims have'} no proof attached. Keep proof for 7 years.</p>{/if}
          <ul class="list">{#each data.claims.filter((c) => c.status !== 'needs_info') as c (c.id)}{@render claimRow(c)}{/each}</ul>
        </section>
      {/if}

      {#if data.dismissed.length}
        <details class="panel">
          <summary>Marked “not for tax” ({data.dismissed.length})</summary>
          <ul class="list">
            {#each data.dismissed as d (d.id)}
              <li class="line static"><span class="grow"><span class="t">{d.description}</span></span><button class="btn btn-ghost btn-sm" onclick={() => restore(d.id)}>Undo</button></li>
            {/each}
          </ul>
        </details>
      {/if}

      <p class="foot">
        {#if data.status !== 'proposed'}{data.note}{/if} Assumes you are a Malaysian tax resident.
        Sources: {#each data.sources as s, i}{i ? ', ' : ''}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a>{/each}.
      </p>
    </div>

    <!-- Printed instead of the page above -->
    <div class="sheet">
      <h1>Tax worksheet, YA {data.year}</h1>
      <p>Prepared from my own records to help fill in Form BE. This is an estimate, not an official form or a submitted return.</p>
      <h2>Income</h2>
      <table><thead><tr><th>Employer</th><th>Source</th><th>Pay</th><th>EPF</th><th>SOCSO/EIS</th><th>PCB</th></tr></thead>
        <tbody>{#each data.income.filter((r) => r.counted) as r}<tr><td>{r.employer}</td><td>{incomeLabel(r)}</td><td>{rm(r.gross)}</td><td>{rm(r.epf)}</td><td>{rm(r.socso)}</td><td>{rm(r.pcb)}</td></tr>{/each}</tbody>
      </table>
      <h2>Reliefs</h2>
      <table><tbody>
        {#each topReliefs.filter((r) => r.allowed > 0) as r}
          <tr><td>{r.name}</td><td>{rm(r.allowed)}</td></tr>
          {#each subReliefs(r.id).filter((x) => x.allowed > 0) as x}<tr><td>&nbsp;&nbsp;of which {x.name}</td><td>({rm(x.allowed)})</td></tr>{/each}
        {/each}
        <tr class="tot"><td>Total reliefs</td><td>{rm(k.totalRelief)}</td></tr>
      </tbody></table>
      <h2>Calculation</h2>
      <table><tbody>
        <tr><td>Total income</td><td>{rm(k.gross)}</td></tr>
        <tr><td>Chargeable income</td><td>{rm(k.chargeable)}</td></tr>
        <tr><td>Tax before rebates</td><td>{rm(k.taxBeforeRebate)}</td></tr>
        <tr><td>Rebate</td><td>−{rm(k.rebate)}</td></tr>
        {#if k.zakatRebate}<tr><td>Zakat</td><td>−{rm(k.zakatRebate)}</td></tr>{/if}
        <tr><td>Tax for the year</td><td>{rm(k.tax)}</td></tr>
        <tr><td>PCB already paid</td><td>−{rm(k.pcb)}</td></tr>
        <tr class="tot"><td>{k.balance < 0 ? 'Refund' : 'Still to pay'}</td><td>{rm(Math.abs(k.balance))}</td></tr>
      </tbody></table>
      {#if data.claims.some((c) => c.status === 'qualifies')}
        <h2>Claims counted</h2>
        <table><thead><tr><th>Date</th><th>Item</th><th>Relief</th><th>Proof</th><th>Amount</th></tr></thead>
          <tbody>{#each data.claims.filter((c) => c.status === 'qualifies') as c}<tr><td>{c.date ?? ''}</td><td>{c.description}</td><td>{c.reliefName}</td><td>{c.receipts.length ? 'Yes' : 'Missing'}</td><td>{rm(c.amount)}</td></tr>{/each}</tbody>
        </table>
      {/if}
      <p>{data.note} Rules checked {data.checkedOn}.</p>
    </div>

    <TaxIncomeModal open={incomeOpen} {year} row={incomeRow} lastEmployer={data.income.at(-1)?.employer} onclose={() => (incomeOpen = false)} onsaved={load} />
    <TaxClaimModal open={claimOpen} {year} reliefs={data.reliefs} target={claimTarget} onclose={() => (claimOpen = false)} onsaved={load} />
    <ConfirmModal open={!!deletingIncome} title="Delete this income?" message="Any files attached to it are deleted too." confirmText="Delete" onconfirm={removeIncome} oncancel={() => (deletingIncome = null)} />
  {/if}
</div>

<style>
  .center { display: flex; justify-content: center; padding: 64px; }
  .stack { display: flex; flex-direction: column; gap: 16px; }
  .year { width: auto; }
  h2 { font-size: 1.143rem; font-weight: 800; letter-spacing: -0.02em; margin: 0; }
  .hint { margin: 4px 0 0; font-size: 0.857rem; color: var(--color-text-muted); }
  .notice { margin: 0; padding: 12px 16px; border-radius: var(--radius-lg); background: var(--color-warning-subtle); color: var(--color-warning); font-weight: 600; font-size: 0.893rem; }

  .top { display: flex; flex-direction: column; gap: 20px; }
  .top > * { position: relative; z-index: 1; }
  .top .section-title, .top .sub { color: color-mix(in srgb, var(--color-on-hero) 80%, transparent); }
  .figure { font-size: clamp(1.7rem, 6vw, 2.5rem); font-weight: 800; letter-spacing: -0.04em; line-height: 1.15; margin: 6px 0; font-variant-numeric: tabular-nums; }
  .sub { margin: 0 0 4px; max-width: 56ch; }
  .top .btn { margin-top: 10px; }
  .sums { margin: 0; display: flex; flex-wrap: wrap; gap: 12px 36px; }
  .sums dt { font-size: 0.821rem; opacity: 0.8; }
  .sums dd { margin: 0; font-weight: 700; font-variant-numeric: tabular-nums; }

  .head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .head .btn { flex-shrink: 0; }
  .list { list-style: none; margin: 10px 0 0; padding: 0; }
  .list > li + li { border-top: 1px solid var(--color-border-subtle); }
  .line { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 0; text-align: left; }
  button.line { padding-inline: 8px; margin-inline: -8px; width: calc(100% + 16px); border-radius: 12px; }
  button.line:hover { background: var(--color-bg-hover); }
  .off { opacity: 0.55; }
  .grow { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .t { font-weight: 700; overflow-wrap: anywhere; }
  .s { margin: 0; font-size: 0.821rem; color: var(--color-text-muted); }
  .s.warn { color: var(--color-warning); }
  .s.inner { padding-left: 12px; }
  .amt { font-weight: 800; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .amt small { font-weight: 500; color: var(--color-text-muted); }
  .acts { display: flex; gap: 4px; }

  .reliefs { list-style: none; margin: 16px 0 12px; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 20px 28px; }
  .reliefs + .btn { margin-left: -14px; }
  .reliefs li { display: flex; flex-direction: column; gap: 6px; }
  .r-top { display: flex; justify-content: space-between; gap: 10px; }
  .track { height: 8px; border-radius: 999px; background: var(--color-bg-active); overflow: hidden; }
  .track span { display: block; height: 100%; border-radius: 999px; background: var(--color-income); }
  summary { cursor: pointer; font-weight: 700; }
  .foot { font-size: 0.821rem; color: var(--color-text-muted); margin: 0; }
  .foot a { color: var(--color-accent); }

  .sheet { display: none; }
  .grow :global(.rl) { margin-top: 5px; }
  @media (max-width: 600px) {
    .top::after { display: none; } /* would sit behind the figures */
    .acts .btn-ghost:first-child { margin-left: -14px; }
    .line { flex-wrap: wrap; }
    .grow { flex-basis: 60%; }
    .acts { width: 100%; }
  }
  @media print {
    .page-header { display: none; }
    .sheet { display: block; font-size: 11pt; }
    .sheet h1 { font-size: 18pt; }
    .sheet h2 { margin: 16pt 0 4pt; font-size: 12pt; }
    .sheet table { width: 100%; border-collapse: collapse; }
    .sheet th, .sheet td { text-align: left; padding: 3pt 6pt; border-bottom: 0.5pt solid #bbb; }
    .sheet th:last-child, .sheet td:last-child { text-align: right; }
    .sheet .tot td { font-weight: 700; }
    .sheet p { margin: 8pt 0; }
  }
</style>
