<script lang="ts">
  import { goto } from '$app/navigation';
  import { auth } from '$lib/stores';
  import AppShell from '$lib/components/layout/AppShell.svelte';

  let { children } = $props();

  $effect(() => {
    if (!$auth.loading && !$auth.user) {
      goto('/login');
    }
  });
</script>

{#if $auth.loading}
  <div style="display:flex;align-items:center;justify-content:center;height:100vh;background:var(--color-bg)">
    <div style="width:32px;height:32px;background:var(--color-accent);border-radius:8px;animation:pulse 2s infinite;"></div>
  </div>
{:else if $auth.user}
  <AppShell>
    {@render children()}
  </AppShell>
{/if}
