<script lang="ts">
  import { goto } from '$app/navigation';
  import { auth } from '$lib/stores';

  let { children } = $props();
</script>

<div class="auth-shell">
  {@render children()}
</div>

<style>
  .auth-shell {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--color-bg);
    padding: 24px;
  }
</style>
