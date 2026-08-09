<script lang="ts">
  import '../app.css';
  import '../lib/styles/mobile.css';
  import { onMount } from 'svelte';
  import { registerSW } from 'virtual:pwa-register';
  import { auth, toasts, settings } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';
  import Toaster from '$lib/components/ui/Toaster.svelte';
  import { initFx } from '$lib/components/ui/nativeFx';

  let { children } = $props();

  onMount(async () => {
    initFx();
    registerSW({ immediate: true });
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
  });
</script>

{@render children()}
<Toaster />
