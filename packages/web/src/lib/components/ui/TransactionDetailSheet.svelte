<script lang="ts">
  import Modal from './Modal.svelte';
  import MiniMap from './MiniMap.svelte';
  import ReceiptList from './ReceiptList.svelte';
  import type { ReceiptRef } from '$lib/api/client';
  import { api } from '$lib/api/client';
  import type { Transaction } from '$lib/api/client';
  import { formatAmountWithConversion, toasts } from '$lib/stores';
  import { categoryIconEmoji } from './categoryIcons';
  import { appleMapsUrl } from '$lib/map';
  import { page } from '$app/stores';
  import { askAssistant } from '$lib/stores/assistant';

  interface Props {
    open: boolean;
    transaction: Transaction | null;
    onclose: () => void;
    onedit?: (tx: Transaction) => void;
    ondelete?: (tx: Transaction) => void;
  }
  let { open, transaction, onclose, onedit, ondelete }: Props = $props();

  /** Hand this transaction to the assistant (not shown on the assistant page itself) */
  function askAboutThis() {
    if (!tx) return;
    const amt = `${tx.currency} ${tx.amount.toFixed(2)}`;
    const details = [
      `${tx.type} of ${amt} on ${tx.date}`,
      tx.categoryName ? `category ${tx.categoryName}` : 'no category',
      tx.paymentMethodName ? `paid with ${tx.paymentMethodName}` : null,
    ].filter(Boolean).join(', ');
    askAssistant({
      label: `${tx.description} · ${tx.type === 'income' ? '+' : '−'}${amt}`,
      context: `my transaction "${tx.description}" (${details})`,
      suggestions: [
        'Is this unusual for me?',
        'How often do I spend on this?',
        'How much have I spent on this kind of thing this month?',
      ],
    });
    onclose();
  }

  // Keep showing the last transaction while the sheet animates closed
  let tx = $state<Transaction | null>(null);
  $effect(() => {
    if (transaction) tx = transaction;
  });

  let receipts = $state<ReceiptRef[]>([]);
  $effect(() => {
    const id = open ? transaction?.id : undefined;
    receipts = [];
    if (id) api.receipts.forTransaction(id).then((r) => { if (transaction?.id === id) receipts = r; }).catch(() => {});
  });

  let amount = $derived(tx ? formatAmountWithConversion(tx.amount, tx.currency) : null);
  let hasCoords = $derived(!!tx && tx.latitude != null && tx.longitude != null);
  let place = $derived(tx ? tx.locationName || tx.locationAddress || null : null);
  let emoji = $derived.by(() => {
    const e = categoryIconEmoji(tx?.categoryIcon);
    return e && !/[a-z]/i.test(e) ? e : null;
  });

  function longDate(d: string) {
    return new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function loggedAt(iso: string) {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  }

  async function copyCoords() {
    if (!tx || !hasCoords) return;
    try {
      await navigator.clipboard.writeText(`${tx.latitude}, ${tx.longitude}`);
      toasts.success('Coordinates copied');
    } catch {
      toasts.warning('Could not copy coordinates');
    }
  }
</script>

<Modal {open} title="Transaction" {onclose}>
  {#if tx && amount}
    <div class="td">
      <div class="td-head">
        <span class="td-avatar" style="--c:{tx.categoryColor ?? 'var(--color-text-muted)'}">
          {#if emoji}{emoji}{:else}{(tx.description || '?').trim()[0]?.toUpperCase()}{/if}
        </span>
        <div class="min-w-0">
          <div class="td-desc">{tx.description}</div>
          <div class="td-date">{longDate(tx.date)}</div>
        </div>
      </div>

      <div class="td-amount" class:income={tx.type === 'income'}>
        {tx.type === 'income' ? '+' : '−'}{amount.formatted}
      </div>
      {#if amount.isConverted}
        <div class="td-native">{tx.type === 'income' ? '+' : '−'}{amount.nativeFormatted} as logged</div>
      {/if}

      {#if hasCoords}
        <a class="td-map" href="/map?tx={tx.id}" title="Show on the Map page">
          <MiniMap latitude={tx.latitude!} longitude={tx.longitude!} color={tx.categoryColor} label={place ?? tx.description} />
          <span class="td-map-hint">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>
            View on map
          </span>
        </a>
      {/if}

      <dl class="td-facts">
        {#if place}
          <div>
            <dt>Place</dt>
            <dd>
              <span class="td-place">{tx.locationName || tx.locationAddress}</span>
              {#if tx.locationName && tx.locationAddress && tx.locationAddress !== tx.locationName}
                <span class="td-sub">{tx.locationAddress}</span>
              {/if}
            </dd>
          </div>
        {/if}
        {#if hasCoords}
          <div>
            <dt>Coordinates</dt>
            <dd class="td-coords">
              <span>{tx.latitude!.toFixed(6)}, {tx.longitude!.toFixed(6)}</span>
              <button class="td-copy" onclick={copyCoords} title="Copy coordinates" aria-label="Copy coordinates">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
              </button>
            </dd>
          </div>
        {/if}
        <div>
          <dt>Category</dt>
          <dd>
            {#if tx.categoryName}
              <span class="td-cat"><span class="td-swatch" style="background:{tx.categoryColor ?? 'var(--color-text-muted)'}"></span>{tx.categoryName}</span>
            {:else}
              <span class="td-muted">Uncategorized</span>
            {/if}
          </dd>
        </div>
        <div><dt>Paid with</dt><dd>{#if tx.paymentMethodName}{tx.paymentMethodName}{:else}<span class="td-muted">—</span>{/if}</dd></div>
        <div><dt>Type</dt><dd>{tx.type === 'income' ? 'Income' : 'Expense'}</dd></div>
        {#if tx.app}
          <div><dt>App</dt><dd>{tx.app}</dd></div>
        {/if}
        {#if tx.tags?.length}
          <div>
            <dt>Tags</dt>
            <dd class="td-tags">{#each tx.tags as tag}<span class="badge badge-default">#{tag}</span>{/each}</dd>
          </div>
        {/if}
        {#if tx.notes}
          <div class="td-notes-row">
            <dt>Notes</dt>
            <dd class="td-notes">{tx.notes}</dd>
          </div>
        {/if}
        {#if tx.createdAt}
          <div><dt>Logged</dt><dd class="td-muted">{loggedAt(tx.createdAt)}</dd></div>
        {/if}
      </dl>

      <div class="td-receipts">
        <ReceiptList {receipts} target="transaction" targetId={tx.id} onchange={(r) => (receipts = r)} />
      </div>

      <div class="td-actions">
        {#if hasCoords}
          <a class="btn btn-secondary" href={appleMapsUrl(tx.latitude!, tx.longitude!, place ?? tx.description)} target="_blank" rel="noopener noreferrer">
            Open in Maps
          </a>
        {/if}
        {#if !$page.url.pathname.startsWith('/ai')}
          <button class="btn btn-secondary td-ask" onclick={askAboutThis}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
            Ask AI
          </button>
        {/if}
        {#if tx.type === 'expense' && !$page.url.pathname.startsWith('/tax')}
          <a class="btn btn-secondary" href="/tax?tx={tx.id}" onclick={onclose}>Claim for tax</a>
        {/if}
        <span class="td-spacer"></span>
        {#if ondelete}
          <button class="btn btn-ghost td-delete" onclick={() => tx && ondelete?.(tx)}>Delete</button>
        {/if}
        {#if onedit}
          <button class="btn btn-primary" onclick={() => tx && onedit?.(tx)}>Edit</button>
        {/if}
      </div>
    </div>
  {/if}
</Modal>

<style>
  .td { display: flex; flex-direction: column; }
  .td-head { display: flex; align-items: center; gap: 12px; }
  .td-avatar {
    flex-shrink: 0;
    width: 44px; height: 44px;
    display: grid; place-items: center;
    border-radius: 14px;
    font-size: 1.15rem; font-weight: 800;
    color: var(--c);
    background: color-mix(in srgb, var(--c) 15%, transparent);
  }
  .td-desc { font-size: 1.143rem; font-weight: 800; letter-spacing: -0.02em; line-height: 1.25; overflow-wrap: anywhere; }
  .td-date { font-size: 0.857rem; color: var(--color-text-muted); margin-top: 2px; }
  .td-amount {
    margin-top: 18px;
    font-size: 2.3rem;
    font-weight: 800;
    letter-spacing: -0.045em;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
  }
  .td-amount.income { color: var(--color-income); }
  .td-native { font-size: 0.857rem; color: var(--color-text-muted); margin-top: 4px; font-variant-numeric: tabular-nums; }

  .td-map { position: relative; display: block; margin-top: 18px; border-radius: var(--radius-lg); text-decoration: none; }
  .td-map-hint {
    position: absolute;
    right: 10px; top: 10px;
    z-index: 500;
    display: inline-flex; align-items: center; gap: 5px;
    padding: 5px 10px;
    border-radius: 999px;
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    box-shadow: var(--shadow-sm);
    font-size: 0.786rem; font-weight: 650;
    transition: transform var(--transition);
  }
  .td-map:hover .td-map-hint { transform: translateY(-1px); }

  .td-facts {
    margin: 18px 0 0;
    padding: 4px 16px;
    border-radius: var(--radius-lg);
    background: var(--color-bg-elevated);
  }
  .td-facts > div {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 16px;
    padding: 11px 0;
    border-bottom: 1px solid var(--color-border-subtle);
  }
  .td-facts > div:last-child { border-bottom: 0; }
  .td-facts dt { font-size: 0.857rem; font-weight: 600; color: var(--color-text-muted); flex-shrink: 0; }
  .td-facts dd { margin: 0; font-weight: 600; text-align: right; min-width: 0; overflow-wrap: anywhere; display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
  .td-sub { font-size: 0.821rem; font-weight: 500; color: var(--color-text-muted); }
  .td-muted { color: var(--color-text-muted); font-weight: 500; }
  .td-coords { flex-direction: row !important; align-items: center !important; gap: 6px !important; font-variant-numeric: tabular-nums; font-size: 0.893rem; }
  .td-copy {
    width: 26px; height: 26px;
    display: grid; place-items: center;
    border: 0; border-radius: 8px;
    background: transparent; color: var(--color-text-muted);
    cursor: pointer;
  }
  .td-copy:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .td-cat { display: inline-flex; align-items: center; gap: 7px; }
  .td-swatch { width: 9px; height: 9px; border-radius: 50%; }
  .td-tags { flex-direction: row !important; flex-wrap: wrap; justify-content: flex-end; gap: 4px !important; }
  .td-notes-row { flex-direction: column; align-items: stretch !important; gap: 6px !important; }
  .td-notes { text-align: left !important; align-items: stretch !important; white-space: pre-wrap; font-weight: 500 !important; font-size: 0.893rem; line-height: 1.5; color: var(--color-text-secondary); }

  .td-receipts { margin-top: 14px; }
  .td-actions { display: flex; align-items: center; gap: 8px; margin-top: 20px; flex-wrap: wrap; }
  .td-spacer { flex: 1; }
  .td-delete { color: var(--color-expense); }
  .td-ask { display: inline-flex; align-items: center; gap: 6px; }
  .td-ask svg { color: var(--color-coral); }
  .td-delete:hover { background: var(--color-expense-subtle); color: var(--color-expense); }

  @media (max-width: 480px) {
    .td-actions .btn { flex: 1 1 auto; }
    .td-spacer { display: none; }
  }
</style>
