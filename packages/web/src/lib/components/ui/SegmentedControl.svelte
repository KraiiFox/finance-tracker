<script lang="ts">
  import { onMount } from 'svelte';

  interface Option {
    value: string;
    label: string;
  }

  let {
    options,
    value = $bindable(),
    scrollable = false,
    ariaLabel = 'Segmented control',
    onchange,
  }: {
    options: Option[];
    value: string;
    scrollable?: boolean;
    ariaLabel?: string;
    onchange?: (v: string) => void;
  } = $props();

  let wrapEl: HTMLElement | undefined = $state();
  let frame = $state<{ left: number; width: number } | null>(null);

  function measure() {
    if (!wrapEl || typeof window === 'undefined') return;
    const btn = [...wrapEl.querySelectorAll<HTMLElement>('.seg-btn')].find(
      (b) => b.dataset.v === value
    );
    if (btn) {
      frame = { left: btn.offsetLeft, width: btn.offsetWidth };
      // keep the active segment visible when the strip scrolls
      const r = wrapEl.getBoundingClientRect();
      const b = btn.getBoundingClientRect();
      if (b.right > r.right + 2) wrapEl.scrollLeft += b.right - r.right + 8;
      else if (b.left < r.left - 2) wrapEl.scrollLeft -= r.left - b.left + 8;
    }
  }

  $effect(() => {
    value;
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(measure);
    } else {
      measure();
    }
  });

  onMount(() => {
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(wrapEl as Element);
    wrapEl?.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      ro?.disconnect();
      wrapEl?.removeEventListener('scroll', onScroll);
    };
  });

  function onScroll() {
    if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(measure);
  }

  function select(v: string) {
    value = v;
    onchange?.(v);
  }
</script>

<div
  class="segmented"
  class:scrollable
  class:seg-fixed={!scrollable}
  role="tablist"
  aria-label={ariaLabel}
  bind:this={wrapEl}
>
  {#if frame}
    <span class="seg-indicator" style={`transform: translateX(${frame.left}px); width: ${frame.width}px;`}></span>
  {/if}
  {#each options as opt}
    <button
      type="button"
      class="seg-btn"
      class:active={value === opt.value}
      role="tab"
      aria-selected={value === opt.value}
      data-v={opt.value}
      onclick={() => select(opt.value)}
    >
      {opt.label}
    </button>
  {/each}
</div>

<style>
  .segmented {
    display: inline-flex;
    position: relative;
    flex-shrink: 0;
    border-radius: 999px;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    padding: 3px;
    gap: 2px;
    -webkit-tap-highlight-color: transparent;
    touch-action: manipulation;
    user-select: none;
  }

  .segmented.scrollable {
    overflow-x: auto;
    scrollbar-width: none;
    -webkit-overflow-scrolling: touch;
    max-width: 100%;
  }

  .segmented.scrollable::-webkit-scrollbar { display: none; }

  .seg-indicator {
    position: absolute;
    top: 3px;
    bottom: 3px;
    left: 0;
    border-radius: 999px;
    background: var(--color-bg-active);
    box-shadow: var(--shadow-sm), inset 0 0 0 1px var(--color-border-strong);
    transition: transform 320ms var(--ease-ios), width 320ms var(--ease-ios);
    will-change: transform, width;
    pointer-events: none;
  }

  .seg-btn {
    position: relative;
    z-index: 1;
    border: 0;
    background: none;
    color: var(--color-text-secondary);
    font-weight: 600;
    font-size: 0.81rem;
    padding: 9px 16px;
    min-height: 38px;
    border-radius: 999px;
    cursor: pointer;
    white-space: nowrap;
    transition: color 220ms var(--ease-ios);
  }

  .seg-btn.active { color: var(--color-text-primary); }
  .seg-btn:active { color: var(--color-text-primary); }
</style>