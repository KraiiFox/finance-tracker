<script lang="ts">
  import Sidebar from './Sidebar.svelte';
  import { sidebarOpen } from '$lib/stores';

  let { children } = $props();
</script>

<div class="app-shell">
  <Sidebar />
  <main class="main-content" class:sidebar-collapsed={!$sidebarOpen}>
    <div class="content-inner">
      {@render children()}
    </div>
  </main>
</div>

<style>
  .app-shell {
    display: flex;
    height: 100vh;
    width: 100vw;
    overflow: hidden;
    background: var(--color-bg);
  }

  .main-content {
    flex: 1;
    min-width: 0;
    height: 100vh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    position: relative;
  }

  .content-inner {
    flex: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    min-height: 0;
  }
</style>
