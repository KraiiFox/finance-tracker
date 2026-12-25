<script lang="ts">
  import { page } from '$app/stores';
  import { goto } from '$app/navigation';
  import { onMount, tick } from 'svelte';
  import { auth, commandPaletteOpen } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';
  import { theme, toggleTheme } from '$lib/theme';
  import QuickAddModal from '$lib/components/ui/QuickAddModal.svelte';

  const primary = [
    { href: '/dashboard', label: 'Overview' },
    { href: '/transactions', label: 'Transactions' },
    { href: '/analytics', label: 'Analytics' },
    { href: '/budgets', label: 'Budgets' },
    { href: '/bills', label: 'Bills' },
    { href: '/calendar', label: 'Calendar', wide: true },
  ];

  let secondary = $derived([
    { href: '/calendar', label: 'Calendar', desc: 'Day-by-day money flow', narrow: true },
    { href: '/map', label: 'Map', desc: 'Where you spend, place by place' },
    { href: '/categories', label: 'Categories', desc: 'Organise income and spending' },
    { href: '/automations', label: 'Automations', desc: 'Rules that categorise for you' },
    { href: '/tax', label: 'Tax Center', desc: 'Malaysian tax, reliefs and receipts' },
    { href: '/ai', label: 'AI Assistant', desc: 'Ask questions about your money' },
    ...($auth.user?.role === 'admin' ? [{ href: '/requests', label: 'Requests', desc: 'API request monitor' }] : []),
  ]);

  let path = $derived($page.url.pathname);
  const isActive = (href: string) => path === href || (href !== '/dashboard' && path.startsWith(href));
  let moreActive = $derived(secondary.some((s) => !s.narrow && isActive(s.href)));

  let showMore = $state(false);
  let showUser = $state(false);
  let showQuickAdd = $state(false);
  let scrolled = $state(false);

  let navEl: HTMLElement | undefined = $state();
  let bar = $state<{ left: number; width: number } | null>(null);

  function measure() {
    if (!navEl) return;
    const el = navEl.querySelector<HTMLElement>('.tn-link.active:not([hidden])');
    if (el && el.offsetParent !== null) {
      const n = navEl.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      bar = { left: r.left - n.left - navEl.clientLeft, width: r.width };
    }
    else bar = null;
  }

  $effect(() => {
    path;
    tick().then(() => { measure(); requestAnimationFrame(measure); });
  });

  let initials = $derived(
    ($auth.user?.displayName ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('')
  );

  async function logout() {
    try { await api.auth.logout(); } finally {
      setAccessToken(null);
      auth.logout();
      goto('/login');
    }
  }

  function closeMenus() { showMore = false; showUser = false; }

  onMount(() => {
    const main = document.querySelector<HTMLElement>('.main-content');
    const onScroll = () => (scrolled = (main?.scrollTop ?? 0) > 4);
    main?.addEventListener('scroll', onScroll, { passive: true });
    const onDoc = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.tn-menu-wrap')) closeMenus();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeMenus(); };
    document.addEventListener('click', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', measure);
    const ro = new ResizeObserver(measure);
    if (navEl) ro.observe(navEl);
    return () => {
      main?.removeEventListener('scroll', onScroll);
      document.removeEventListener('click', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', measure);
      ro.disconnect();
    };
  });
</script>

<header class="topnav" class:scrolled>
  <div class="tn-inner">
    <a href="/dashboard" class="tn-brand" aria-label="Finance Tracker home">
      <span class="tn-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
          <path d="M4 17.5 9.5 12l3.5 3.5L20 8.5" />
        </svg>
      </span>
      <span class="tn-word">Finance Tracker</span>
    </a>

    <nav class="tn-nav" bind:this={navEl} aria-label="Primary">
      {#each primary as item}
        <a href={item.href} class="tn-link" class:wide={item.wide} class:active={isActive(item.href)} aria-current={isActive(item.href) ? 'page' : undefined}>
          {item.label}
        </a>
      {/each}

      <div class="tn-menu-wrap">
        <button
          class="tn-link tn-more"
          class:active={moreActive}
          aria-haspopup="menu"
          aria-expanded={showMore}
          onclick={() => { showMore = !showMore; showUser = false; }}
        >
          More
          <svg class="chev" class:open={showMore} width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        {#if showMore}
          <div class="tn-menu more-menu" role="menu">
            {#each secondary as s, i}
              <a
                href={s.href}
                class="tn-menu-item"
                class:narrow={s.narrow}
                class:current={isActive(s.href)}
                role="menuitem"
                onclick={closeMenus}
                style="animation-delay:{i * 22}ms"
              >
                <span class="mi-label">{s.label}</span>
                <span class="mi-desc">{s.desc}</span>
              </a>
            {/each}
          </div>
        {/if}
      </div>

      {#if bar}
        <span class="tn-bar" style="transform: translateX({bar.left}px); width: {bar.width}px"></span>
      {/if}
    </nav>

    <div class="tn-right">
      <button class="tn-search" onclick={() => commandPaletteOpen.set(true)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <span>Search</span>
        <kbd>⌘K</kbd>
      </button>

      <button class="btn btn-accent tn-new" onclick={() => (showQuickAdd = true)}>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        <span>New</span>
      </button>

      <button class="tn-icon" onclick={toggleTheme} aria-label={$theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={$theme === 'dark' ? 'Light mode' : 'Dark mode'}>
        {#key $theme}
          <span class="swap">
            {#if $theme === 'dark'}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
            {:else}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
            {/if}
          </span>
        {/key}
      </button>

      {#if $auth.user}
        <div class="tn-menu-wrap">
          <button class="tn-avatar" class:active={isActive('/settings')} onclick={() => { showUser = !showUser; showMore = false; }} aria-haspopup="menu" aria-expanded={showUser} aria-label="Account menu">
            {initials}
          </button>
          {#if showUser}
            <div class="tn-menu user-menu" role="menu">
              <div class="um-head">
                <div class="um-name">{$auth.user.displayName}</div>
                <div class="um-handle">@{$auth.user.username}</div>
              </div>
              <a href="/settings" class="tn-menu-item row" role="menuitem" onclick={closeMenus}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
                Settings
              </a>
              <button class="tn-menu-item row danger" role="menuitem" onclick={logout}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                Sign out
              </button>
            </div>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</header>

<QuickAddModal open={showQuickAdd} onclose={() => (showQuickAdd = false)} />

<style>
  .topnav {
    position: relative;
    z-index: 130;
    flex-shrink: 0;
    background: var(--color-bg);
    transition: box-shadow 0.25s ease, background-color 0.25s ease;
  }
  .topnav.scrolled { box-shadow: 0 8px 24px -18px rgba(0, 0, 0, 0.35); }

  .tn-inner {
    max-width: var(--page-max);
    margin: 0 auto;
    height: 76px;
    padding: 0 32px;
    display: flex;
    align-items: center;
    gap: 24px;
  }

  .tn-brand { display: flex; align-items: center; gap: 10px; flex-shrink: 0; }
  .tn-mark {
    width: 34px; height: 34px;
    border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    background: var(--color-coral);
    color: #fff;
    transition: transform 0.4s var(--ease-spring);
  }
  .tn-brand:hover .tn-mark { transform: rotate(-12deg) scale(1.08); }
  .tn-word { font-size: 1.143rem; font-weight: 800; letter-spacing: -0.03em; color: var(--color-text-primary); white-space: nowrap; }

  .tn-nav {
    position: relative;
    isolation: isolate;
    display: flex;
    align-items: center;
    gap: 2px;
    margin: 0 auto;
    padding: 5px;
    background: var(--color-bg-card);
    border-radius: 999px;
    box-shadow: var(--shadow-xs);
    min-width: 0;
  }
  .tn-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 38px;
    padding: 0 16px;
    border-radius: 999px;
    font-size: 0.929rem;
    font-weight: 700;
    color: var(--color-text-secondary);
    white-space: nowrap;
    position: relative;
    transition: color 0.25s ease, background-color 0.15s ease;
  }
  .tn-link:hover:not(.active) { color: var(--color-text-primary); background: var(--color-bg-hover); }
  .tn-link.active { color: var(--color-on-primary); }
  .tn-more.active { color: var(--color-on-primary); }
  .tn-bar {
    position: absolute;
    left: 0;
    top: 5px;
    bottom: 5px;
    background: var(--color-primary);
    border-radius: 999px;
    z-index: -1;
    transition: transform 0.42s var(--ease-spring), width 0.42s var(--ease-spring);
    pointer-events: none;
  }
  .chev { transition: transform 0.2s var(--ease-out); opacity: 0.7; }
  .chev.open { transform: rotate(180deg); }

  .tn-menu-wrap { position: relative; display: flex; align-items: center; }
  .tn-menu {
    position: absolute;
    top: calc(100% + 12px);
    background: var(--color-bg-card);
    border-radius: 22px;
    box-shadow: var(--shadow-lg);
    padding: 8px;
    z-index: 200;
    transform-origin: top center;
    animation: menuIn 0.22s var(--ease-spring) both;
  }
  @keyframes menuIn { from { opacity: 0; transform: translateY(-6px) scale(0.96); } to { opacity: 1; transform: none; } }
  .more-menu { right: 0; width: 300px; }
  .user-menu { right: 0; width: 230px; transform-origin: top right; }

  .tn-menu-item {
    display: flex;
    flex-direction: column;
    gap: 1px;
    width: 100%;
    text-align: left;
    padding: 10px 14px;
    border-radius: 14px;
    transition: background-color var(--transition-fast), transform 0.15s ease;
    animation: fadeIn 0.24s var(--ease-out) both;
  }
  .tn-menu-item:hover { background: var(--color-bg-hover); transform: translateX(2px); }
  .tn-menu-item.current { background: var(--color-accent-subtle); }
  .tn-menu-item.current .mi-label { color: var(--color-accent); }
  .tn-menu-item.narrow { display: none; }
  .mi-label { font-size: 0.929rem; font-weight: 700; color: var(--color-text-primary); }
  .mi-desc { font-size: 0.821rem; color: var(--color-text-muted); }
  .tn-menu-item.row { flex-direction: row; align-items: center; gap: 10px; font-size: 0.929rem; font-weight: 600; color: var(--color-text-primary); }
  .tn-menu-item.row svg { color: var(--color-text-muted); }
  .tn-menu-item.danger { color: var(--color-expense); }
  .tn-menu-item.danger svg { color: currentColor; }
  .um-head { padding: 10px 14px 12px; border-bottom: 1px solid var(--color-border); margin-bottom: 6px; }
  .um-name { font-weight: 800; font-size: 0.964rem; }
  .um-handle { font-size: 0.821rem; color: var(--color-text-muted); }

  .tn-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
  .tn-search {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    width: 40px; height: 40px;
    border-radius: 999px;
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    box-shadow: var(--shadow-xs);
    transition: transform 0.2s var(--ease-spring), box-shadow var(--transition);
  }
  .tn-search span, .tn-search kbd { display: none; }
  .tn-search:hover { transform: scale(1.06); box-shadow: var(--shadow-sm); }
  .tn-new { height: 40px; padding: 0 16px; }

  .tn-icon {
    width: 40px; height: 40px;
    display: flex; align-items: center; justify-content: center;
    border-radius: 999px;
    background: var(--color-bg-card);
    color: var(--color-text-primary);
    box-shadow: var(--shadow-xs);
    transition: transform 0.2s var(--ease-spring), box-shadow var(--transition);
  }
  .tn-icon:hover { transform: scale(1.06); box-shadow: var(--shadow-sm); }
  .swap { display: flex; animation: swapIn 0.45s var(--ease-spring) both; }
  @keyframes swapIn { from { opacity: 0; transform: rotate(-120deg) scale(0.4); } to { opacity: 1; transform: none; } }

  .tn-avatar {
    width: 40px; height: 40px;
    border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    font-size: 0.857rem; font-weight: 800;
    color: var(--color-accent);
    background: var(--color-accent-subtle);
    transition: transform 0.2s var(--ease-spring), box-shadow 0.2s ease;
  }
  .tn-avatar:hover, .tn-avatar[aria-expanded='true'] { transform: scale(1.06); box-shadow: 0 0 0 4px var(--color-accent-subtle); }

  @media (max-width: 1240px) {
    .tn-inner { gap: 16px; padding: 0 20px; }
    .tn-link { padding: 0 12px; }
    .tn-link.wide { display: none; }
    .tn-menu-item.narrow { display: flex; }
    .tn-word { display: none; }
  }
  @media (max-width: 960px) {
    .tn-new span { display: none; }
    .tn-new { width: 40px; padding: 0; }
    .tn-link { padding: 0 10px; font-size: 0.857rem; }
  }
  @media (max-width: 768px) {
    .topnav { display: none; }
  }
</style>
