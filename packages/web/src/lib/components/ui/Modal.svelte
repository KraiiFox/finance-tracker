<script lang="ts">
  import { fade, fly } from 'svelte/transition';

  interface Props {
    open: boolean;
    title: string;
    onclose?: () => void;
    children: import('svelte').Snippet;
    footer?: import('svelte').Snippet;
    size?: 'sm' | 'md' | 'lg';
  }

  let { open, title, onclose, children, footer, size = 'md' }: Props = $props();

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && onclose) onclose();
  }

  const maxWidths = { sm: '400px', md: '520px', lg: '720px' };

  // Swipe down on the mobile sheet handle to dismiss
  let sheetEl: HTMLDivElement | undefined = $state();
  let dragging = false;
  let startY = 0;
  let dragY = 0;

  function onDragStart(e: PointerEvent) {
    if (typeof window !== 'undefined' && window.innerWidth > 768) return;
    dragging = true;
    startY = e.clientY;
    dragY = 0;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onDragMove(e: PointerEvent) {
    if (!dragging || !sheetEl) return;
    dragY = Math.max(0, e.clientY - startY);
    sheetEl.style.transition = 'none';
    sheetEl.style.transform = `translateY(${dragY}px)`;
    sheetEl.style.opacity = String(Math.max(1 - dragY / 400, 0.5));
  }

  function onDragEnd() {
    if (!dragging) return;
    dragging = false;
    if (sheetEl) {
      sheetEl.style.transform = '';
      sheetEl.style.opacity = '';
      sheetEl.style.transition = '';
    }
    if (dragY > 90 && onclose) onclose();
    dragY = 0;
  }

  // Teleport the overlay to <body> so it is never clipped or boxed in by a
  // transformed/fixed/overflow scroll container (e.g. .main-content), which on
  // iOS Safari otherwise traps page modals behind the bottom navigation bar.
  function mountToBody(node: HTMLElement) {
    document.body.appendChild(node);
    return {
      destroy() {
        if (node.parentNode === document.body) node.remove();
      },
    };
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div class="modal-overlay" use:mountToBody transition:fade={{ duration: 160 }} role="presentation" onclick={(e) => e.target === e.currentTarget && onclose?.()}>
    <div
      bind:this={sheetEl}
      class="modal"
      transition:fly={{ y: 32, duration: 160 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title-heading"
      style="max-width: {maxWidths[size]}"
    >
      <div
        class="mobile-sheet-handle"
        role="button"
        aria-label="Close"
        tabindex="0"
        onpointerdown={onDragStart}
        onpointermove={onDragMove}
        onpointerup={onDragEnd}
        onpointercancel={onDragEnd}
        onkeydown={(e) => e.key === 'Enter' && onclose?.()}
        onclick={(e) => e.stopPropagation()}
      ></div>
      <div class="modal-header">
        <h3 id="modal-title-heading">{title}</h3>
        {#if onclose}
          <button class="btn btn-ghost btn-icon" onclick={onclose} aria-label="Close modal" title="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        {/if}
      </div>
      <div class="modal-body">
        {@render children()}
      </div>
      {#if footer}
        <div class="modal-footer">{@render footer()}</div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .mobile-sheet-handle {
    display: none;
  }

  @media (max-width: 768px) {
    .mobile-sheet-handle {
      display: block;
      width: 56px;
      height: 5px;
      background: var(--color-border-strong);
      border-radius: 3px;
      margin: 0 auto 10px auto;
      touch-action: none;
      cursor: ns-resize;
    }

    .modal-body {
      overflow-y: auto;
      max-height: calc(72vh - 64px - env(safe-area-inset-bottom, 0px));
      padding-bottom: 12px;
      -webkit-overflow-scrolling: touch;
    }
  }
</style>
