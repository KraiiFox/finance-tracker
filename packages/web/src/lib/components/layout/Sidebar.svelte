<script lang="ts">
  import { page } from '$app/stores';
  import { base } from '$app/paths';
  import { auth, sidebarOpen, commandPaletteOpen } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';
  import { goto } from '$app/navigation';
  import QuickAddModal from '$lib/components/ui/QuickAddModal.svelte';

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
    { href: '/transactions', label: 'Transactions', icon: 'arrow-left-right' },
    { href: '/calendar', label: 'Calendar', icon: 'calendar' },
    { href: '/bills', label: 'Bills', icon: 'repeat' },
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
  let showQuickAdd = $state(false);
  let showMoreSheet = $state(false);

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

  function closeMobile() {
    if (typeof window !== 'undefined' && window.innerWidth <= 768) {
      sidebarOpen.set(false);
    }
    showMoreSheet = false;
  }

  // Get current page title for mobile top bar
  let currentPageTitle = $derived.by(() => {
    const matched = [...navItems, ...bottomItems].find(item => isActive(item.href));
    return matched ? matched.label : 'Finance Tracker';
  });
</script>

{#snippet NavIcon(name: string)}
  {#if name === 'layout-dashboard'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>
  {:else if name === 'arrow-left-right'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3 4 7l4 4" /><path d="M4 7h16" /><path d="m16 21 4-4-4-4" /><path d="M20 17H4" /></svg>
  {:else if name === 'calendar'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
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
  {:else if name === 'grid'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
  {/if}
{/snippet}

<!-- Mobile Top Header Bar -->
<header class="mobile-top-bar">
  <button class="mobile-menu-btn" onclick={() => sidebarOpen.update(v => !v)} aria-label="Toggle drawer">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>
    </svg>
  </button>

  <div class="mobile-header-title truncate">{currentPageTitle}</div>

  {#if $auth.user}
    <a href="/settings" class="mobile-user-avatar" title={$auth.user.displayName}>
      {$auth.user.displayName[0].toUpperCase()}
    </a>
  {/if}
</header>

<!-- Mobile Dark Backdrop Overlay -->
{#if $sidebarOpen || showMoreSheet}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="sidebar-backdrop" onclick={closeMobile}></div>
{/if}

<!-- Sidebar / Slide-out Drawer -->
<aside class="sidebar" class:collapsed={!$sidebarOpen} class:mobile-drawer-open={$sidebarOpen}>
  <div class="sidebar-brand">
    {#if $sidebarOpen}
      <img class="brand-icon" src="{base}/favicon.svg" alt="Finance Tracker" />
      <span class="brand-name">Finance Tracker</span>
      <button
        type="button"
        class="btn btn-ghost btn-icon collapse-btn"
        onclick={() => sidebarOpen.set(false)}
        title="Collapse sidebar"
        aria-label="Collapse sidebar"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <path d="M9 3v18"/>
          <path d="m14 15-3-3 3-3"/>
        </svg>
      </button>
    {:else}
      <button
        type="button"
        class="expand-btn-collapsed"
        onclick={() => sidebarOpen.set(true)}
        title="Expand sidebar"
        aria-label="Expand sidebar"
      >
      <img class="brand-icon" src="{base}/favicon.svg" alt="Finance Tracker" />
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="expand-chevron">
          <polyline points="9 18 15 12 9 6" />
        </svg>
      </button>
    {/if}
  </div>

  {#if $sidebarOpen}
    <div class="sidebar-search-container">
      <button class="cmd-trigger-btn" onclick={() => commandPaletteOpen.set(true)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <span class="cmd-trigger-text">Search...</span>
        <kbd class="cmd-trigger-kbd">⌘K</kbd>
      </button>
    </div>
  {:else}
    <div class="sidebar-search-container collapsed">
      <button class="cmd-trigger-btn-collapsed" onclick={() => commandPaletteOpen.set(true)} title="Search (⌘K)">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      </button>
    </div>
  {/if}

  <nav class="sidebar-nav">
    <ul>
      {#each navItems as item}
        <li>
          <a
            href={item.href}
            class="nav-item"
            class:active={isActive(item.href)}
            onclick={closeMobile}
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
        onclick={closeMobile}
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

<!-- Mobile Bottom Navigation Bar -->
<nav class="mobile-bottom-nav" class:more-open={showMoreSheet}>
  <a href="/dashboard" class="bottom-nav-item" class:active={isActive('/dashboard')}>
    <span class="bottom-nav-icon">{@render NavIcon('layout-dashboard')}</span>
    <span class="bottom-nav-label">Home</span>
  </a>

  <a href="/transactions" class="bottom-nav-item" class:active={isActive('/transactions')}>
    <span class="bottom-nav-icon">{@render NavIcon('arrow-left-right')}</span>
    <span class="bottom-nav-label">Txns</span>
  </a>

  <!-- Center Quick Add Action Button (FAB) -->
  <div class="bottom-fab-slot">
    <button type="button" class="bottom-fab-btn" onclick={() => showQuickAdd = true} aria-label="Quick Log Entry">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
        <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
      </svg>
    </button>
  </div>

  <a href="/budgets" class="bottom-nav-item" class:active={isActive('/budgets')}>
    <span class="bottom-nav-icon">{@render NavIcon('wallet')}</span>
    <span class="bottom-nav-label">Budgets</span>
  </a>

  <button
    type="button"
    class="bottom-nav-item"
    class:active={showMoreSheet}
    onclick={() => showMoreSheet = !showMoreSheet}
    aria-label="More Options"
  >
    <span class="bottom-nav-icon">{@render NavIcon('grid')}</span>
    <span class="bottom-nav-label">More</span>
  </button>
</nav>

<!-- Mobile More Navigation Sheet -->
{#if showMoreSheet}
  <div class="mobile-more-sheet animate-slide-up">
    <div class="sheet-handle-bar"></div>
    <div class="sheet-title-row">
      <h3>All App Sections</h3>
      <button class="btn btn-ghost btn-icon-sm" onclick={() => showMoreSheet = false} aria-label="Close menu">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="more-grid">
      {#each navItems as item}
        <a
          href={item.href}
          class="more-item-card"
          class:active={isActive(item.href)}
          onclick={closeMobile}
        >
          <div class="more-item-icon">
            {@render NavIcon(item.icon)}
          </div>
          <span class="more-item-label">{item.label}</span>
        </a>
      {/each}
      <a
        href="/settings"
        class="more-item-card"
        class:active={isActive('/settings')}
        onclick={closeMobile}
      >
        <div class="more-item-icon">
          {@render NavIcon('settings')}
        </div>
        <span class="more-item-label">Settings</span>
      </a>
    </div>

    <div class="sheet-account-footer">
      {#if $auth.user}
        <div class="user-section w-full">
          <div class="user-avatar">{$auth.user.displayName[0].toUpperCase()}</div>
          <div class="user-info min-w-0">
            <div class="truncate" style="font-size:0.886rem;font-weight:600;">{$auth.user.displayName}</div>
            <div class="truncate text-muted text-xs">{$auth.user.username}</div>
          </div>
          <button class="btn btn-ghost text-expense btn-sm" onclick={logout}>
            Sign out
          </button>
        </div>
      {/if}
    </div>
  </div>
{/if}

<!-- Quick Add Modal -->
<QuickAddModal open={showQuickAdd} onclose={() => showQuickAdd = false} />

<style>
  /* Desktop Sidebar */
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
    transition: width var(--transition-slow), transform var(--transition-slow);
    overflow: hidden;
    z-index: 120;
  }

  .sidebar.collapsed { width: 64px; }

  .sidebar.collapsed .sidebar-brand {
    padding: 12px 8px;
    justify-content: center;
  }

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
    border-radius: 8px;
    flex-shrink: 0;
    object-fit: cover;
    display: block;
  }

  .expand-btn-collapsed {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    width: 100%;
    height: 40px;
    background: transparent;
    border: none;
    cursor: pointer;
    border-radius: var(--radius);
    padding: 4px;
    transition: background var(--transition);
    color: var(--color-text-secondary);
  }

  .expand-btn-collapsed:hover {
    background: var(--color-bg-hover);
    color: var(--color-text-primary);
  }

  .expand-btn-collapsed .expand-chevron {
    transition: transform var(--transition), color var(--transition);
    color: var(--color-text-muted);
  }

  .expand-btn-collapsed:hover .expand-chevron {
    transform: translateX(2px);
    color: var(--color-accent);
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
    position: relative;
    will-change: transform;
  }

  /* Growing accent indicator that slides in on the active item */
  .nav-item::before {
    content: "";
    position: absolute;
    left: 0;
    top: 50%;
    transform: translateY(-50%);
    width: 3px;
    height: 0;
    border-radius: 3px;
    background: var(--color-accent);
    transition: height var(--transition) var(--ease-spring);
  }

  .nav-item:hover {
    background: var(--color-bg-hover);
    color: var(--color-text-primary);
    transform: translateX(2px);
  }

  .nav-item.active {
    background: var(--color-accent-subtle);
    color: var(--color-accent);
  }

  .nav-item.active::before { height: 60%; }

  .nav-item.active .nav-icon { animation: navPop 0.25s var(--ease-spring); }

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

  /* Mobile Elements hidden on desktop */
  .mobile-top-bar, .sidebar-backdrop, .mobile-bottom-nav, .mobile-more-sheet {
    display: none;
  }

  /* 📱 MOBILE RESPONSIVE MEDIA QUERIES (<= 768px) */
  @media (max-width: 768px) {
    /* Mobile Top Header */
    .mobile-top-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      height: 56px;
      padding: 0 14px;
      background: rgba(19, 19, 28, 0.92);
      backdrop-filter: blur(16px);
      border-bottom: 1px solid var(--color-border);
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 100;
    }

    .mobile-menu-btn {
      display: none;
    }

    .mobile-header-title {
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--color-text-primary);
      flex: 1;
      text-align: left;
    }



    .mobile-user-avatar {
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
    }

    /* Mobile Side Drawer */
    .sidebar {
      position: fixed;
      top: 0;
      left: 0;
      bottom: 0;
      width: 270px !important;
      transform: translateX(-100%);
      box-shadow: var(--shadow-lg);
      z-index: 250;
    }

    .sidebar.mobile-drawer-open {
      transform: translateX(0);
    }

    .sidebar-backdrop {
      display: block;
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.7);
      backdrop-filter: blur(6px);
      z-index: 240;
      animation: fadeIn 0.2s ease;
    }

    /* Mobile Bottom Nav Bar */
    .mobile-bottom-nav {
      display: grid;
      grid-template-columns: 1fr 1fr 56px 1fr 1fr;
      align-items: center;
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      height: 64px;
      padding-bottom: env(safe-area-inset-bottom, 4px);
      background: rgba(19, 19, 28, 0.96);
      backdrop-filter: blur(18px);
      border-top: 1px solid var(--color-border-strong);
      z-index: 100;
    }

    .mobile-bottom-nav.more-open {
      display: none;
    }

    .bottom-nav-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      width: 100%;
      height: 100%;
      color: var(--color-text-muted);
      font-size: 0.68rem;
      font-weight: 500;
      transition: color var(--transition), transform var(--transition);
      cursor: pointer;
      padding: 0 2px;
      min-width: 0;
    }

    .bottom-nav-label {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }

    .bottom-nav-item:active {
      transform: scale(0.92);
    }

    .bottom-nav-item.active {
      color: var(--color-accent);
    }

    .bottom-nav-item.active .bottom-nav-icon { animation: navPop 0.3s var(--ease-spring); }

    .bottom-nav-icon {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    /* Center Elevated FAB Button */
    .bottom-fab-slot {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      height: 100%;
    }

    .bottom-fab-btn {
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: linear-gradient(135deg, var(--color-accent), #4F52D6);
      color: #fff;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 14px rgba(99, 102, 241, 0.45);
      margin-top: -16px;
      border: 3px solid var(--color-bg);
      transition: transform 0.15s ease, box-shadow 0.15s ease;
      cursor: pointer;
    }

    .bottom-fab-btn:active {
      transform: scale(0.9);
      box-shadow: 0 2px 8px rgba(99, 102, 241, 0.6);
    }

    /* Mobile More Navigation Sheet */
    .mobile-more-sheet {
      display: flex;
      flex-direction: column;
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      max-height: 75vh;
      background: var(--color-bg-card);
      border-top: 1px solid var(--color-border-strong);
      border-radius: 24px 24px 0 0;
      padding: 12px 16px calc(20px + env(safe-area-inset-bottom, 0px)) 16px;
      z-index: 250;
      box-shadow: 0 -8px 24px rgba(0,0,0,0.6);
      overflow-y: auto;
    }

    .sheet-handle-bar {
      width: 40px;
      height: 4px;
      background: var(--color-border-strong);
      border-radius: 2px;
      margin: 4px auto 12px auto;
    }

    .sheet-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
    }

    .sheet-title-row h3 {
      font-size: 1.1rem;
      font-weight: 700;
      color: var(--color-text-primary);
    }

    .more-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 16px;
    }

    .more-item-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 14px 8px;
      background: var(--color-bg-elevated);
      border: 1px solid var(--color-border);
      border-radius: var(--radius-lg);
      transition: all var(--transition);
      color: var(--color-text-secondary);
      text-align: center;
    }

    .more-item-card:active {
      transform: scale(0.95);
      background: var(--color-bg-hover);
    }

    .more-item-card.active {
      background: var(--color-accent-subtle);
      border-color: var(--color-accent);
      color: var(--color-accent);
    }

    .more-item-icon {
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .more-item-label {
      font-size: 0.786rem;
      font-weight: 600;
    }

    .sheet-account-footer {
      border-top: 1px solid var(--color-border);
      padding-top: 12px;
    }
  }

  .sidebar-search-container {
    padding: 0 12px 12px 12px;
  }

  .sidebar-search-container.collapsed {
    padding: 0 8px 12px 8px;
    display: flex;
    justify-content: center;
  }

  .cmd-trigger-btn {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 12px;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    color: var(--color-text-muted);
    font-size: 0.812rem;
    cursor: pointer;
    transition: all var(--transition);
  }

  .cmd-trigger-btn:hover {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(99, 102, 241, 0.3);
    color: var(--color-text);
  }

  .cmd-trigger-text {
    flex: 1;
    text-align: left;
  }

  .cmd-trigger-kbd {
    font-size: 0.688rem;
    font-weight: 600;
    background: rgba(255, 255, 255, 0.08);
    color: var(--color-text-muted);
    padding: 2px 5px;
    border-radius: 4px;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }

  .cmd-trigger-btn-collapsed {
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    color: var(--color-text-muted);
    cursor: pointer;
    transition: all var(--transition);
  }

  .cmd-trigger-btn-collapsed:hover {
    background: rgba(255, 255, 255, 0.08);
    color: var(--color-text);
  }

  @keyframes slideUp {
    from { transform: translateY(100%); }
    to { transform: translateY(0); }
  }

  .animate-slide-up {
    animation: slideUp 0.25s cubic-bezier(0.16, 1, 0.3, 1);
  }
</style>
