<script lang="ts">
  import { page } from '$app/stores';
  import { base } from '$app/paths';
  import { auth, sidebarOpen, commandPaletteOpen } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';
  import { goto } from '$app/navigation';
  import { onMount } from 'svelte';
  import QuickAddModal from '$lib/components/ui/QuickAddModal.svelte';
  import { vibrate } from '$lib/components/ui/nativeFx';
  import { theme, toggleTheme } from '$lib/theme';

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
    { href: '/transactions', label: 'Transactions', icon: 'arrow-left-right' },
    { href: '/analytics', label: 'Analytics', icon: 'pie-chart' },
    { href: '/calendar', label: 'Calendar', icon: 'calendar' },
    { href: '/map', label: 'Map', icon: 'map-pin' },
    { href: '/bills', label: 'Bills', icon: 'repeat' },
    { href: '/budgets', label: 'Budgets', icon: 'wallet' },
    { href: '/categories', label: 'Categories', icon: 'tag' },
    { href: '/automations', label: 'Automations', icon: 'zap' },
    { href: '/tax', label: 'Tax Center', icon: 'receipt' },
    { href: '/ai', label: 'AI Assistant', icon: 'sparkles' },
  ];

  let navItemsVisible = $derived(
    $auth.user?.role === 'admin'
      ? [...navItems, { href: '/requests', label: 'Requests', icon: 'activity' as string }]
      : navItems
  );

  // Desktop sidebar groups (same destinations as navItemsVisible)
  const groupOf: Record<string, string> = {
    '/dashboard': 'Overview', '/transactions': 'Overview', '/analytics': 'Overview', '/calendar': 'Overview', '/map': 'Overview',
    '/bills': 'Planning', '/budgets': 'Planning', '/categories': 'Planning', '/automations': 'Planning',
    '/tax': 'Tools', '/ai': 'Tools', '/requests': 'Admin',
  };
  let navGroups = $derived.by(() => {
    const out: { title: string; items: typeof navItemsVisible }[] = [];
    for (const item of navItemsVisible) {
      const title = groupOf[item.href] ?? 'Tools';
      let g = out.find((x) => x.title === title);
      if (!g) out.push((g = { title, items: [] }));
      g.items.push(item);
    }
    return out;
  });

  let initials = $derived(
    ($auth.user?.displayName ?? '?')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('')
  );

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
    const matched = [...navItemsVisible, ...bottomItems].find(item => isActive(item.href));
    return matched ? matched.label : 'Finance Tracker';
  });

  // ── Sliding bottom-nav indicator (native tab pose) ──
  let bottomNavEl: HTMLElement | undefined = $state();
  let indicator = $state<{ left: number; width: number } | null>(null);

  let activeIndicatorKey = $derived.by(() => {
    if (showMoreSheet) return 'more';
    if (isActive('/dashboard')) return 'dashboard';
    if (isActive('/transactions')) return 'transactions';
    if (isActive('/budgets')) return 'budgets';
    return null;
  });

  function measureIndicator() {
    if (!bottomNavEl || typeof window === 'undefined' || window.innerWidth > 768) return;
    const key = activeIndicatorKey ?? '';
    const btn = [...bottomNavEl.querySelectorAll<HTMLElement>('.bottom-nav-item')].find(
      (b) => b.dataset.tab === key
    );
    if (btn) {
      const nav = bottomNavEl.getBoundingClientRect();
      const b = btn.getBoundingClientRect();
      indicator = { left: b.left - nav.left, width: b.width };
    } else {
      indicator = null;
    }
  }

  $effect(() => {
    activeIndicatorKey;
    if (typeof requestAnimationFrame !== 'undefined') {
      requestAnimationFrame(measureIndicator);
    }
  });

  onMount(() => {
    const ro = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => requestAnimationFrame(measureIndicator))
      : null;
    if (bottomNavEl && ro) ro.observe(bottomNavEl);
    window.addEventListener('resize', measureIndicator);

    // Swipe in from the LEFT screen edge to open the drawer.
    let eStartX = 0;
    let eActive = false;
    function onWinTouchStart(e: TouchEvent) {
      if (window.innerWidth > 768 || $sidebarOpen) return;
      const t = e.touches[0];
      if (t.clientX <= 22) {
        eStartX = t.clientX;
        eActive = true;
      }
    }
    function onWinTouchMove(e: TouchEvent) {
      if (!eActive) return;
      const t = e.touches[0];
      const dx = t.clientX - eStartX;
      if (dx > 40) {
        eActive = false;
        vibrate(12);
        sidebarOpen.set(true);
      }
    }
    function onWinTouchEnd() { eActive = false; }

    window.addEventListener('touchstart', onWinTouchStart, { passive: true });
    window.addEventListener('touchmove', onWinTouchMove, { passive: true });
    window.addEventListener('touchend', onWinTouchEnd);

    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measureIndicator);
      window.removeEventListener('touchstart', onWinTouchStart);
      window.removeEventListener('touchmove', onWinTouchMove);
      window.removeEventListener('touchend', onWinTouchEnd);
    };
  });

  // ── More-sheet drag-to-dismiss ──
  let sheetEl: HTMLElement | undefined = $state();
  let sheetDrag = $state(0);
  let sheetDragging = $state(false);
  let sheetStartY = 0;
  let sheetStartX = 0;
  let sheetInitialScrollTop = 0;

  function onSheetTouchStart(e: TouchEvent) {
    if (typeof window === 'undefined' || window.innerWidth > 768) return;
    if (e.touches.length > 1) return;
    const t = e.touches[0];
    sheetStartY = t.clientY;
    sheetStartX = t.clientX;
    sheetDrag = 0;
    sheetInitialScrollTop = sheetEl?.scrollTop ?? 0;
    sheetDragging = false;
  }

  function onSheetTouchMove(e: TouchEvent) {
    if (!sheetEl) return;
    const t = e.touches[0];
    const dy = t.clientY - sheetStartY;
    const dx = t.clientX - sheetStartX;
    const currentScroll = sheetEl.scrollTop;

    if (!sheetDragging) {
      if (sheetInitialScrollTop <= 0 && currentScroll <= 0 && dy > 4 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        sheetDragging = true;
      } else {
        return;
      }
    }

    if (sheetDragging) {
      if (e.cancelable) e.preventDefault();
      if (sheetEl) sheetEl.scrollTop = 0;
      sheetDrag = Math.max(0, dy);
    }
  }

  function onSheetTouchEnd() {
    if (!sheetDragging) return;
    sheetDragging = false;
    if (sheetDrag > 80) {
      vibrate(10);
      showMoreSheet = false;
    }
    sheetDrag = 0;
  }
</script>

{#snippet NavIcon(name: string)}
  {#if name === 'layout-dashboard'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>
  {:else if name === 'arrow-left-right'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M8 3 4 7l4 4" /><path d="M4 7h16" /><path d="m16 21 4-4-4-4" /><path d="M20 17H4" /></svg>
  {:else if name === 'pie-chart'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.21 15.89A10 10 0 1 1 8 2.83"/><path d="M22 12A10 10 0 0 0 12 2v10z"/></svg>
  {:else if name === 'calendar'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
  {:else if name === 'map-pin'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" /><circle cx="12" cy="10" r="3" /></svg>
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
  {:else if name === 'activity'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 12h-4l-3 9L9 3l-3 9H2" /></svg>
  {:else if name === 'grid'}
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
  {/if}
{/snippet}

{#snippet BrandMark(size: number)}
  <span class="brand-mark" style="width:{size}px;height:{size}px;" aria-hidden="true">
    <svg viewBox="0 0 24 24" width={size * 0.6} height={size * 0.6} fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M4 17.5 9.5 12l3.5 3.5L20 8.5" />
      <circle cx="20" cy="8.5" r="1.6" fill="var(--brand-dot)" stroke="none" />
    </svg>
  </span>
{/snippet}

{#snippet ThemeIcon()}
  {#if $theme === 'dark'}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
  {:else}
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
  {/if}
{/snippet}

<!-- Mobile Top Header Bar -->
<header class="mobile-top-bar">
  <button class="mobile-menu-btn" onclick={() => sidebarOpen.update(v => !v)} aria-label="Toggle drawer">
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
      <line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>
    </svg>
  </button>

  <div class="mobile-header-brand">
    {@render BrandMark(24)}
    {#key currentPageTitle}
      <div class="mobile-header-title truncate">{currentPageTitle}</div>
    {/key}
  </div>

  <button class="mobile-icon-btn" onclick={toggleTheme} aria-label="Toggle dark mode">
    {@render ThemeIcon()}
  </button>
  {#if $auth.user}
    <a href="/settings" class="mobile-user-avatar" title={$auth.user.displayName}>
      {initials}
    </a>
  {/if}
</header>

<!-- Mobile Backdrop Overlay -->
{#if $sidebarOpen || showMoreSheet}
  <!-- svelte-ignore a11y_click_events_have_key_events -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class="sidebar-backdrop" onclick={closeMobile}></div>
{/if}

<!-- Sidebar / Slide-out Drawer -->
<aside class="sidebar" class:collapsed={!$sidebarOpen} class:mobile-drawer-open={$sidebarOpen}>
  <div class="sidebar-brand">
    {#if $sidebarOpen}
      <a href="/dashboard" class="brand-link" onclick={closeMobile}>
        {@render BrandMark(26)}
        <span class="brand-name">Finance Tracker</span>
      </a>
      <button
        type="button"
        class="icon-btn collapse-btn"
        onclick={() => sidebarOpen.set(false)}
        title="Collapse sidebar"
        aria-label="Collapse sidebar"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
          <rect x="3" y="3" width="18" height="18" rx="2"/>
          <path d="M9 3v18"/>
          <path d="m15 15-3-3 3-3"/>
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
        {@render BrandMark(28)}
      </button>
    {/if}
  </div>

  <div class="sidebar-search-container" class:collapsed={!$sidebarOpen}>
    {#if $sidebarOpen}
      <button class="cmd-trigger-btn" onclick={() => commandPaletteOpen.set(true)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <span class="cmd-trigger-text">Search or jump to…</span>
        <kbd class="cmd-trigger-kbd">⌘K</kbd>
      </button>
    {:else}
      <button class="cmd-trigger-btn-collapsed" onclick={() => commandPaletteOpen.set(true)} title="Search (⌘K)" aria-label="Search">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
      </button>
    {/if}
  </div>

  <nav class="sidebar-nav">
    {#each navGroups as group}
      <div class="nav-group">
        {#if $sidebarOpen}
          <div class="nav-group-title">{group.title}</div>
        {:else}
          <div class="nav-group-sep"></div>
        {/if}
        <ul>
          {#each group.items as item}
            <li>
              <a
                href={item.href}
                class="nav-item"
                class:active={isActive(item.href)}
                onclick={closeMobile}
                title={!$sidebarOpen ? item.label : ''}
                aria-current={isActive(item.href) ? 'page' : undefined}
              >
                <span class="nav-icon">{@render NavIcon(item.icon)}</span>
                {#if $sidebarOpen}
                  <span class="nav-label">{item.label}</span>
                {/if}
              </a>
            </li>
          {/each}
        </ul>
      </div>
    {/each}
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
    <button
      type="button"
      class="nav-item theme-item"
      onclick={toggleTheme}
      title={!$sidebarOpen ? ($theme === 'dark' ? 'Light mode' : 'Dark mode') : ''}
      aria-label="Toggle dark mode"
    >
      <span class="nav-icon theme-icon">
        {#key $theme}<span class="theme-swap">{@render ThemeIcon()}</span>{/key}
      </span>
      {#if $sidebarOpen}
        <span class="nav-label">{$theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
      {/if}
    </button>

    {#if $auth.user && $sidebarOpen}
      <div class="user-section">
        <div class="user-avatar">{initials}</div>
        <div class="user-info min-w-0">
          <div class="user-name truncate">{$auth.user.displayName}</div>
          <div class="user-handle truncate">@{$auth.user.username}</div>
        </div>
        <button class="icon-btn" onclick={logout} title="Sign out" aria-label="Sign out">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
        </button>
      </div>
    {:else if $auth.user}
      <button class="user-avatar collapsed-avatar" onclick={() => sidebarOpen.set(true)} title={$auth.user.displayName} aria-label="Expand sidebar">{initials}</button>
    {/if}
  </div>
</aside>

<!-- Mobile Bottom Navigation Bar -->
<nav class="mobile-bottom-nav" class:more-open={showMoreSheet} bind:this={bottomNavEl}>
  {#if indicator}
    <span class="bn-indicator" style={`transform: translateX(${indicator.left}px); width: ${indicator.width}px;`}></span>
  {/if}

  <a href="/dashboard" class="bottom-nav-item" data-tab="dashboard" class:active={isActive('/dashboard')}>
    <span class="bottom-nav-icon">{@render NavIcon('layout-dashboard')}</span>
    <span class="bottom-nav-label">Home</span>
  </a>

  <a href="/transactions" class="bottom-nav-item" data-tab="transactions" class:active={isActive('/transactions') && !showMoreSheet}>
    <span class="bottom-nav-icon">{@render NavIcon('arrow-left-right')}</span>
    <span class="bottom-nav-label">Activity</span>
  </a>

  <div class="bottom-fab-slot">
    <button type="button" class="bottom-fab-btn" onclick={() => showQuickAdd = true} aria-label="Quick Log Entry">
      <svg class="fab-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
        <line x1="12" y1="5.5" x2="12" y2="18.5" />
        <line x1="5.5" y1="12" x2="18.5" y2="12" />
      </svg>
    </button>
  </div>

  <a href="/budgets" class="bottom-nav-item" data-tab="budgets" class:active={isActive('/budgets') && !showMoreSheet}>
    <span class="bottom-nav-icon">{@render NavIcon('wallet')}</span>
    <span class="bottom-nav-label">Budgets</span>
  </a>

  <button
    type="button"
    class="bottom-nav-item"
    data-tab="more"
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
  <div
    class="mobile-more-sheet animate-slide-up"
    class:dragging={sheetDragging}
    bind:this={sheetEl}
    style={`transform: translateY(${sheetDrag}px);`}
    ontouchstart={onSheetTouchStart}
    ontouchmove={onSheetTouchMove}
    ontouchend={onSheetTouchEnd}
    ontouchcancel={onSheetTouchEnd}
  >
    <div
      class="sheet-handle-bar-wrapper"
      role="button"
      aria-label="Drag down to close"
      tabindex="0"
      onclick={(e) => e.stopPropagation()}
    >
      <div class="sheet-handle-bar"></div>
    </div>
    <div class="sheet-title-row">
      <h3>Menu</h3>
      <button class="icon-btn" onclick={() => showMoreSheet = false} aria-label="Close menu">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>

    <div class="more-list">
      {#each [...navItemsVisible, { href: '/settings', label: 'Settings', icon: 'settings' }] as item, i}
        <a
          href={item.href}
          class="more-item-card"
          class:active={isActive(item.href)}
          onclick={closeMobile}
          style="animation-delay:{i * 18}ms"
        >
          <span class="more-item-icon">{@render NavIcon(item.icon)}</span>
          <span class="more-item-label">{item.label}</span>
          <svg class="more-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
        </a>
      {/each}
    </div>

    <div class="sheet-account-footer">
      {#if $auth.user}
        <div class="user-section w-full">
          <div class="user-avatar">{initials}</div>
          <div class="user-info min-w-0">
            <div class="user-name truncate">{$auth.user.displayName}</div>
            <div class="user-handle truncate">@{$auth.user.username}</div>
          </div>
          <button class="btn btn-secondary btn-sm" onclick={toggleTheme} aria-label="Toggle dark mode">{@render ThemeIcon()}</button>
          <button class="btn btn-secondary btn-sm text-expense" onclick={logout}>Sign out</button>
        </div>
      {/if}
    </div>
  </div>
{/if}

<!-- Quick Add Modal -->
<QuickAddModal open={showQuickAdd} onclose={() => showQuickAdd = false} />

<style>
  /* ── Brand ─────────────────────────────────────────── */
  .brand-mark {
    --brand-dot: #4ADE9B;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: var(--color-coral);
    color: #fff;
    flex-shrink: 0;
    transition: transform 0.3s var(--ease-spring);
  }
  :global(:root[data-theme="dark"]) .brand-mark { --brand-dot: #0F6B50; }

  /* ── Desktop sidebar ───────────────────────────────── */
  .sidebar {
    width: var(--sidebar-w);
    height: 100vh;
    height: 100dvh;
    position: sticky;
    top: 0;
    background: var(--color-bg-elevated);
    border-right: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    transition: width 260ms var(--ease-out);
    overflow: hidden;
    z-index: 120;
  }
  .sidebar.collapsed { width: var(--sidebar-w-collapsed); }

  .sidebar-brand {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px 0 14px;
    height: 56px;
    flex-shrink: 0;
  }
  .sidebar.collapsed .sidebar-brand { padding: 0; justify-content: center; }

  .brand-link {
    display: flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
    flex: 1;
  }
  .brand-link:hover .brand-mark { transform: rotate(-6deg) scale(1.05); }

  .brand-name {
    font-size: 0.964rem;
    font-weight: 600;
    letter-spacing: -0.015em;
    color: var(--color-text-primary);
    white-space: nowrap;
    animation: fadeIn 0.25s var(--ease-out) both;
  }

  .icon-btn {
    width: 28px;
    height: 28px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius-sm);
    color: var(--color-text-muted);
    flex-shrink: 0;
    transition: background-color var(--transition), color var(--transition), transform 90ms ease;
  }
  .icon-btn:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .icon-btn:active { transform: scale(0.92); }

  .expand-btn-collapsed {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: var(--radius);
    transition: background-color var(--transition);
  }
  .expand-btn-collapsed:hover { background: var(--color-bg-active); }
  .expand-btn-collapsed:hover .brand-mark { transform: scale(1.06); }

  /* ── Search trigger ────────────────────────────────── */
  .sidebar-search-container { padding: 2px 10px 10px; }
  .sidebar-search-container.collapsed { padding: 2px 0 10px; display: flex; justify-content: center; }

  .cmd-trigger-btn {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 6px 0 10px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    color: var(--color-text-muted);
    font-size: 0.857rem;
    box-shadow: var(--shadow-xs);
    transition: border-color var(--transition), color var(--transition), box-shadow var(--transition);
  }
  .cmd-trigger-btn:hover { border-color: var(--color-border-strong); color: var(--color-text-secondary); box-shadow: var(--shadow-sm); }
  .cmd-trigger-text { flex: 1; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cmd-trigger-kbd { font-size: 0.679rem; padding: 0 4px; line-height: 16px; }

  .cmd-trigger-btn-collapsed {
    width: 36px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--radius);
    color: var(--color-text-muted);
    transition: background-color var(--transition), color var(--transition);
  }
  .cmd-trigger-btn-collapsed:hover { background: var(--color-bg-active); color: var(--color-text-primary); }

  /* ── Navigation ────────────────────────────────────── */
  .sidebar-nav {
    flex: 1;
    padding: 2px 10px 12px;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: none;
  }
  .sidebar.collapsed .sidebar-nav { padding: 2px 10px 12px; }
  .sidebar-nav::-webkit-scrollbar { display: none; }

  .nav-group + .nav-group { margin-top: 14px; }
  .nav-group-title {
    font-size: 0.75rem;
    font-weight: 500;
    color: var(--color-text-muted);
    padding: 0 8px 4px;
    white-space: nowrap;
    animation: fadeIn 0.25s var(--ease-out) both;
  }
  .nav-group-sep { height: 1px; background: var(--color-border); margin: 0 6px 8px; }
  .nav-group:first-child .nav-group-sep { display: none; }

  .sidebar-nav ul { list-style: none; display: flex; flex-direction: column; gap: 1px; }

  .nav-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    height: 32px;
    padding: 0 8px;
    border-radius: var(--radius-sm);
    color: var(--color-text-secondary);
    font-size: 0.893rem;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    border: 1px solid transparent;
    transition: background-color var(--transition-fast), color var(--transition-fast), border-color var(--transition-fast);
  }
  .sidebar.collapsed .nav-item { justify-content: center; padding: 0; height: 36px; }

  .nav-item:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .nav-item:hover .nav-icon { transform: translateX(1px); }

  .nav-item.active {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    border-color: var(--color-border);
    box-shadow: var(--shadow-sm);
  }
  .nav-item.active .nav-icon { color: var(--color-accent); animation: navPop 0.3s var(--ease-spring); }

  .nav-icon {
    width: 18px;
    height: 18px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: var(--color-text-muted);
    transition: color var(--transition-fast), transform var(--transition);
  }
  .nav-item:hover .nav-icon { color: var(--color-text-primary); }
  .nav-icon :global(svg) { width: 16px; height: 16px; stroke-width: 1.75; }

  .nav-label { overflow: hidden; text-overflow: ellipsis; animation: fadeIn 0.22s var(--ease-out) both; }

  .theme-icon { overflow: hidden; }
  .theme-swap { display: flex; animation: themeSwap 0.4s var(--ease-spring) both; }
  @keyframes themeSwap { from { transform: rotate(-90deg) scale(0.5); opacity: 0; } to { transform: none; opacity: 1; } }

  .sidebar-bottom {
    padding: 8px 10px 10px;
    border-top: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .user-section {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 4px 2px 6px;
    margin-top: 6px;
    border-top: 1px solid var(--color-border);
    padding-top: 10px;
  }

  .user-avatar {
    width: 28px;
    height: 28px;
    background: var(--color-accent-subtle);
    border: 1px solid var(--color-accent-muted);
    color: var(--color-accent);
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.714rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    flex-shrink: 0;
  }
  .collapsed-avatar { margin: 8px auto 2px; cursor: pointer; transition: transform 0.2s var(--ease-spring); }
  .collapsed-avatar:hover { transform: scale(1.08); }

  .user-info { flex: 1; min-width: 0; line-height: 1.3; }
  .user-name { font-size: 0.857rem; font-weight: 500; color: var(--color-text-primary); }
  .user-handle { font-size: 0.75rem; color: var(--color-text-muted); }

  /* Desktop uses TopNav; the aside only exists as the mobile drawer */
  @media (min-width: 769px) { .sidebar { display: none; } }

  /* Hidden on desktop */
  .mobile-top-bar, .sidebar-backdrop, .mobile-bottom-nav, .mobile-more-sheet { display: none; }

  /* ── Mobile (≤768px) ───────────────────────────────── */
  @media (max-width: 768px) {
    .mobile-top-bar {
      display: flex;
      align-items: center;
      gap: 6px;
      height: var(--native-topbar-h);
      padding: var(--safe-top) calc(12px + var(--safe-right)) 0 calc(14px + var(--safe-left));
      background: color-mix(in srgb, var(--color-bg) 86%, transparent);
      backdrop-filter: blur(16px) saturate(1.4);
      -webkit-backdrop-filter: blur(16px) saturate(1.4);
      border-bottom: 1px solid var(--color-border);
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 100;
    }
    .mobile-menu-btn { display: none; }
    .mobile-header-brand { display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0; }
    .mobile-header-title {
      font-size: 1.214rem;
      font-weight: 800;
      letter-spacing: -0.03em;
      color: var(--color-text-primary);
      animation: fadeIn 0.25s var(--ease-out) both;
    }
    .mobile-icon-btn {
      width: 36px; height: 36px;
      display: flex; align-items: center; justify-content: center;
      border-radius: 50%;
      color: var(--color-text-secondary);
    }
    .mobile-icon-btn:active { background: var(--color-bg-active); }
    .mobile-user-avatar {
      width: 30px;
      height: 30px;
      background: var(--color-accent-subtle);
      border: 1px solid var(--color-accent-muted);
      color: var(--color-accent);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.714rem;
      font-weight: 600;
    }

    .sidebar {
      position: fixed;
      top: 0;
      left: 0;
      bottom: 0;
      width: 280px !important;
      transform: translateX(-100%);
      box-shadow: var(--shadow-lg);
      z-index: 250;
      transition: transform 360ms var(--ease-slide);
      will-change: transform;
      padding-top: var(--safe-top);
      padding-bottom: var(--safe-bottom);
      background: var(--color-bg-card);
    }
    .sidebar.mobile-drawer-open { transform: translateX(0); }

    .sidebar-backdrop {
      display: block;
      position: fixed;
      inset: 0;
      background: var(--color-bg-overlay);
      z-index: 240;
      animation: overlayIn 0.2s ease;
    }

    .mobile-bottom-nav {
      display: grid;
      grid-template-columns: 1fr 1fr 64px 1fr 1fr;
      align-items: center;
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      height: var(--native-navbar-h);
      padding-bottom: var(--safe-bottom);
      padding-left: var(--safe-left);
      padding-right: var(--safe-right);
      background: color-mix(in srgb, var(--color-bg-card) 90%, transparent);
      backdrop-filter: blur(20px) saturate(1.4);
      -webkit-backdrop-filter: blur(20px) saturate(1.4);
      border-top: 1px solid var(--color-border);
      z-index: 230;
    }
    .mobile-bottom-nav.more-open { display: none; }

    .bn-indicator {
      position: absolute;
      top: 8px;
      height: 32px;
      left: 0;
      border-radius: 999px;
      background: var(--color-accent-subtle);
      transform-origin: center;
      transform-origin: center;
      transition: transform 340ms var(--ease-ios), width 340ms var(--ease-ios);
      will-change: transform, width;
      pointer-events: none;
      z-index: 1;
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
      font-size: 0.679rem;
      font-weight: 500;
      transition: color var(--transition), transform var(--transition);
      cursor: pointer;
      padding: 0 2px;
      min-width: 0;
      position: relative;
      z-index: 2;
    }
    .bottom-nav-label { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
    .bottom-nav-item:active { transform: scale(0.92); }
    .bottom-nav-item.active { color: var(--color-accent); font-weight: 700; }
    .bottom-nav-item.active .bottom-nav-icon { color: var(--color-accent); animation: navPop 0.3s var(--ease-spring); }
    .bottom-nav-icon { display: flex; align-items: center; justify-content: center; }
    .bottom-nav-icon :global(svg) { width: 20px; height: 20px; stroke-width: 1.75; }

    .bottom-fab-slot { display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; }
    .bottom-fab-btn {
      width: 54px;
      height: 54px;
      border-radius: 50%;
      background: var(--color-coral);
      color: var(--color-on-coral);
      margin-top: -18px;
      border: 4px solid var(--color-bg);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: var(--shadow-md);
      touch-action: manipulation;
      -webkit-tap-highlight-color: transparent;
      transition: transform 300ms var(--ease-ios), box-shadow 200ms ease;
      cursor: pointer;
      will-change: transform;
    }
    .bottom-fab-btn:active { transform: scale(0.9) rotate(90deg); }

    .mobile-more-sheet {
      display: flex;
      flex-direction: column;
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      max-height: 80vh;
      background: var(--color-bg-card);
      border-top: 1px solid var(--color-border);
      border-radius: 28px 28px 0 0;
      padding: 8px 12px calc(16px + env(safe-area-inset-bottom, 0px));
      z-index: 250;
      box-shadow: var(--shadow-lg);
      overflow-y: auto;
      transition: transform 280ms var(--ease-ios);
    }
    .mobile-more-sheet.dragging { transition: none !important; overscroll-behavior-y: contain; }

    .sheet-handle-bar-wrapper {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      padding: 4px 0 8px;
      cursor: grab;
      touch-action: none;
    }
    .sheet-handle-bar { width: 36px; height: 4px; background: var(--color-border-strong); border-radius: 3px; }

    .sheet-title-row { display: flex; align-items: center; justify-content: space-between; padding: 0 4px 8px; }
    .sheet-title-row h3 { font-size: 1.071rem; font-weight: 600; }

    .more-list { display: flex; flex-direction: column; margin-bottom: 12px; }
    .more-item-card {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 0 8px;
      height: 52px;
      border-radius: 16px;
      color: var(--color-text-primary);
      font-size: 0.964rem;
      font-weight: 500;
      animation: fadeIn 0.3s var(--ease-out) both;
      transition: background-color var(--transition-fast);
    }
    .more-item-card:active { background: var(--color-bg-hover); }
    .more-item-card.active { background: var(--color-bg-elevated); }
    .more-item-card.active .more-item-icon { color: var(--color-accent); }
    .more-item-icon {
      width: 36px; height: 36px;
      display: flex; align-items: center; justify-content: center;
      border-radius: 50%;
      background: var(--color-bg-elevated);
      color: var(--color-text-secondary);
    }
    .more-item-icon :global(svg) { width: 16px; height: 16px; stroke-width: 1.75; }
    .more-item-label { flex: 1; }
    .more-chevron { color: var(--color-text-muted); }

    .sheet-account-footer { border-top: 1px solid var(--color-border); padding-top: 4px; }
    .sheet-account-footer .user-section { border-top: none; margin-top: 0; gap: 8px; }
  }

  @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
  .animate-slide-up { animation: slideUp 0.32s cubic-bezier(0.16, 1, 0.3, 1); }
</style>
