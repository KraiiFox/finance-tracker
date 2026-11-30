<script lang="ts">
  import '../app.css';
  import '../lib/styles/mobile.css';
  import '$lib/theme';
  import { onMount } from 'svelte';
  import { registerSW } from 'virtual:pwa-register';
  import { pwaInfo } from 'virtual:pwa-info';
  import { auth, toasts, settings } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';
  import Toaster from '$lib/components/ui/Toaster.svelte';
  import PWAInstallPrompt from '$lib/components/ui/PWAInstallPrompt.svelte';
  import { initFx } from '$lib/components/ui/nativeFx';
  import { goto } from '$app/navigation';

  let { children } = $props();

  onMount(async () => {
    initFx();
    registerSW({ immediate: true });

    // iOS PWA Standalone link navigation fix:
    // Intercept internal link clicks when running in standalone mode to prevent
    // Mobile Safari from displaying Safari URL/navigation bars or exiting standalone mode.
    const handleStandaloneClick = (e: MouseEvent) => {
      const isStandalone =
        (typeof window !== 'undefined' && (window.navigator as any).standalone) ||
        (typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches);

      if (!isStandalone) return;

      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a');
      if (!anchor) return;

      const href = anchor.getAttribute('href');
      const targetAttr = anchor.getAttribute('target');
      const rel = anchor.getAttribute('rel');
      const download = anchor.hasAttribute('download');

      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
      if (targetAttr === '_blank' || rel === 'external' || download) return;

      // Check if it's internal same-origin link
      const isSameOrigin = anchor.origin === window.location.origin || href.startsWith('/');
      if (isSameOrigin) {
        e.preventDefault();
        const targetPath = anchor.pathname + anchor.search + anchor.hash;
        goto(targetPath);
      }
    };

    window.addEventListener('click', handleStandaloneClick);

    // If token exists in localStorage, initialize in-memory access token immediately
    const savedToken = typeof window !== 'undefined' ? localStorage.getItem('ft_token') : null;
    if (savedToken) {
      setAccessToken(savedToken);
      try {
        const s = await api.settings.get();
        settings.set(s);
      } catch {}
    }

    // Try token refresh in background
    try {
      const res = await api.auth.refresh();
      if (res?.accessToken) {
        setAccessToken(res.accessToken);
        const user = await api.auth.me();
        auth.setUser(user, res.accessToken);
        try {
          const s = await api.settings.get();
          settings.set(s);
        } catch {}
      } else if (!savedToken) {
        auth.setUser(null, null);
      }
    } catch {
      if (!savedToken) {
        auth.setUser(null, null);
      }
    }

    return () => {
      window.removeEventListener('click', handleStandaloneClick);
    };
  });
</script>

<svelte:head>
  {#if pwaInfo}
    {@html pwaInfo.webManifest.linkTag}
  {/if}
</svelte:head>

{@render children()}
<Toaster />
<PWAInstallPrompt />

