<script lang="ts">
  import { Tween } from 'svelte/motion';
  import { cubicOut } from 'svelte/easing';

  /**
   * Animates a number from its previous value to the new one and renders it
   * through `format` on every frame. Used for headline money figures.
   */
  let {
    value,
    format = (n: number) => n.toLocaleString(),
    duration = 700,
    class: className = '',
  }: {
    value: number;
    format?: (n: number) => string;
    duration?: number;
    class?: string;
  } = $props();

  const reduced =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const t = new Tween(0, { duration: reduced ? 0 : duration, easing: cubicOut });

  $effect(() => {
    t.target = Number.isFinite(value) ? value : 0;
  });
</script>

<span class="count-up {className}">{format(t.current)}</span>

<style>
  .count-up { font-variant-numeric: tabular-nums; font-feature-settings: 'tnum', 'cv11'; }
</style>
