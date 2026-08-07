<script lang="ts">
  import Sidebar from './Sidebar.svelte';
  import CommandPalette from '$lib/components/ui/CommandPalette.svelte';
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

<CommandPalette />

<style>
  .app-shell {
    display: flex;
    height: 100vh;
    height: 100dvh;
    width: 100vw;
    overflow: hidden;
    background: var(--color-bg);
  }

  .main-content {
    flex: 1;
    min-width: 0;
    height: 100vh;
    height: 100dvh;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    position: relative;
    -webkit-overflow-scrolling: touch;
  }

  .content-inner {
    flex: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
    min-height: 0;
  }

  @media (max-width: 768px) {
    .app-shell {
      flex-direction: column;
      height: 100vh;
      height: 100dvh;
    }

    .main-content {
      position: fixed;
      top: 56px;
      bottom: calc(64px + env(safe-area-inset-bottom, 0px));
      left: 0;
      right: 0;
      width: 100%;
      height: auto;
      padding-top: 0;
      padding-bottom: 0;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }
  }
</style>
