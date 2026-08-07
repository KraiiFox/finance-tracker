<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { Category } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';

  let loading = $state(true);
  let categories = $state<Category[]>([]);
  let showModal = $state(false);
  let editingCat = $state<Category | null>(null);
  let showDeleteModal = $state(false);
  let deletingId = $state('');
  let saving = $state(false);

  const PRESET_COLORS = [
    '#6366F1','#10B981','#F59E0B','#EF4444','#0EA5E9','#8B5CF6',
    '#EC4899','#14B8A6','#F97316','#84CC16','#22D3EE','#A855F7',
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
    color: '#6366F1',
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
    form = { name: '', icon: 'circle', color: '#6366F1', type: 'expense' };
    showModal = true;
  }

  function openEdit(cat: Category) {
    editingCat = cat;
    form = { name: cat.name, icon: cat.icon, color: cat.color, type: cat.type };
    showModal = true;
  }

  async function handleSave() {
    if (!form.name) return;
    saving = true;
    try {
      if (editingCat) { await api.categories.update(editingCat.id, form); toasts.success('Category updated'); }
      else { await api.categories.create(form); toasts.success('Category created'); }
      showModal = false; await load();
    } catch (err: unknown) { toasts.error('Failed', err instanceof Error ? err.message : ''); }
    finally { saving = false; }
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

<svelte:head><title>Categories — Finance Tracker</title></svelte:head>

<div class="page">
  <div class="page-header">
    <div class="page-title">
      <h1>Categories</h1>
      <p>Organize your transactions with categories</p>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" onclick={openAdd}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        New Category
      </button>
    </div>
  </div>

  {#if loading}
    <div class="flex items-center justify-center" style="padding:64px;"><LoadingSpinner size={32} /></div>
  {:else}
    {#each [{ label: 'Expense', items: expenseCategories, badge: 'badge-expense' }, { label: 'Income', items: incomeCategories, badge: 'badge-income' }, { label: 'Both', items: bothCategories, badge: 'badge-default' }] as group}
      {#if group.items.length > 0}
        <div>
          <div class="group-header">
            <h2>{group.label}</h2>
            <span class="badge {group.badge}">{group.items.length}</span>
          </div>
          <div class="grid-auto stagger" style="margin-top:12px;">
            {#each group.items as cat}
              <div class="cat-card">
                <div class="cat-icon" style="background:{cat.color}20;color:{cat.color};">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10" />
                  </svg>
                </div>
                <div class="cat-info">
                  <div style="font-weight:600;font-size:0.929rem;">{cat.name}</div>
                  <div class="text-muted text-xs">{cat.type}</div>
                </div>
                <div class="cat-actions">
                  <button class="btn btn-ghost btn-icon-sm" onclick={() => openEdit(cat)}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                  </button>
                  <button class="btn btn-ghost btn-icon-sm" style="color:var(--color-expense);" onclick={() => { deletingId = cat.id; showDeleteModal = true; }}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6" /><path d="M14 11v6" /><path d="M9 6V4h6v2" /></svg>
                  </button>
                </div>
              </div>
            {/each}
          </div>
        </div>
      {/if}
    {/each}
  {/if}
</div>

<Modal open={showModal} title={editingCat ? 'Edit Category' : 'New Category'} onclose={() => showModal = false}>
  <div class="flex-col gap-4">
    <div class="form-group">
      <label class="form-label">Name</label>
      <input type="text" class="form-input" placeholder="Category name" bind:value={form.name} />
    </div>
    <div class="form-group">
      <label class="form-label">Type</label>
      <div class="tabs">
        <button class="tab" class:active={form.type === 'expense'} onclick={() => form.type = 'expense'}>Expense</button>
        <button class="tab" class:active={form.type === 'income'} onclick={() => form.type = 'income'}>Income</button>
        <button class="tab" class:active={form.type === 'both'} onclick={() => form.type = 'both'}>Both</button>
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Color</label>
      <div class="color-grid">
        {#each PRESET_COLORS as color}
          <button
            class="color-swatch"
            class:selected={form.color === color}
            style="background:{color};"
            onclick={() => form.color = color}
          ></button>
        {/each}
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Preview</label>
      <div class="cat-preview">
        <div class="cat-icon" style="background:{form.color}20;color:{form.color};width:40px;height:40px;">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" /></svg>
        </div>
        <span style="font-weight:500;">{form.name || 'Category name'}</span>
      </div>
    </div>
  </div>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showModal = false}>Cancel</button>
    <button class="btn btn-primary" onclick={handleSave} disabled={saving}>
      {#if saving}<LoadingSpinner size={14} color="#fff" />{/if}
      {editingCat ? 'Save' : 'Create'}
    </button>
  {/snippet}
</Modal>

<Modal open={showDeleteModal} title="Delete Category" onclose={() => showDeleteModal = false} size="sm">
  <p>Are you sure you want to delete this category? Transactions using it will become uncategorized.</p>
  {#snippet footer()}
    <button class="btn btn-secondary" onclick={() => showDeleteModal = false}>Cancel</button>
    <button class="btn btn-danger" onclick={handleDelete}>Delete</button>
  {/snippet}
</Modal>

<style>
  .group-header { display: flex; align-items: center; gap: 10px; }
  .cat-card {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    padding: 14px 16px;
    display: flex;
    align-items: center;
    gap: 12px;
    transition: border-color var(--transition);
  }
  .cat-card:hover { border-color: var(--color-border-strong); }
  .cat-icon {
    width: 36px;
    height: 36px;
    border-radius: var(--radius);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .cat-info { flex: 1; min-width: 0; }
  .cat-actions { display: flex; gap: 2px; }
  .color-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; }
  .color-swatch {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    cursor: pointer;
    border: 2px solid transparent;
    transition: transform var(--transition), border-color var(--transition);
  }
  .color-swatch:hover { transform: scale(1.15); }
  .color-swatch.selected { border-color: white; transform: scale(1.15); }
  .cat-preview { display: flex; align-items: center; gap: 10px; padding: 12px; background: var(--color-bg-elevated); border-radius: var(--radius); }
</style>
