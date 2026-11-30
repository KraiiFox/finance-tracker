<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { Category } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import CategoryModal from '$lib/components/ui/CategoryModal.svelte';
  import CategoryIcon from '$lib/components/ui/CategoryIcon.svelte';

  let loading = $state(true);
  let categories = $state<Category[]>([]);
  let showModal = $state(false);
  let editingCat = $state<Category | null>(null);
  let showDeleteModal = $state(false);
  let deletingId = $state('');
  let saving = $state(false);

  const PRESET_COLORS = [
    '#0F6B50', '#15803D', '#4D7C0F', '#A16207', '#C2410C', '#B91C1C', '#9D174D',
    '#7C5C9E', '#3A64A8', '#0369A1', '#0F766E', '#475569', '#78716C', '#854D0E',
  ];

  const ICONS = [
    'home','car','utensils','heart-pulse','clapperboard','shopping-bag',
    'zap','repeat','book-open','plane','briefcase','laptop','trending-up',
    'plus-circle','circle-ellipsis','wallet','coffee','music','tv','gamepad-2',
    'gift','phone','wifi','fuel','bus','train','ship','camera','dumbbell',
  ];

  let form = $state({
    name: '',
    icon: 'circle',
    color: '#0F6B50',
    type: 'expense' as 'expense' | 'income' | 'both',
  });

  async function load() {
    loading = true;
    try { categories = await api.categories.list(); }
    catch (err: unknown) { toasts.error('Failed to load categories'); }
    finally { loading = false; }
  }

  onMount(load);

  function openAdd() {
    editingCat = null;
    showModal = true;
  }

  function openEdit(cat: Category) {
    editingCat = cat;
    showModal = true;
  }

  async function handleDelete() {
    try {
      await api.categories.delete(deletingId);
      toasts.success('Category deleted');
      showDeleteModal = false;
      await load();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed';
      if (msg.includes('in use')) toasts.error('Cannot delete', 'This category has transactions associated with it.');
      else toasts.error('Failed', msg);
      showDeleteModal = false;
    }
  }

  let expenseCategories = $derived(categories.filter(c => c.type === 'expense'));
  let incomeCategories = $derived(categories.filter(c => c.type === 'income'));
  let bothCategories = $derived(categories.filter(c => c.type === 'both'));
</script>



<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Categories</h1>
      <p>The labels every transaction, budget and report is organised by.</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        New category
      </button>
    </div>
  </div>

  {#if loading}
    <div class="flex items-center justify-center" style="padding:64px;"><LoadingSpinner size={28} /></div>
  {:else}
    <div class="cat-columns">
      {#each [{ label: 'Spending', items: expenseCategories, tone: 'expense' }, { label: 'Income', items: incomeCategories, tone: 'income' }, { label: 'Either way', items: bothCategories, tone: 'both' }] as group}
        <section class="cat-col panel">
          <div class="col-head">
            <h2>{group.label}</h2>
            <span class="count">{group.items.length}</span>
          </div>
          {#if group.items.length === 0}
            <p class="none">None yet.</p>
          {:else}
            <ul class="cat-list">
              {#each group.items as cat, i (cat.id)}
                <li class="cat-row" style="animation-delay:{i * 28}ms">
                  <CategoryIcon icon={cat.icon} color={cat.color} size={38} />
                  <span class="cat-name truncate">{cat.name}</span>
                  <span class="cat-acts">
                    <button class="icon-act" onclick={() => openEdit(cat)} title="Edit category" aria-label="Edit category">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                    </button>
                    <button class="icon-act danger" onclick={() => { deletingId = cat.id; showDeleteModal = true; }} title="Delete category" aria-label="Delete category">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /></svg>
                    </button>
                  </span>
                </li>
              {/each}
            </ul>
          {/if}
        </section>
      {/each}
    </div>
  {/if}
</div>

<!-- Modal: Create / Edit Category -->
<CategoryModal
  open={showModal}
  categoryToEdit={editingCat}
  onclose={() => (showModal = false)}
  onSuccess={load}
/>

<Modal open={showDeleteModal} title="Delete Category" onclose={() => showDeleteModal = false} size="sm">
  <p>Are you sure you want to delete this category? Transactions using it will become uncategorized.</p>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showDeleteModal = false}>Cancel</button>
    <button class="btn btn-danger-solid" onclick={handleDelete}>Delete</button>
  {/snippet}
</Modal>

<style>
  .cat-columns { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; align-items: start; }
  .col-head { display: flex; align-items: center; justify-content: space-between; padding-bottom: 8px; }
  .col-head h2 { font-weight: 800; font-size: 1.286rem; letter-spacing: -0.025em; }
  .count { font-size: 0.821rem; font-weight: 800; color: var(--color-text-secondary); background: var(--color-bg-elevated); padding: 3px 10px; border-radius: 999px; font-variant-numeric: tabular-nums; }
  .none { padding: 16px 0; font-size: 0.893rem; color: var(--color-text-muted); }
  .cat-list { list-style: none; isolation: isolate; }
  .cat-row {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 0;
    animation: fadeIn 0.3s var(--ease-out) both;
  }
  .cat-row::before { content: ''; position: absolute; inset: 0 -10px; border-radius: 16px; background: var(--color-bg-hover); opacity: 0; transition: opacity 0.15s ease; z-index: -1; }
  .cat-row:hover::before { opacity: 1; }
  .cat-row :global(> :first-child) { transition: transform 0.25s var(--ease-spring); }
  .cat-row:hover :global(> :first-child) { transform: scale(1.08) rotate(-4deg); }
  .cat-name { flex: 1; font-size: 0.964rem; font-weight: 700; }
  .cat-acts { display: flex; gap: 2px; }
  .icon-act { width: 32px; height: 32px; display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; color: var(--color-text-muted); opacity: 0; transition: opacity 0.15s ease, background-color var(--transition-fast), color var(--transition-fast); }
  .cat-row:hover .icon-act, .cat-row:focus-within .icon-act { opacity: 1; }
  .icon-act:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .icon-act.danger:hover { background: var(--color-expense-subtle); color: var(--color-expense); }
  @media (max-width: 1000px) { .cat-columns { grid-template-columns: 1fr 1fr; } }
  @media (max-width: 680px) { .cat-columns { grid-template-columns: 1fr; gap: 32px; } .icon-act { opacity: 1; } }
</style>
