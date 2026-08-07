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
  <div style="padding: 16px 0 8px;">
    <p style="font-size: 0.886rem; color: var(--color-text-secondary); line-height: 1.5;">{message}</p>
  </div>
  {#snippet footer()}
    <button type="button" class="btn btn-secondary" onclick={oncancel} disabled={loading}>
      {cancelText}
    </button>
    <button
      type="button"
      class="btn {variant === 'danger' ? 'btn-danger' : 'btn-primary'}"
      onclick={onconfirm}
      disabled={loading}
    >
      {loading ? 'Processing...' : confirmText}
    </button>
  {/snippet}
</Modal>
