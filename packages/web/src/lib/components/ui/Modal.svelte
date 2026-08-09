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

  // Swipe down on the mobile sheet handle to dismiss.
  let sheetEl: HTMLDivElement | undefined = $state();
  let overlayEl: HTMLDivElement | undefined = $state();
  let dragging = false;
  let startY = 0;
  let dragY = 0;
  let lastDY = 0;
  let lastT = 0;
  let velocity = 0;

  function isMobile() {
    return typeof window !== 'undefined' && window.innerWidth <= 768;
  }

  function onDragStart(e: PointerEvent) {
    if (!isMobile()) return;
    dragging = true;
    startY = e.clientY;
    dragY = 0;
    lastDY = 0;
    velocity = 0;
    lastT = performance.now();
    // Kill the intro keyframe so the inline transform takes over mid-pull.
    if (sheetEl) sheetEl.style.animation = 'none';
    if (overlayEl) overlayEl.style.animation = 'none';
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onDragMove(e: PointerEvent) {
    if (!dragging || !sheetEl) return;
    const now = performance.now();
    velocity = (e.clientY - startY - lastDY) / Math.max(now - lastT, 1);
    lastT = now;
    lastDY = e.clientY - startY;

    const raw = Math.max(0, e.clientY - startY);
    // Rubber-band resistance beyond ~140px
    dragY = raw < 140 ? raw : 140 + (raw - 140) * 0.3;
    (e.currentTarget as Element | null)?.setPointerCapture?.(e.pointerId);
    sheetEl.style.transition = 'none';
    sheetEl.style.transform = `translateY(${dragY}px)`;
    sheetEl.style.opacity = String(Math.max(1 - dragY / 520, 0.55));
  }

  function onDragEnd() {
    if (!dragging) return;
    dragging = false;

    const shouldClose = dragY > 96 || (velocity > 0.5 && dragY > 24);

    if (shouldClose) {
      // Slide the sheet the rest of the way off-screen, fade the overlay,
      // then unmount — no reset-to-open frame, so no flash.
      dragClosing = true;
      vibrate(10);
      if (sheetEl) {
        sheetEl.style.transition = 'transform 220ms var(--ease-ios)';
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
      // Spring back into place.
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
    .mobile-sheet-handle:active { background: var(--color-text-muted); }

    .modal-body {
      overflow-y: auto;
      overscroll-behavior-y: contain;
      max-height: calc(74vh - 64px - env(safe-area-inset-bottom, 0px));
      padding-bottom: 12px;
      -webkit-overflow-scrolling: touch;
    }
  }
</style>