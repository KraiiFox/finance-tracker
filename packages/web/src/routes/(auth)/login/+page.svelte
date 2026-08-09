<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { auth, toasts, settings } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';

  let username = $state('');
  let password = $state('');
  let showPassword = $state(false);
  let loading = $state(false);
  let error = $state('');
  let allowRegistration = $state(true);
  let usernameEl = $state<HTMLInputElement>();

  onMount(async () => {
    usernameEl?.focus();
    try {
      const config = await api.auth.config();
      allowRegistration = config.allowRegistration;
    } catch {
      // Fail open: the server still enforces the real rule
      allowRegistration = true;
    }
  });

  async function handleLogin(e: Event) {
    e.preventDefault();
    if (!username || !password) return;
    loading = true;
    error = '';
    try {
      const res = await api.auth.login(username, password);
      setAccessToken(res.accessToken);
      auth.setUser(res.user, res.accessToken);
      try {
        const s = await api.settings.get();
        settings.set(s);
      } catch {}
      toasts.success('Welcome back', res.user.displayName);
      goto('/dashboard');
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : 'Login failed';
    } finally {
      loading = false;
    }
  }
</script>

<div class="auth-page animate-fade-in">
  <div class="auth-shell-wrap animate-scale-in">
    <!-- Brand / value pane (hidden on small screens) -->
    <div class="auth-hero">
      <div class="auth-hero-brand">
        <div class="auth-brand-mark">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17l5-5 4 4 9-9" /><path d="M14 7h7v7" /></svg>
        </div>
        <span class="auth-brand-name">Finance Tracker</span>
      </div>

      <div class="auth-hero-headline">
        <h1>Personal finance,<br />intelligently tracked.</h1>
        <p>A private, self-hosted manager for your money — your data never leaves your server.</p>
        <div class="auth-hero-feats">
          <div class="auth-feat">
            <svg class="auth-feat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M9 21V9" /></svg>
            <div class="auth-feat-text">
              <strong>Every transaction, categorized</strong>
              Expenses, income, budgets and bills in one clean view.
            </div>
          </div>
          <div class="auth-feat">
            <svg class="auth-feat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20v-6" /><path d="M6 20V8" /><path d="M18 20V4" /></svg>
            <div class="auth-feat-text">
              <strong>Insights that make sense</strong>
              Monthly trends, cash flow and category breakdowns.
            </div>
          </div>
          <div class="auth-feat">
            <svg class="auth-feat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></svg>
            <div class="auth-feat-text">
              <strong>Never miss a bill</strong>
              Recurring bills logged automatically on their due dates.
            </div>
          </div>
        </div>
      </div>

      <div class="auth-hero-foot">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        Passwords protected with Argon2id
      </div>
    </div>

    <!-- Login form pane -->
    <div class="auth-pane">
      <div class="auth-pane-inner">
        <div class="auth-title">
          <h1>Welcome back</h1>
          <p>Sign in to continue to your account.</p>
        </div>

        {#if error}
          <div class="auth-error animate-fade-in">{error}</div>
        {/if}

        <form onsubmit={handleLogin} class="auth-form">
          <div>
            <label class="form-label" for="username">Username</label>
            <div class="auth-field">
              <svg class="auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
              <input
                id="username"
                type="text"
                class="form-input auth-input"
                placeholder="Enter your username"
                bind:value={username}
                autocomplete="username"
                bind:this={usernameEl}
                required
              />
            </div>
          </div>

          <div>
            <label class="form-label" for="password">Password</label>
            <div class="auth-field">
              <svg class="auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                class="form-input auth-input"
                placeholder="Enter your password"
                bind:value={password}
                autocomplete="current-password"
                required
              />
              <button
                type="button"
                class="password-toggle"
                onclick={() => (showPassword = !showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {#if showPassword}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24" /><line x1="1" y1="1" x2="23" y2="23" /></svg>
                {:else}
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
                {/if}
              </button>
            </div>
          </div>

          <button type="submit" class="btn btn-primary w-full btn-lg" disabled={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>

        {#if allowRegistration}
          <p class="auth-footer">
            Don&rsquo;t have an account? <a href="/register">Sign up</a>
          </p>
        {/if}

        <div class="auth-secure-note">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
          Encrypted at rest · Local-first by design
        </div>
      </div>
    </div>
  </div>
</div>