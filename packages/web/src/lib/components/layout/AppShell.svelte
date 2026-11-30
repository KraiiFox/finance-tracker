<script lang="ts">
  import { onMount } from 'svelte';
  import Sidebar from './Sidebar.svelte';
  import TopNav from './TopNav.svelte';
  import CommandPalette from '$lib/components/ui/CommandPalette.svelte';
  import { vibrate } from '$lib/components/ui/nativeFx';
  import { invalidateAll } from '$app/navigation';

  let { children } = $props();

  let mainEl: HTMLElement | undefined = $state();

  const THRESHOLD = 64; // px of pull required to trigger refresh
  const MAX_PULL = 112; // rubber-band cap

  let atTop = false;
  let edgeTouch = false;
  let touching = false;
  let suppressing = false;
  let startY = 0;
  let startX = 0;
  let didBack = false;

  let pull = $state(0);
  let refreshing = $state(false);
  let isMobile = $state(false);

  function isTouchDevice() {
    return typeof window !== 'undefined' &&
      (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window);
  }

  function checkMobile() {
    isMobile = typeof window !== 'undefined' && window.innerWidth <= 768 && isTouchDevice();
  }

// Dial slides down + rotates as you pull; springs back when released.
  let dialStyle = $derived(
    refreshing
      ? 'transform: translateY(0px) rotate(0deg)'
      : `transform: translateY(${Math.min(pull, 40) - 40}px) rotate(${Math.min(pull, THRESHOLD) * 3}deg); opacity: ${Math.min(pull / THRESHOLD, 1)}`
  );

  // Only the pull gesture ever needs a transform on the scroll container, and
  // that only happens on touch. Keeping an always-on inline `transform` /
  // `will-change` on the desktop scroller makes Chromium choke on wheel events
  // over inner scroll areas (e.g. horizontally scrollable tables), so desktop
  // gets a clean (empty) style string.
  let mainStyle = $derived(
    isMobile && (pull > 0 || refreshing)
      ? `transform: translateY(${refreshing ? '42px' : `${pull * 0.45}px`}); transition: none`
      : ''
  );

  function onTouchStart(e: TouchEvent) {
    if (!isMobile) return;
    if (e.touches.length > 1) return;
    const t = e.touches[0];
    startY = t.clientY;
    startX = t.clientX;
    touching = true;
    didBack = false;
    atTop = (mainEl?.scrollTop ?? 0) <= 4;
    edgeTouch = t.clientX <= 26;
  }

  function onTouchMove(e: TouchEvent) {
    if (!touching || !isMobile) return;
    const t = e.touches[0];
    const dy = t.clientY - startY;
    const dx = t.clientX - startX;

    // iOS edge-swipe-back: start near the left edge and swipe mostly right.
    if (edgeTouch && !didBack && dx > 44 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      didBack = true;
      vibrate([12]);
      if (typeof window !== 'undefined' && window.history.length > 1) {
        window.history.back();
      }
      return;
    }

    // Pull-to-refresh: only once we're at the very top and dragging downward.
    if (atTop && dy > 0 && (mainEl?.scrollTop ?? 0) <= 0) {
      // Only cancel while Chrome still allows it — once the browser has
      // latched the scroll (cancelable=false) it's too late, so back off.
      if (e.cancelable) {
        e.preventDefault();
        e.stopPropagation();
        suppressing = true;
        pull = Math.min(dy * 1.1, MAX_PULL);
      }
    }
  }

  function onTouchEnd() {
    if (touching && suppressing) {
      suppressing = false;
      if (pull >= THRESHOLD) {
        refreshing = true;
        vibrate([18, 40, 12]);
        setTimeout(async () => {
          try {
            await invalidateAll();
          } catch {
            if (typeof window !== 'undefined') window.location.reload();
          } finally {
            refreshing = false;
            pull = 0;
          }
        }, 480);
      } else {
        pull = 0;
      }
    }
    touching = false;
    atTop = false;
    edgeTouch = false;
  }

  onMount(() => {
    checkMobile();
    window.addEventListener('resize', checkMobile);

    const el = document.querySelector<HTMLElement>('.main-content');
    if (el) {
      el.addEventListener('touchstart', onTouchStart, { passive: true });
      // Non-passive so we can cancel native rubber-banding while pulling.
      el.addEventListener('touchmove', onTouchMove as EventListener, { passive: false });
      el.addEventListener('touchend', onTouchEnd);
      el.addEventListener('touchcancel', onTouchEnd);
    }

    return () => {
      window.removeEventListener('resize', checkMobile);
      if (el) {
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchmove', onTouchMove as EventListener);
        el.removeEventListener('touchend', onTouchEnd);
        el.removeEventListener('touchcancel', onTouchEnd);
      }
    };
  });
</script>

<div class="app-shell">
  <Sidebar />
  <TopNav />

  <!-- Pull-to-refresh indicator -->
  {#if isMobile}
    <div class="ptr" class:ready={refreshing || pull >= THRESHOLD} aria-hidden="true">
      <div class="ptr-dial" style={dialStyle}>
        <svg viewBox="0 0 38 38">
          <path d="M19 3a16 16 0 1 0 3.5 31.6" />
        </svg>
      </div>
    </div>
  {/if}

  <main class="main-content" bind:this={mainEl} style={mainStyle}>
    <div class="content-inner">
      {@render children()}
    </div>
  </main>
</div>

<CommandPalette />

<style>
  .app-shell {
    display: flex;
    flex-direction: column;
    height: 100vh;
    height: 100dvh;
    width: 100vw;
    overflow: hidden;
    background: var(--color-bg);
  }

  .main-content {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior-y: none;
    display: flex;
    flex-direction: column;
    position: relative;
  }

  .content-inner {
    flex: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
    min-height: 0;
  }

  .ptr {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 56px;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    overflow: hidden;
    z-index: 6;
    pointer-events: none;
    background: var(--color-bg);
  }

  .ptr.ready {
    height: 72px;
  }

  .ptr-dial {
    width: 30px;
    height: 30px;
    margin-bottom: 14px;
    transition: transform 200ms ease, opacity 200ms ease;
  }

  .ptr-dial svg {
    width: 100%;
    height: 100%;
    stroke: var(--color-accent);
    stroke-width: 2.6;
    fill: none;
    stroke-linecap: round;
    stroke-dasharray: 12 84;
  }

  .ptr.ready .ptr-dial { animation: spinDial 0.85s linear infinite; }

  @keyframes spinDial {
    to { transform: rotate(360deg); }
  }

  @media (max-width: 768px) {
    .app-shell {
      flex-direction: column;
      height: 100vh;
      height: 100dvh;
    }

    .main-content {
      position: fixed;
      top: var(--native-topbar-h);
      bottom: var(--native-navbar-h);
      left: 0;
      right: 0;
      width: 100%;
      height: auto;
      padding-top: 0;
      padding-bottom: 0;
      overflow-y: auto;
      will-change: transform;
      z-index: 200;
    }
  }
</style>