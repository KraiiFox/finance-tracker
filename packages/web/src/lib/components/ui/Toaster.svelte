<script lang="ts">
  import { toasts } from '$lib/stores';

  let isMobile = $state(false);
  $effect(() => {
    const mq = typeof window !== 'undefined' && window.matchMedia?.('(max-width: 768px)');
    if (mq) {
      isMobile = mq.matches;
      const fn = () => (isMobile = mq.matches);
      mq.addEventListener?.('change', fn);
      return () => mq.removeEventListener?.('change', fn);
    }
  });
</script>

<div class="toaster" class:toaster-mobile={isMobile}>
  {#each $toasts as toast (toast.id)}
    <div class:toast class={['toast', `toast-${toast.type}`, isMobile ? 'toast-mobile' : ''].join(' ')}>
      <div class="toast-icon">
        {#if toast.type === 'success'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        {:else if toast.type === 'error'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
        {:else if toast.type === 'warning'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
            <line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
        {:else}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <circle cx="12" cy="12" r="10" /><line x1="12" y1="16" x2="12" y2="12" /><line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
        {/if}
      </div>
      <div class="toast-content">
        <div class="toast-title">{toast.title}</div>
        {#if toast.message}<div class="toast-message">{toast.message}</div>{/if}
      </div>
      <button class="toast-close" onclick={() => toasts.remove(toast.id)} aria-label="Dismiss toast" title="Dismiss">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  {/each}
</div>

<style>
  .toaster {
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 9999;
    display: flex;
    flex-direction: column;
    gap: 8px;
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--radius-lg);
    background: var(--color-bg-card);
    border: 1px solid var(--color-border-strong);
    box-shadow: var(--shadow-lg);
    min-width: 280px;
    max-width: 380px;
    pointer-events: all;
  }

  .toast-success { border-left: 3px solid var(--color-income); }
  .toast-error { border-left: 3px solid var(--color-expense); }
  .toast-warning { border-left: 3px solid var(--color-warning); }
  .toast-info { border-left: 3px solid var(--color-accent); }

  .toast-icon {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .toast-success .toast-icon { background: var(--color-income-subtle); color: var(--color-income); }
  .toast-error .toast-icon { background: var(--color-expense-subtle); color: var(--color-expense); }
  .toast-warning .toast-icon { background: var(--color-warning-subtle); color: var(--color-warning); }
  .toast-info .toast-icon { background: var(--color-accent-subtle); color: var(--color-accent); }

  .toast-content { flex: 1; min-width: 0; }
  .toast-title { font-size: 0.886rem; font-weight: 600; color: var(--color-text-primary); }
  .toast-message { font-size: 0.786rem; color: var(--color-text-secondary); margin-top: 2px; }

  .toast-close {
    color: var(--color-text-muted);
    flex-shrink: 0;
    transition: color var(--transition);
    padding: 2px;
    cursor: pointer;
    background: none;
    border: none;
  }
  .toast-close:hover { color: var(--color-text-primary); }

  /* ── Mobile: native notification behavior (top of screen, inset) ── */
  @media (max-width: 768px) {
    .toaster-mobile {
      top: calc(env(safe-area-inset-top, 0px) + 8px);
      bottom: auto !important;
      left: 12px;
      right: 12px;
      align-items: stretch;
    }

    .toast-mobile {
      min-width: 0;
      max-width: none;
      width: 100%;
      border-left-width: 3px;
      border-radius: var(--radius-lg);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.5);
    }
  }
</style>