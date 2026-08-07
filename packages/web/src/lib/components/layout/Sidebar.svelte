<script lang="ts">
  import { page } from '$app/stores';
  import { auth, sidebarOpen } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';
  import { goto } from '$app/navigation';

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
    { href: '/transactions', label: 'Transactions', icon: 'arrow-left-right' },
    { href: '/bills', label: 'Recurring Bills', icon: 'repeat' },
    { href: '/budgets', label: 'Budgets', icon: 'wallet' },
    { href: '/categories', label: 'Categories', icon: 'tag' },
    { href: '/automations', label: 'Automations', icon: 'zap' },
    { href: '/tax', label: 'Tax Center', icon: 'receipt' },
    { href: '/ai', label: 'AI Assistant', icon: 'sparkles' },
    { href: '/export', label: 'Export', icon: 'download' },
  ];

  const bottomItems = [
    { href: '/settings', label: 'Settings', icon: 'settings' },
  ];

  let currentPath = $derived($page.url.pathname);

  async function logout() {
    try {
      await api.auth.logout();
    } finally {
      setAccessToken(null);
      auth.logout();
      goto('/login');
    }
  }

  function isActive(href: string) {
    return currentPath === href || (href !== '/dashboard' && currentPath.startsWith(href));
  }
</script>

{#snippet NavIcon(name: string)}
  {#if name === 'layout-dashboard'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>
  {:else if name === 'arrow-left-right'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3 4 7l4 4" /><path d="M4 7h16" /><path d="m16 21 4-4-4-4" /><path d="M20 17H4" /></svg>
  {:else if name === 'repeat'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m17 2 4 4-4 4" /><path d="M3 11v-1a4 4 0 0 1 4-4h14" /><path d="m7 22-4-4 4-4" /><path d="M21 13v1a4 4 0 0 1-4 4H3" /></svg>
  {:else if name === 'wallet'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3v4a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2V7" /></svg>
  {:else if name === 'tag'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2H2v10l11.29 11.29a1 1 0 0 0 1.41 0l7.3-7.3a1 1 0 0 0 0-1.41L12 2z" /><circle cx="7" cy="7" r="1.5" fill="currentColor" /></svg>
  {:else if name === 'sparkles'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" /></svg>
  {:else if name === 'download'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
  {:else if name === 'zap'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" /></svg>
  {:else if name === 'receipt'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1-2-1Z" /><line x1="8" y1="6" x2="16" y2="6" /><line x1="8" y1="10" x2="16" y2="10" /><line x1="8" y1="14" x2="12" y2="14" /></svg>
  {:else if name === 'settings'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
  {/if}
{/snippet}

<aside class="sidebar" class:collapsed={!$sidebarOpen}>
  <div class="sidebar-brand">
    <div class="brand-icon"></div>
    {#if $sidebarOpen}
      <span class="brand-name">Finance Tracker</span>
    {/if}
    <button
      class="btn btn-ghost btn-icon collapse-btn"
      onclick={() => sidebarOpen.update(v => !v)}
      title={$sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        {#if $sidebarOpen}
          <path d="M11 19l-7-7 7-7" /><path d="M18 19l-7-7 7-7" />
        {:else}
          <path d="M13 5l7 7-7 7" /><path d="M6 5l7 7-7 7" />
        {/if}
      </svg>
    </button>
  </div>

  <nav class="sidebar-nav">
    <ul>
      {#each navItems as item}
        <li>
          <a
            href={item.href}
            class="nav-item"
            class:active={isActive(item.href)}
            title={!$sidebarOpen ? item.label : ''}
          >
            <span class="nav-icon">
              {@render NavIcon(item.icon)}
            </span>
            {#if $sidebarOpen}
              <span class="nav-label">{item.label}</span>
            {/if}
          </a>
        </li>
      {/each}
    </ul>
  </nav>

  <div class="sidebar-bottom">
    {#each bottomItems as item}
      <a
        href={item.href}
        class="nav-item"
        class:active={isActive(item.href)}
        title={!$sidebarOpen ? item.label : ''}
      >
        <span class="nav-icon">{@render NavIcon(item.icon)}</span>
        {#if $sidebarOpen}
          <span class="nav-label">{item.label}</span>
        {/if}
      </a>
    {/each}

    {#if $auth.user && $sidebarOpen}
      <div class="user-section">
        <div class="user-avatar">{$auth.user.displayName[0].toUpperCase()}</div>
        <div class="user-info min-w-0">
          <div class="truncate" style="font-size:0.836rem;font-weight:500;">{$auth.user.displayName}</div>
          <div class="truncate text-muted" style="font-size:0.714rem;">{$auth.user.username}</div>
        </div>
        <button class="btn btn-ghost btn-icon-sm" onclick={logout} title="Sign out">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    {/if}
  </div>
</aside>

<style>
  .sidebar {
    width: 240px;
    height: 100vh;
    position: sticky;
    top: 0;
    background: var(--color-bg-card);
    border-right: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    transition: width var(--transition-slow);
    overflow: hidden;
  }

  .sidebar.collapsed { width: 64px; }

  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 20px 16px;
    border-bottom: 1px solid var(--color-border);
    height: 64px;
  }

  .brand-icon {
    width: 32px;
    height: 32px;
    background: var(--color-accent);
    border-radius: 8px;
    flex-shrink: 0;
  }

  .brand-name {
    font-size: 1rem;
    font-weight: 600;
    color: var(--color-text-primary);
    white-space: nowrap;
    flex: 1;
  }

  .collapse-btn {
    margin-left: auto;
    color: var(--color-text-muted);
    flex-shrink: 0;
  }

  .sidebar-nav {
    flex: 1;
    padding: 12px 8px;
    overflow-y: auto;
  }

  .sidebar-nav ul {
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 10px;
    border-radius: var(--radius);
    color: var(--color-text-secondary);
    font-size: 0.886rem;
    font-weight: 500;
    transition: all var(--transition);
    white-space: nowrap;
    cursor: pointer;
  }

  .nav-item:hover {
    background: var(--color-bg-hover);
    color: var(--color-text-primary);
  }

  .nav-item.active {
    background: var(--color-accent-subtle);
    color: var(--color-accent);
  }

  .nav-icon {
    width: 20px;
    height: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .nav-label { overflow: hidden; text-overflow: ellipsis; }

  .sidebar-bottom {
    padding: 8px;
    border-top: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .user-section {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 8px;
    border-radius: var(--radius);
    margin-top: 4px;
    background: var(--color-bg-elevated);
  }

  .user-avatar {
    width: 30px;
    height: 30px;
    background: var(--color-accent);
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.786rem;
    font-weight: 700;
    color: #fff;
    flex-shrink: 0;
  }

  .user-info { flex: 1; min-width: 0; }
</style>
