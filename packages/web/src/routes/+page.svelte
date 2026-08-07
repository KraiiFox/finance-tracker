<script lang="ts">
  import { goto } from '$app/navigation';
  import { auth } from '$lib/stores';

  $effect(() => {
    if (!$auth.loading) {
      if ($auth.user) {
        goto('/dashboard');
      } else {
        goto('/login');
      }
    }
  });
</script>

<div style="display:flex;align-items:center;justify-content:center;height:100vh;background:var(--color-bg)">
  <div class="animate-pulse" style="width:32px;height:32px;background:var(--color-accent);border-radius:8px;"></div>
</div>
