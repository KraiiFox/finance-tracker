<script lang="ts">
  import { goto } from '$app/navigation';
  import { auth } from '$lib/stores';
  import AppShell from '$lib/components/layout/AppShell.svelte';
  import AiImportModal from '$lib/components/ui/AiImportModal.svelte';
  import { aiImportOpen } from '$lib/stores/assistant';

  let { children } = $props();

  $effect(() => {
    if (!$auth.loading && !$auth.user) {
      goto('/login');
    }
  });
</script>

{#if $auth.loading}
  <div style="display:flex;align-items:center;justify-content:center;height:100vh;background:var(--color-bg)">
    <div style="width:28px;height:28px;background:var(--color-primary);border-radius:7px;animation:pulse 1.6s ease-in-out infinite;"></div>
  </div>
{:else if $auth.user}
  <AppShell>
    {@render children()}
  </AppShell>
  <AiImportModal open={$aiImportOpen} onclose={() => aiImportOpen.set(false)} />
{/if}
