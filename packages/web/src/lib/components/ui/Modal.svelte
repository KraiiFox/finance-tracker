<script lang="ts">
  import { vibrate } from './nativeFx';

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

  // DOM lifecycle: mounted keeps it in the tree while CSS animations play
  // intro/outro; closing drives the CSS-only exit for X / backdrop / Escape.
  let mounted = $state(false);
  let closing = $state(false);
  let dragClosing = false; // drag-dismiss animates off-screen manually

  $effect(() => {
    if (open) {
      mounted = true;
      closing = false;
    } else if (mounted && !dragClosing) {
      closing = true;
      const t = setTimeout(() => {
        closing = false;
        mounted = false;
      }, 240);
      return () => clearTimeout(t);
    }
  });

  // Swipe down anywhere on the mobile sheet (when scroll is at top) to dismiss.
  let sheetEl: HTMLDivElement | undefined = $state();
  let overlayEl: HTMLDivElement | undefined = $state();
  let modalBodyEl: HTMLDivElement | undefined = $state();

  let dragging = false;
  let startY = 0;
  let startX = 0;
  let dragY = 0;
  let lastDY = 0;
  let lastT = 0;
  let velocity = 0;
  let initialScrollTop = 0;

  function isMobile() {
    return typeof window !== 'undefined' && window.innerWidth <= 768;
  }

  function onTouchStart(e: TouchEvent) {
    if (!isMobile()) return;
    if (e.touches.length > 1) return;
    const t = e.touches[0];
    startY = t.clientY;
    startX = t.clientX;
    dragY = 0;
    lastDY = 0;
    velocity = 0;
    lastT = performance.now();
    initialScrollTop = modalBodyEl?.scrollTop ?? sheetEl?.scrollTop ?? 0;
    dragging = false;
  }

  function onTouchMove(e: TouchEvent) {
    if (!isMobile() || !sheetEl) return;
    const t = e.touches[0];
    const dy = t.clientY - startY;
    const dx = t.clientX - startX;
    const currentScroll = modalBodyEl?.scrollTop ?? sheetEl?.scrollTop ?? 0;

    if (!dragging) {
      if (initialScrollTop <= 0 && currentScroll <= 0 && dy > 4 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        dragging = true;
        if (sheetEl) sheetEl.style.animation = 'none';
        if (overlayEl) overlayEl.style.animation = 'none';
      } else {
        return;
      }
    }

    if (dragging) {
      if (e.cancelable) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (modalBodyEl) modalBodyEl.scrollTop = 0;
      if (sheetEl) sheetEl.scrollTop = 0;

      const now = performance.now();
      velocity = (dy - lastDY) / Math.max(now - lastT, 1);
      lastT = now;
      lastDY = dy;

      const raw = Math.max(0, dy);
      dragY = raw < 140 ? raw : 140 + (raw - 140) * 0.3;

      sheetEl.style.transition = 'none';
      sheetEl.style.transform = `translateY(${dragY}px)`;
      sheetEl.style.opacity = String(Math.max(1 - dragY / 520, 0.55));
    }
  }

  function onTouchEnd() {
    if (!dragging) return;
    dragging = false;

    const shouldClose = dragY > 80 || (velocity > 0.35 && dragY > 15);

    if (shouldClose) {
      dragClosing = true;
      vibrate(10);
      if (sheetEl) {
        sheetEl.style.transition = 'transform 220ms var(--ease-ios), opacity 200ms ease';
        sheetEl.style.transform = 'translateY(calc(100% + 40px))';
        sheetEl.style.opacity = '0';
      }
      if (overlayEl) {
        overlayEl.style.transition = 'opacity 200ms linear';
        overlayEl.style.opacity = '0';
      }
      setTimeout(() => {
        onclose?.();
        mounted = false;
        closing = false;
        dragClosing = false;
      }, 200);
    } else {
      if (sheetEl) {
        sheetEl.style.transition = 'transform 280ms var(--ease-ios), opacity 280ms var(--ease-ios)';
        sheetEl.style.transform = '';
        sheetEl.style.opacity = '';
      }
    }

    dragY = 0;
    velocity = 0;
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

{#if mounted}
  <div
    class="modal-overlay"
    class:closing={closing}
    use:mountToBody
    bind:this={overlayEl}
    role="presentation"
    onclick={(e) => e.target === e.currentTarget && onclose?.()}
  >
    <div
      bind:this={sheetEl}
      class="modal"
      class:closing={closing}
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title-heading"
      style="max-width: {maxWidths[size]}"
      ontouchstart={onTouchStart}
      ontouchmove={onTouchMove}
      ontouchend={onTouchEnd}
      ontouchcancel={onTouchEnd}
    >
      <div
        class="mobile-sheet-handle-wrapper"
        role="button"
        aria-label="Drag down to close"
        tabindex="0"
        onkeydown={(e) => e.key === 'Enter' && onclose?.()}
        onclick={(e) => e.stopPropagation()}
      >
        <div class="mobile-sheet-handle"></div>
      </div>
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
      <div class="modal-body" bind:this={modalBodyEl}>
        {@render children()}
      </div>
      {#if footer}
        <div class="modal-footer">{@render footer()}</div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .mobile-sheet-handle-wrapper {
    display: none;
  }

  .mobile-sheet-handle {
    display: none;
  }

  /* CSS-driven exit for X / backdrop / Escape dismissals */
  .modal-overlay.closing {
    animation: modalFadeOut 0.22s var(--ease-ios) forwards;
  }

  .modal.closing {
    animation: modalSlideDown 0.24s var(--ease-ios) forwards;
  }

  @keyframes modalFadeOut {
    to { opacity: 0; }
  }

  @keyframes modalSlideDown {
    from { opacity: 1; transform: translateY(0); }
    to { opacity: 0; transform: translateY(100%); }
  }

  @media (max-width: 768px) {
    .mobile-sheet-handle-wrapper {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      padding: 4px 0 10px 0;
      cursor: grab;
      touch-action: none;
    }

    .mobile-sheet-handle {
      display: block;
      width: 56px;
      height: 5px;
      background: var(--color-border-strong);
      border-radius: 3px;
    }
    .mobile-sheet-handle-wrapper:active .mobile-sheet-handle { background: var(--color-text-muted); }

    .modal-body {
      overflow-y: auto;
      overscroll-behavior-y: contain;
      max-height: calc(74vh - 64px - env(safe-area-inset-bottom, 0px));
      padding-bottom: 12px;
      -webkit-overflow-scrolling: touch;
    }
  }
</style>