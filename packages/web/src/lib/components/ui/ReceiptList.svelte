<script lang="ts">
  import { api, type ReceiptRef } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import { fileForUpload } from '$lib/files';
  import LoadingSpinner from './LoadingSpinner.svelte';

  interface Props {
    receipts: ReceiptRef[];
    target: 'transaction' | 'claim' | 'income';
    targetId: string;
    addLabel?: string;
    onchange?: (receipts: ReceiptRef[]) => void;
  }
  let { receipts, target, targetId, addLabel = 'Add receipt', onchange }: Props = $props();

  let busy = $state(false);
  let confirming = $state<string | null>(null);
  let input: HTMLInputElement | undefined = $state();

  async function add(e: Event) {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    busy = true;
    try {
      const saved = await api.receipts.upload({ target, targetId, ...(await fileForUpload(file)) });
      onchange?.([...receipts, saved]);
    } catch (err) {
      toasts.error('Could not save the file', err instanceof Error ? err.message : undefined);
    } finally {
      busy = false;
    }
  }

  async function view(r: ReceiptRef) {
    // Opened before the download so the browser doesn't treat it as a pop-up
    const tab = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await api.receipts.file(r.id));
      if (tab) tab.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      tab?.close();
      toasts.error('Could not open the file', err instanceof Error ? err.message : undefined);
    }
  }

  async function remove(r: ReceiptRef) {
    if (confirming !== r.id) { confirming = r.id; return; }
    confirming = null;
    try {
      await api.receipts.delete(r.id);
      onchange?.(receipts.filter((x) => x.id !== r.id));
    } catch (err) {
      toasts.error('Could not delete the file', err instanceof Error ? err.message : undefined);
    }
  }
</script>

<div class="rl">
  {#each receipts as r (r.id)}
    <span class="chip">
      <button type="button" class="open" onclick={() => view(r)} title="Open {r.name}">{r.name}</button>
      <button type="button" class="del" class:sure={confirming === r.id} onclick={() => remove(r)} onblur={() => (confirming = null)} aria-label={confirming === r.id ? `Confirm deleting ${r.name}` : `Delete ${r.name}`}>{confirming === r.id ? 'Delete?' : '×'}</button>
    </span>
  {/each}
  <button type="button" class="btn btn-secondary btn-sm" disabled={busy} onclick={() => input?.click()}>
    {#if busy}<LoadingSpinner size={12} color="currentColor" />{/if}{addLabel}
  </button>
  <input bind:this={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf,.pdf" class="sr-only" aria-label={addLabel} tabindex="-1" onchange={add} />
</div>

<style>
  .rl { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; position: relative; }
  .chip { display: inline-flex; align-items: center; max-width: 100%; border-radius: 999px; background: var(--color-bg-active); font-size: 0.821rem; font-weight: 600; }
  .open { max-width: 180px; padding: 6px 4px 6px 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--color-accent); }
  .open:hover { text-decoration: underline; }
  .del { padding: 6px 10px 6px 6px; color: var(--color-text-muted); }
  .del:hover, .del.sure { color: var(--color-expense); }
</style>
