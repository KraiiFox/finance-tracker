<script lang="ts">
  import { goto } from '$app/navigation';
  import { auth, toasts, settings } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';

  let username = $state('');
  let password = $state('');
  let loading = $state(false);
  let error = $state('');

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

<svelte:head><title>Sign In — Finance Tracker</title></svelte:head>

<div class="login-card animate-scale-in">
  <div class="login-brand">
    <div class="brand-mark"></div>
    <span class="brand-name">Finance Tracker</span>
  </div>

  <div class="login-header">
    <h1>Sign in to your account</h1>
    <p>Personal finance, intelligently tracked.</p>
  </div>

  <form onsubmit={handleLogin} class="login-form">
    {#if error}
      <div class="error-banner animate-fade-in">{error}</div>
    {/if}

    <div class="form-group">
      <label class="form-label" for="username">Username</label>
      <input
        id="username"
        type="text"
        class="form-input"
        placeholder="Enter your username"
        bind:value={username}
        autocomplete="username"
        required
      />
    </div>

    <div class="form-group">
      <label class="form-label" for="password">Password</label>
      <input
        id="password"
        type="password"
        class="form-input"
        placeholder="Enter your password"
        bind:value={password}
        autocomplete="current-password"
        required
      />
    </div>

    <button type="submit" class="btn btn-primary w-full btn-lg" disabled={loading}>
      {loading ? 'Signing in...' : 'Sign in'}
    </button>
  </form>

  <p class="login-footer">
    Don't have an account? <a href="/register" style="color:var(--color-accent);font-weight:500;">Sign up</a>
  </p>
</div>

<style>
  .login-card {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    padding: 40px;
    width: 100%;
    max-width: 400px;
    box-shadow: var(--shadow-lg);
    display: flex;
    flex-direction: column;
    gap: 28px;
  }

  .login-brand {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .brand-mark {
    width: 32px;
    height: 32px;
    background: var(--color-accent);
    border-radius: 8px;
  }

  .brand-name {
    font-size: 1.071rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  .login-header {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .login-header h1 { font-size: 1.429rem; }
  .login-header p { color: var(--color-text-muted); font-size: 0.929rem; }

  .login-form { display: flex; flex-direction: column; gap: 16px; }

  .error-banner {
    background: var(--color-expense-subtle);
    border: 1px solid rgba(239, 68, 68, 0.2);
    color: var(--color-expense);
    padding: 10px 14px;
    border-radius: var(--radius);
    font-size: 0.886rem;
  }

  .login-footer {
    text-align: center;
    font-size: 0.786rem;
    color: var(--color-text-muted);
  }
</style>
