export const CATEGORY_ICON_EMOJI: Record<string, string> = {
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

export function categoryIconEmoji(icon?: string | null): string | null {
  if (!icon || icon === 'circle') return null;
  if (CATEGORY_ICON_EMOJI[icon]) return CATEGORY_ICON_EMOJI[icon];
  return icon;
}
