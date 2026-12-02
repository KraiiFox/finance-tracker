<script lang="ts">
  import Modal from './Modal.svelte';
  import LoadingSpinner from './LoadingSpinner.svelte';
  import { api } from '$lib/api/client';
  import type { Category, AiImportResponse } from '$lib/api/client';
  import { toasts } from '$lib/stores';

  interface Props {
    open: boolean;
    onclose: () => void;
    onSuccess?: () => void;
  }
  let { open, onclose, onSuccess }: Props = $props();

  type Row = AiImportResponse['transactions'][number] & { selected: boolean };

  let step = $state<'pick' | 'reading' | 'review'>('pick');
  let fileName = $state('');
  let pasted = $state('');
  let error = $state('');
  let rows = $state<Row[]>([]);
  let categories = $state<Category[]>([]);
  let saving = $state(false);
  let dragOver = $state(false);
  let fileInput: HTMLInputElement | undefined = $state();

  const MAX_FILE_MB = 10;

  // Start fresh each time it opens
  $effect(() => {
    if (open) {
      step = 'pick';
      fileName = '';
      pasted = '';
      error = '';
      rows = [];
      api.categories.list().then((c) => (categories = c)).catch(() => {});
    }
  });

  let selected = $derived(rows.filter((r) => r.selected));
  /** Plain formatting in the rows' own currency (no display-currency conversion) */
  function money(n: number, currency?: string) {
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD' }).format(n); }
    catch { return `${currency ?? ''} ${n.toFixed(2)}`.trim(); }
  }

  let selectedTotal = $derived(selected.reduce((s, r) => s + (r.type === 'income' ? r.amount : -r.amount), 0));

  function toBase64(buf: ArrayBuffer): string {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  /** Shrink photos before upload: smaller request, fewer AI tokens, still readable */
  async function imageToJpegBase64(file: File): Promise<string> {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("This image format can't be opened here. Use JPG, PNG or WebP."));
        el.src = url;
      });
      const scale = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process image'))), 'image/jpeg', 0.85));
      return toBase64(await blob.arrayBuffer());
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function read(payload: Parameters<typeof api.imports.ai>[0]) {
    step = 'reading';
    error = '';
    try {
      const res = await api.imports.ai(payload);
      if (res.transactions.length === 0) {
        error = 'No transactions found in that. Try a clearer photo, or paste the text.';
        step = 'pick';
        return;
      }
      // Likely duplicates start unticked
      rows = res.transactions.map((t) => ({ ...t, selected: !t.duplicate }));
      step = 'review';
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not read that.';
      step = 'pick';
    }
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    error = '';
    fileName = file.name;
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      error = `That file is over ${MAX_FILE_MB} MB.`;
      return;
    }
    try {
      if (file.type.startsWith('image/')) {
        step = 'reading';
        await read({ kind: 'image', mime: 'image/jpeg', data: await imageToJpegBase64(file) });
      } else if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        await read({ kind: 'pdf', data: toBase64(await file.arrayBuffer()), name: file.name });
      } else if (file.type.startsWith('text/') || /\.(txt|csv|tsv|json)$/i.test(file.name)) {
        await read({ kind: 'text', text: await file.text(), name: file.name });
      } else {
        error = 'Use a photo (JPG, PNG, WebP), a PDF, or a text/CSV file.';
      }
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not open that file.';
      step = 'pick';
    }
  }

  function readPasted() {
    const text = pasted.trim();
    if (!text) return;
    fileName = 'Pasted text';
    read({ kind: 'text', text });
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    dragOver = false;
    handleFile(e.dataTransfer?.files?.[0]);
  }

  function toggleAll(on: boolean) {
    for (const r of rows) r.selected = on;
  }

  function categoriesFor(type: 'income' | 'expense') {
    return categories.filter((c) => c.type === type || c.type === 'both');
  }

  async function save() {
    if (selected.length === 0 || saving) return;
    const bad = selected.find((r) => !r.description.trim() || !(Number(r.amount) > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date));
    if (bad) {
      toasts.warning('Check the rows', 'Each row needs a date, a description and an amount above zero.');
      return;
    }
    saving = true;
    try {
      const res = await api.imports.commit({
        transactions: selected.map((r) => ({
          date: r.date,
          type: r.type,
          amount: Number(r.amount),
          currency: r.currency,
          description: r.description.trim(),
          notes: r.notes,
          tags: r.tags ?? [],
          categoryId: r.categoryId || null,
          paymentMethodId: r.paymentMethodId || null,
        })),
        // The user already chose which rows to keep
        options: { skipDuplicates: false },
      });
      toasts.success(`Added ${res.imported} transaction${res.imported === 1 ? '' : 's'}`);
      onSuccess?.();
      onclose();
    } catch (err) {
      toasts.error('Could not add transactions', err instanceof Error ? err.message : undefined);
    } finally {
      saving = false;
    }
  }
</script>

<Modal {open} title={step === 'review' ? 'Check and add' : 'Import a receipt or statement'} {onclose} size="lg">
  {#if step === 'pick'}
    <div class="pick">
      <button
        type="button"
        class="drop"
        class:over={dragOver}
        onclick={() => fileInput?.click()}
        ondragover={(e) => { e.preventDefault(); dragOver = true; }}
        ondragleave={() => (dragOver = false)}
        ondrop={onDrop}
      >
        <span class="drop-ic" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/></svg>
        </span>
        <span class="drop-title">Choose a photo, PDF or file</span>
        <span class="drop-sub">A receipt photo, an e-receipt, or a bank or e-wallet statement · up to {MAX_FILE_MB} MB</span>
      </button>
      <input
        bind:this={fileInput}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.pdf,.txt,.csv,.tsv,.json,text/plain,text/csv"
        class="sr-only"
        onchange={(e) => handleFile((e.target as HTMLInputElement).files?.[0])}
      />

      <div class="or"><span>or paste text</span></div>
      <textarea class="form-input paste" rows="4" placeholder="Paste a statement, an email receipt, or a list of transactions" bind:value={pasted}></textarea>
      <div class="paste-actions">
        <button class="btn btn-secondary btn-sm" disabled={!pasted.trim()} onclick={readPasted}>Read text</button>
      </div>

      {#if error}<p class="err" role="alert">{error}</p>{/if}
      <p class="privacy">The file is sent to the AI provider you set up in Settings so it can be read. Nothing is saved until you add it.</p>
    </div>

  {:else if step === 'reading'}
    <div class="reading" role="status">
      <LoadingSpinner size={26} />
      <div class="reading-title">Reading {fileName || 'your file'}…</div>
      <div class="reading-sub">Long statements can take up to a minute.</div>
    </div>

  {:else}
    <div class="review">
      <div class="review-head">
        <label class="check-all">
          <input type="checkbox" checked={selected.length === rows.length} onchange={(e) => toggleAll((e.target as HTMLInputElement).checked)} />
          {rows.length} found{#if rows.some((r) => r.duplicate)} · possible duplicates are unticked{/if}
        </label>
        <span class="review-total" class:income={selectedTotal >= 0}>{selectedTotal >= 0 ? '+' : '−'}{money(Math.abs(selectedTotal), rows[0]?.currency)}</span>
      </div>
      <ul class="rows">
        {#each rows as r, i}
          <li class="row" class:off={!r.selected}>
            <input type="checkbox" bind:checked={r.selected} aria-label="Include row {i + 1}" />
            <div class="row-fields">
              <input class="form-input f-desc" bind:value={r.description} aria-label="Description" />
              <div class="row-line">
                <input class="form-input f-date" type="date" bind:value={r.date} aria-label="Date" />
                <select class="form-input f-cat" bind:value={r.categoryId} aria-label="Category">
                  <option value={null}>No category</option>
                  {#each categoriesFor(r.type) as c}<option value={c.id}>{c.name}</option>{/each}
                </select>
                {#if r.duplicate}<span class="dup">Possible duplicate</span>{/if}
              </div>
              {#if r.notes}<div class="row-notes">{r.notes}</div>{/if}
            </div>
            <div class="row-amt">
              <button type="button" class="sign" class:income={r.type === 'income'} onclick={() => (r.type = r.type === 'income' ? 'expense' : 'income')} title="Switch income / expense" aria-label={r.type === 'income' ? 'Income: switch to expense' : 'Expense: switch to income'}>
                {r.type === 'income' ? '+' : '−'}
              </button>
              <input class="form-input f-amt" type="number" min="0.01" step="0.01" bind:value={r.amount} aria-label="Amount" />
              <span class="cur">{r.currency}</span>
            </div>
          </li>
        {/each}
      </ul>
    </div>
  {/if}

  {#snippet footer()}
    {#if step === 'review'}
      <button class="btn btn-secondary" onclick={() => (step = 'pick')} disabled={saving}>Back</button>
      <button class="btn btn-primary" onclick={save} disabled={saving || selected.length === 0}>
        {#if saving}<LoadingSpinner size={14} color="currentColor" />{/if}
        Add {selected.length} transaction{selected.length === 1 ? '' : 's'}
      </button>
    {:else}
      <button class="btn btn-secondary" onclick={onclose}>Cancel</button>
    {/if}
  {/snippet}
</Modal>

<style>
  .pick { display: flex; flex-direction: column; gap: 12px; }
  .drop {
    display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center;
    padding: 28px 16px; border-radius: 20px;
    border: 2px dashed var(--color-border-strong); background: var(--color-bg-elevated);
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }
  .drop:hover, .drop.over { border-color: var(--color-accent); background: var(--color-accent-subtle); }
  .drop:focus-visible { outline: none; box-shadow: var(--ring); }
  .drop-ic { width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: var(--color-bg-card); color: var(--color-accent); }
  .drop-title { font-weight: 800; color: var(--color-text-primary); }
  .drop-sub { font-size: 0.821rem; color: var(--color-text-muted); font-weight: 500; }
  .or { display: flex; align-items: center; gap: 10px; color: var(--color-text-muted); font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
  .or::before, .or::after { content: ''; flex: 1; height: 1px; background: var(--color-border); }
  .paste { resize: vertical; min-height: 84px; font: inherit; }
  .paste-actions { display: flex; justify-content: flex-end; }
  .err { margin: 0; padding: 10px 12px; border-radius: 12px; background: var(--color-expense-subtle); color: var(--color-expense); font-size: 0.857rem; font-weight: 600; }
  .privacy { margin: 0; font-size: 0.75rem; color: var(--color-text-muted); }

  .reading { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 40px 0; text-align: center; color: var(--color-accent); }
  .reading-title { font-weight: 800; color: var(--color-text-primary); }
  .reading-sub { font-size: 0.821rem; color: var(--color-text-muted); }

  .review { display: flex; flex-direction: column; gap: 10px; }
  .review-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 0.857rem; font-weight: 700; color: var(--color-text-secondary); }
  .check-all { display: inline-flex; align-items: center; gap: 8px; }
  .review-total { font-weight: 800; color: var(--color-expense); }
  .review-total.income { color: var(--color-income); }
  .rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: min(55vh, 520px); overflow-y: auto; }
  .row { display: flex; align-items: flex-start; gap: 10px; padding: 10px; border-radius: 14px; background: var(--color-bg-elevated); }
  .row.off { opacity: 0.55; }
  .row > input[type='checkbox'] { margin-top: 12px; flex-shrink: 0; }
  .row-fields { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .row-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .f-desc { font-weight: 700; }
  .f-date { width: 150px; }
  .f-cat { width: 170px; }
  .row :global(.form-input) { height: 36px; padding: 0 10px; font-size: 0.857rem; }
  .dup { font-size: 0.714rem; font-weight: 800; color: var(--color-warning); background: var(--color-warning-subtle); padding: 2px 8px; border-radius: 999px; }
  .row-notes { font-size: 0.75rem; color: var(--color-text-muted); }
  .row-amt { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .sign { width: 28px; height: 36px; border-radius: 10px; font-weight: 800; font-size: 1rem; background: var(--color-expense-subtle); color: var(--color-expense); }
  .sign.income { background: var(--color-income-subtle); color: var(--color-income); }
  .f-amt { width: 100px; text-align: right; }
  .cur { font-size: 0.714rem; font-weight: 800; color: var(--color-text-muted); width: 30px; }

  @media (max-width: 640px) {
    .row { flex-wrap: wrap; }
    .row-amt { margin-left: 30px; }
    .f-date, .f-cat { width: auto; flex: 1; min-width: 120px; }
  }
</style>
