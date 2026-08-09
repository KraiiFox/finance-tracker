// ─────────────────────────────────────────────────────────────
// Native-touch FX layer
//  • Light haptic pulse (Android / Chrome via Vibration API)
//  • Material ripple ink on interactive elements (touch only)
//  • iOS-style 150ms "press" feedback via CSS .pressing
// ─────────────────────────────────────────────────────────────

const SELECTORS = [
  '.btn',
  '.bottom-fab-btn',
  '.bottom-nav-item',
  '.nav-item',
  '.tab',
  '.pill-btn',
  '.suggestion-btn',
  '.more-item-card',
  '.settings-nav-item',
  '.day-item-card',
  '.mobile-tx-card',
  '.bill-card',
  '.budget-card',
  '.cat-card',
  '.cat-swatch',
  '.swift-item',
  '.cal-day-cell',
  '.cmd-result',
  '.endpoint-row',
  '.toggle-row',
  '.ai-chip',
  '.chart-btn',
  '.export-option',
  '.bd-act',
];

const RIPPLE_TARGETS = [
  '.btn',
  '.bottom-nav-item',
  '.bottom-fab-btn',
  '.nav-item',
  '.pill-btn',
  '.more-item-card',
  '.settings-nav-item',
  '.suggestion-btn',
  '.day-item-card',
  '.mobile-tx-card',
  '.cat-card',
  '.budget-card',
  '.bill-card',
  '.segmented button',
];

let bound = false;
let last = 0;
let hapticsArmed = false;

function isTouchable(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia?.('(pointer: coarse)').matches ?? true;
}

export function vibrate(pattern: number | number[] = 8) {
  // Chrome blocks navigator.vibrate until the frame has received a real user
  // gesture ("user hasn't tapped on the frame yet"). Skip haptics until we've
  // processed at least one pointerdown so we never trip that intervention.
  if (!hapticsArmed) return;
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* some browsers / OS disallow it */
  }
}

function rippleFor(el: HTMLElement, x: number, y: number) {
  // Containment: anchor the ink to the element itself, not to some distant
  // positioned ancestor. Only needed once per element.
  if (el.dataset.rippleHost !== '1') {
    el.dataset.rippleHost = '1';
    const cs = getComputedStyle(el);
    if (cs.position === 'static') el.style.position = 'relative';
    if (cs.overflow === 'visible') el.style.overflow = 'hidden';
  }
  const rect = el.getBoundingClientRect();
  const size = Math.max(rect.width, rect.height) * 2.4;
  const ink = document.createElement('span');
  ink.className = 'ripple-ink';
  ink.style.width = ink.style.height = `${size}px`;
  ink.style.left = `${x - rect.left - size / 2}px`;
  ink.style.top = `${y - rect.top - size / 2}px`;
  el.appendChild(ink);
  // Remove after animation to keep the DOM clean
  setTimeout(() => ink.remove(), 700);
}

function onPointerDown(e: PointerEvent) {
  if (!isTouchable()) return;
  // Don't fight with native controls / inputs / scrollbars
  if (e.button !== 0) return;
  const target = e.target as HTMLElement | null;
  if (!target || target.closest('input, textarea, select, label, [contenteditable]')) return;

  // Haptic blip against "double-tap" re-trigger time so we don't buzz twice
  const now = Date.now();
  if (now - last > 180) {
    vibrate(10);
    last = now;
  }

  // Ripple — only on qualifying, relatively positioned elements
  const hit = target.closest(RIPPLE_TARGETS.join(','));
  if (hit) rippleFor(hit as HTMLElement, e.clientX, e.clientY);
}

export function initFx() {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('pointerdown', onPointerDown, { passive: true });
  // Runs after onPointerDown for the same event, so the very first tap never
  // vibrates — by the next interaction the frame has sticky user activation.
  window.addEventListener('pointerdown', () => (hapticsArmed = true), { once: true });
}