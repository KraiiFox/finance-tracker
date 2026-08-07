<script lang="ts">
  let {
    icon = 'circle',
    color = '#6366F1',
    size = 36,
  } = $props<{ icon?: string; color?: string; size?: number }>();

  const ICON_EMOJI_MAP: Record<string, string> = {
    'utensils': '🍔',
    'food': '🍕',
    'coffee': '☕',
    'home': '🏠',
    'car': '🚗',
    'transit': '🚌',
    'bus': '🚌',
    'train': '🚆',
    'plane': '✈️',
    'shopping-bag': '🛒',
    'shopping': '🛒',
    'heart-pulse': '💊',
    'health': '💊',
    'clapperboard': '🎬',
    'entertainment': '🍿',
    'gamepad-2': '🎮',
    'zap': '⚡',
    'utilities': '⚡',
    'repeat': '🔄',
    'book-open': '📚',
    'education': '🎓',
    'briefcase': '💼',
    'salary': '💰',
    'income': '💸',
    'laptop': '💻',
    'tech': '💻',
    'trending-up': '📈',
    'investing': '📈',
    'plus-circle': '💰',
    'circle-ellipsis': '📁',
    'wallet': '👛',
    'gift': '🎁',
    'phone': '📱',
    'wifi': '📶',
    'fuel': '⛽',
    'camera': '📷',
    'dumbbell': '🏋️',
    'tv': '📺',
    'music': '🎵'
  };

  let displaySymbol = $derived.by(() => {
    if (!icon || icon === 'circle') return null;
    if (ICON_EMOJI_MAP[icon]) return ICON_EMOJI_MAP[icon];
    // If user saved a custom emoji or character
    return icon;
  });
</script>

<div
  class="cat-icon-box"
  style="
    width: {size}px;
    height: {size}px;
    border-radius: {Math.round(size * 0.28)}px;
    background: {color}22;
    color: {color};
    border: 1px solid {color}40;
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
