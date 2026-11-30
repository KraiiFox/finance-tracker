<script lang="ts">
  import Modal from './Modal.svelte';

  interface Props {
    open: boolean;
    title?: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    variant?: 'danger' | 'warning' | 'primary';
    loading?: boolean;
    onconfirm: () => void;
    oncancel: () => void;
  }

  let {
    open,
    title = 'Confirm Action',
    message,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    variant = 'danger',
    loading = false,
    onconfirm,
    oncancel,
  }: Props = $props();
</script>

<Modal {open} {title} onclose={oncancel} size="sm">
  <div class="confirm-body">
    <span class="confirm-ic {variant}" aria-hidden="true">
      {#if variant === 'danger'}
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>
      {:else}
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 8v5M12 17h.01"/></svg>
      {/if}
    </span>
    <p>{message}</p>
  </div>
  {#snippet footer()}
    <button type="button" class="btn btn-secondary" onclick={oncancel} disabled={loading}>
      {cancelText}
    </button>
    <button
      type="button"
      class="btn {variant === 'danger' ? 'btn-danger-solid' : 'btn-primary'}"
      aria-busy={loading}
      onclick={onconfirm}
      disabled={loading}
    >
      {loading ? 'Working…' : confirmText}
    </button>
  {/snippet}
</Modal>

<style>
  .confirm-body { display: flex; gap: 14px; align-items: flex-start; padding: 2px 0 4px; }
  .confirm-ic {
    width: 44px; height: 44px; border-radius: 50%; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    background: var(--color-warning-subtle); color: var(--color-warning);
    animation: shakeIn 0.5s var(--ease-spring) 0.1s both;
  }
  .confirm-ic.danger { background: var(--color-expense-subtle); color: var(--color-expense); }
  @keyframes shakeIn { 0% { transform: scale(0.4) rotate(-20deg); opacity: 0; } 60% { transform: scale(1.08) rotate(6deg); opacity: 1; } 100% { transform: none; } }
  .confirm-body p { font-size: 0.964rem; color: var(--color-text-secondary); line-height: 1.55; font-weight: 500; padding-top: 10px; }
</style>
