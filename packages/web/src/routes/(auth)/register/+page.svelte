<script lang="ts">
  import { goto } from '$app/navigation';
  import { auth, toasts, settings } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';

  let username = $state('');
  let password = $state('');
  let displayName = $state('');
  let email = $state('');
  let loading = $state(false);
  let error = $state('');

  async function handleRegister(e: Event) {
    e.preventDefault();
    if (!username || !password) return;
    if (password.length < 8) {
      error = 'Password must be at least 8 characters';
      return;
    }
    loading = true;
    error = '';
    try {
      const res = await api.auth.register({
        username,
        password,
        displayName: displayName || undefined,
        email: email || undefined,
      });
      setAccessToken(res.accessToken);
      auth.setUser(res.user, res.accessToken);
      try {
        const s = await api.settings.get();
        settings.set(s);
      } catch {}
      toasts.success('Account created!', `Welcome, ${res.user.displayName}`);
      goto('/dashboard');
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : 'Registration failed';
    } finally {
      loading = false;
    }
  }
</script>

<svelte:head><title>Create Account — Finance Tracker</title></svelte:head>

<div class="login-card animate-scale-in">
  <div class="login-brand">
    <div class="brand-mark"></div>
    <span class="brand-name">Finance Tracker</span>
  </div>

  <div class="login-header">
    <h1>Create your account</h1>
    <p>Start tracking your expenses and recurring bills.</p>
  </div>

  <form onsubmit={handleRegister} class="login-form">
    {#if error}
      <div class="error-banner animate-fade-in">{error}</div>
    {/if}

    <div class="form-group">
      <label class="form-label" for="reg-username">Username</label>
      <input
        id="reg-username"
        type="text"
        class="form-input"
        placeholder="Choose a username"
        bind:value={username}
        autocomplete="username"
        required
      />
    </div>

    <div class="form-group">
      <label class="form-label" for="reg-name">Display Name (Optional)</label>
      <input
        id="reg-name"
        type="text"
        class="form-input"
        placeholder="e.g. Alex Morgan"
        bind:value={displayName}
      />
    </div>

    <div class="form-group">
      <label class="form-label" for="reg-email">Email Address (Optional)</label>
      <input
        id="reg-email"
        type="email"
        class="form-input"
        placeholder="alex@example.com"
        bind:value={email}
      />
    </div>

    <div class="form-group">
      <label class="form-label" for="reg-password">Password</label>
      <input
        id="reg-password"
        type="password"
        class="form-input"
        placeholder="At least 8 characters"
        bind:value={password}
        autocomplete="new-password"
        required
      />
    </div>

    <button type="submit" class="btn btn-primary w-full btn-lg" disabled={loading}>
      {loading ? 'Creating account...' : 'Create Account'}
    </button>
  </form>

  <p class="login-footer">
    Already have an account? <a href="/login" style="color:var(--color-accent);font-weight:500;">Sign in</a>
  </p>
</div>

<style>
  .login-card {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-xl);
    padding: 40px;
    width: 100%;
    max-width: 420px;
    box-shadow: var(--shadow-lg);
    display: flex;
    flex-direction: column;
    gap: 24px;
  }

  .login-brand {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .brand-mark {
    width: 28px;
    height: 28px;
    background: var(--color-accent);
    border-radius: 8px;
  }
  .brand-name {
    font-weight: 700;
    font-size: 1.1rem;
    color: var(--color-text-primary);
  }

  .login-header h1 {
    font-size: 1.35rem;
    font-weight: 700;
    color: var(--color-text-primary);
    margin-bottom: 4px;
  }
  .login-header p {
    font-size: 0.886rem;
    color: var(--color-text-secondary);
  }

  .login-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .form-group {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .error-banner {
    padding: 10px 14px;
    background: var(--color-expense-subtle);
    border: 1px solid rgba(239, 68, 68, 0.3);
    color: var(--color-expense);
    border-radius: var(--radius);
    font-size: 0.886rem;
  }

  .login-footer {
    text-align: center;
    font-size: 0.836rem;
    color: var(--color-text-muted);
  }
</style>
