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
      <span class="toast-timer" style="animation-duration:{toast.duration ?? (toast.type === 'error' ? 6000 : 4000)}ms" aria-hidden="true"></span>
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
    gap: 10px;
    pointer-events: none;
  }

  .toast {
    position: relative;
    overflow: hidden;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 14px 12px 12px;
    border-radius: 22px;
    background: var(--color-primary);
    color: var(--color-on-primary);
    border: 0;
    box-shadow: var(--shadow-lg);
    min-width: 300px;
    max-width: 400px;
    pointer-events: all;
    animation: toastIn 0.45s var(--ease-spring) both;
  }
  @keyframes toastIn { from { opacity: 0; transform: translateY(16px) scale(0.92); } to { opacity: 1; transform: none; } }

  .toast-icon {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    animation: iconPop 0.5s var(--ease-spring) 0.1s both;
  }
  @keyframes iconPop { from { transform: scale(0) rotate(-45deg); } to { transform: none; } }
  .toast-success .toast-icon { background: #2FB38A; color: #fff; }
  .toast-error .toast-icon { background: var(--color-coral); color: #fff; }
  .toast-warning .toast-icon { background: #F5B942; color: #3a2600; }
  .toast-info .toast-icon { background: #5B8DD6; color: #fff; }

  .toast-content { flex: 1; min-width: 0; }
  .toast-title { font-size: 0.929rem; font-weight: 800; letter-spacing: -0.01em; }
  .toast-message { font-size: 0.821rem; opacity: 0.7; margin-top: 1px; font-weight: 500; }

  .toast-timer {
    position: absolute;
    left: 0; bottom: 0;
    height: 3px; width: 100%;
    background: currentColor;
    opacity: 0.18;
    transform-origin: left;
    animation: timer linear forwards;
  }
  @keyframes timer { from { transform: scaleX(1); } to { transform: scaleX(0); } }

  .toast-close {
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    color: inherit;
    opacity: 0.55;
    flex-shrink: 0;
    transition: opacity 0.15s ease, background-color 0.15s ease, transform 0.25s var(--ease-spring);
    background: none;
    border: none;
    cursor: pointer;
  }
  .toast-close:hover { opacity: 1; background: color-mix(in srgb, currentColor 14%, transparent); transform: rotate(90deg); }

  @media (max-width: 768px) {
    .toaster-mobile {
      top: calc(env(safe-area-inset-top, 0px) + 8px);
      bottom: auto !important;
      left: 12px;
      right: 12px;
      align-items: stretch;
    }
    .toast-mobile { min-width: 0; max-width: none; width: 100%; }
  }
</style>
