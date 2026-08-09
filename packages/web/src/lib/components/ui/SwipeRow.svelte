<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    children,
    actions,
    actionWidth = 154,
  }: {
    children: Snippet;
    actions: Snippet;
    actionWidth?: number;
  } = $props();

  let boxEl: HTMLElement | undefined = $state();
  let swipeX = $state(0); // 0 = closed, -actionWidth = fully open
  let dragging = $state(false);

  let startX = 0;
  let startY = 0;
  let baseX = 0;
  let potential = false;

  function isTouch() {
    return typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
  }

  function onDown(e: PointerEvent) {
    if (!isTouch()) return;
    if ((e.target as HTMLElement).closest('.sw-action')) return;
    potential = true;
    startX = e.clientX;
    startY = e.clientY;
    baseX = swipeX;
  }

  function onMove(e: PointerEvent) {
    if (!potential || !boxEl) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;

    if (!dragging) {
      // Let vertical scrolls win until the gesture is clearly horizontal.
      if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        potential = false;
        return;
      }
      dragging = true;
      boxEl.style.transition = 'none';
      try { boxEl.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    }

    const raw = baseX + dx;
    // Rubber-band past the open position
    swipeX = raw > 4 ? 4 + (raw - 4) * 0.3 : Math.max(-actionWidth - 8, raw);
  }

  function onUp() {
    if (!dragging) return;
    dragging = false;
    potential = false;
    if (boxEl) boxEl.style.transition = '';
    swipeX = swipeX < -actionWidth * 0.42 ? -actionWidth : 0;
  }

  function onCancel() {
    dragging = false;
    potential = false;
    if (boxEl) boxEl.style.transition = '';
    swipeX = baseX < 0 ? -actionWidth : 0;
  }

  // Tapping the visible content while open closes it.
  function onTap() {
    if (swipeX < 0) swipeX = 0;
  }

  // Close the row once any of the revealed action buttons is activated.
  function closeOnAction(node: HTMLElement) {
    function onClick(e: Event) {
      if ((e.target as HTMLElement).closest('.sw-action')) swipeX = 0;
    }
    node.addEventListener('click', onClick, true);
    return {
      destroy() {
        node.removeEventListener('click', onClick, true);
      },
    };
  }
</script>

<div class="sw-row" use:closeOnAction>
  <div class="sw-actions" style={`width: ${actionWidth}px;`}>
    {@render actions()}
  </div>

  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="sw-content"
    class:sw-open={swipeX < 0}
    class:sw-dragging={dragging}
    bind:this={boxEl}
    style={`transform: translateX(${swipeX}px); transition: ${dragging ? 'none' : 'transform 280ms var(--ease-ios)'};`}
    onpointerdown={onDown}
    onpointermove={onMove}
    onpointerup={onUp}
    onpointercancel={onCancel}
    onclick={onTap}
  >
    {@render children()}
  </div>
</div>

<style>
  .sw-row {
    position: relative;
    overflow: hidden;
    border-radius: 16px;
    background: var(--color-bg-elevated);
  }

  .sw-actions {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    display: flex;
    overflow: hidden;
  }

  .sw-content {
    position: relative;
    z-index: 1;
    width: 100%;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: 16px;
    will-change: transform;
    -webkit-tap-highlight-color: transparent;
    touch-action: pan-y;
    transition: transform 280ms var(--ease-ios);
  }

  .sw-content.sw-dragging { transition: none; }
</style>