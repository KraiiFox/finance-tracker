<script lang="ts">
  import { categoryIconEmoji } from './categoryIcons';

  let {
    icon = 'circle',
    color = '#0F6B50',
    size = 36,
  } = $props<{ icon?: string; color?: string; size?: number }>();

  let displaySymbol = $derived(categoryIconEmoji(icon));
</script>

<div
  class="cat-icon-box"
  style="
    width: {size}px;
    height: {size}px;
    border-radius: {Math.round(size * 0.28)}px;
    background: color-mix(in srgb, {color} 13%, transparent);
    color: {color};
    border: 1px solid color-mix(in srgb, {color} 25%, transparent);
    font-size: {Math.round(size * 0.52)}px;
  "
>
  {#if displaySymbol}
    <span class="emoji-symbol">{displaySymbol}</span>
  {:else}
    <svg width={size * 0.5} height={size * 0.5} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
      <circle cx="12" cy="12" r="9" />
    </svg>
  {/if}
</div>

<style>
  .cat-icon-box {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    line-height: 1;
    user-select: none;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
  }

  .emoji-symbol {
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }
</style>
