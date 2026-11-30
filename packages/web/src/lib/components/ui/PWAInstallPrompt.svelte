<script lang="ts">
  import { onMount } from 'svelte';

  let deferredPrompt: any = $state(null);
  let showPrompt = $state(false);
  let isIOS = $state(false);
  let isStandalone = $state(false);
  let showIOSGuide = $state(false);

  function checkStandalone() {
    if (typeof window === 'undefined') return false;
    return (
      (window.navigator as any).standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches
    ) as boolean;
  }

  function detectIOS() {
    if (typeof window === 'undefined') return false;
    const ua = window.navigator.userAgent;
    return /iPad|iPhone|iPod/.test(ua) && !(window as any).MSStream;
  }

  onMount(() => {
    isStandalone = checkStandalone();
    isIOS = detectIOS();

    // Do not show prompt if already installed in standalone mode
    if (isStandalone) return;

    // Check if dismissed recently (e.g. within 7 days)
    const lastDismissed = localStorage.getItem('ft_pwa_prompt_dismissed');
    if (lastDismissed) {
      const dismissedTime = parseInt(lastDismissed, 10);
      if (Date.now() - dismissedTime < 7 * 24 * 60 * 60 * 1000) {
        return;
      }
    }

    if (isIOS) {
      // iOS Safari doesn't support beforeinstallprompt event.
      // Show prompt after brief delay for uninstalled iOS Safari users.
      const timer = setTimeout(() => {
        showPrompt = true;
      }, 2500);
      return () => clearTimeout(timer);
    } else {
      // Android / Chrome / Desktop PWA installation event listener
      const handleBeforeInstallPrompt = (e: Event) => {
        e.preventDefault();
        deferredPrompt = e;
        showPrompt = true;
      };

      window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

      window.addEventListener('appinstalled', () => {
        showPrompt = false;
        deferredPrompt = null;
        isStandalone = true;
      });

      return () => {
        window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      };
    }
  });

  async function handleInstall() {
    if (isIOS) {
      showIOSGuide = !showIOSGuide;
      return;
    }

    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        showPrompt = false;
      }
      deferredPrompt = null;
    }
  }

  function dismissPrompt() {
    showPrompt = false;
    localStorage.setItem('ft_pwa_prompt_dismissed', Date.now().toString());
  }
</script>

{#if showPrompt && !isStandalone}
  <div class="pwa-prompt-container animate-slide-up" role="dialog" aria-label="Install App">
    <div class="pwa-prompt-card">
      <div class="pwa-prompt-header">
        <div class="pwa-icon-wrapper">
          <img src="/favicon.svg" alt="Finance Tracker" class="pwa-app-icon" />
        </div>
        <div class="pwa-prompt-text">
          <div class="pwa-prompt-title">Install Finance Tracker</div>
          <div class="pwa-prompt-sub">
            {isIOS
              ? 'Add to home screen for full-screen app experience'
              : 'Fast, offline-ready experience on your device'}
          </div>
        </div>
        <button type="button" class="pwa-close-btn" onclick={dismissPrompt} aria-label="Dismiss">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {#if isIOS && showIOSGuide}
        <div class="ios-guide-box">
          <div class="ios-step">
            <span class="ios-step-num">1</span>
            <span>Tap the <strong>Share</strong> button <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="inline-icon"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg> at the bottom of Safari.</span>
          </div>
          <div class="ios-step">
            <span class="ios-step-num">2</span>
            <span>Scroll down and select <strong>Add to Home Screen</strong> <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="inline-icon"><rect x="3" y="3" width="18" height="18" rx="3"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>.</span>
          </div>
        </div>
      {/if}

      <div class="pwa-prompt-actions">
        <button type="button" class="btn btn-secondary btn-sm" onclick={dismissPrompt}>Not Now</button>
        <button type="button" class="btn btn-primary btn-sm" onclick={handleInstall}>
          {#if isIOS}
            {showIOSGuide ? 'Got It' : 'How to Install'}
          {:else}
            Install App
          {/if}
        </button>
      </div>
    </div>
  </div>
{/if}

<style>
  .pwa-prompt-container {
    position: fixed;
    bottom: calc(var(--native-navbar-h, 60px) + 12px);
    left: 50%;
    transform: translateX(-50%);
    width: calc(100% - 24px);
    max-width: 440px;
    z-index: 990;
    pointer-events: auto;
  }

  @media (min-width: 769px) {
    .pwa-prompt-container {
      bottom: 24px;
      right: 24px;
      left: auto;
      transform: none;
      width: 380px;
    }
  }

  .pwa-prompt-card {
    background: color-mix(in srgb, var(--color-bg-card) 94%, transparent);
    backdrop-filter: blur(16px);
    -webkit-backdrop-filter: blur(16px);
    border: 1px solid var(--color-border-strong, color-mix(in srgb, var(--color-text-primary) 12%, transparent));
    border-radius: var(--radius-lg);
    padding: 14px 16px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .pwa-prompt-header {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .pwa-icon-wrapper {
    width: 42px;
    height: 42px;
    border-radius: 10px;
    background: var(--color-bg-card, #1c1c28);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    overflow: hidden;
  }

  .pwa-app-icon {
    width: 28px;
    height: 28px;
    object-fit: contain;
  }

  .pwa-prompt-text {
    flex: 1;
    min-width: 0;
  }

  .pwa-prompt-title {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-text-primary, #fff);
  }

  .pwa-prompt-sub {
    font-size: 0.78rem;
    color: var(--color-text-muted, #94a3b8);
    margin-top: 1px;
    line-height: 1.3;
  }

  .pwa-close-btn {
    background: none;
    border: none;
    color: var(--color-text-muted, #94a3b8);
    cursor: pointer;
    padding: 4px;
    border-radius: 6px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .pwa-close-btn:hover {
    color: var(--color-text-primary, #fff);
    background: color-mix(in srgb, var(--color-text-primary) 8%, transparent);
  }

  .ios-guide-box {
    background: var(--color-bg-elevated, color-mix(in srgb, var(--color-text-primary) 4%, transparent));
    border: 1px solid var(--color-border, color-mix(in srgb, var(--color-text-primary) 8%, transparent));
    border-radius: 10px;
    padding: 10px 12px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: 0.82rem;
    color: var(--color-text-secondary, #cbd5e1);
  }

  .ios-step {
    display: flex;
    align-items: center;
    gap: 8px;
    line-height: 1.35;
  }

  .ios-step-num {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--color-accent, var(--color-accent));
    color: #fff;
    font-size: 0.72rem;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .inline-icon {
    display: inline-block;
    vertical-align: middle;
    margin: 0 2px;
    color: var(--color-accent, var(--color-accent));
  }

  .pwa-prompt-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
