<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { auth, toasts, settings } from '$lib/stores';
  import { api, setAccessToken } from '$lib/api/client';

  let username = $state('');
  let password = $state('');
  let displayName = $state('');
  let email = $state('');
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
      allowRegistration = true;
    }
  });

  async function handleRegister(e: Event) {
    e.preventDefault();
    if (!username || !password) return;
    if (username.length < 3) {
      error = 'Your username needs at least 3 characters.';
      return;
    }
    if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
      error = 'Usernames can only use letters, numbers, dashes and underscores.';
      return;
    }
    if (password.length < 8) {
      error = 'Your password needs at least 8 characters.';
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
      toasts.success('Account created', `Welcome, ${res.user.displayName}`);
      goto('/dashboard');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg || /^HTTP \d+/.test(msg) || /failed to fetch|networkerror/i.test(msg)) {
        error = "Can't reach the server right now. Please try again.";
      } else if (msg === 'Invalid input') {
        error = 'Please check your details and try again.';
      } else if (msg === 'Username is already taken') {
        error = 'That username is taken. Please choose another one.';
      } else {
        error = msg;
      }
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
        <h1>A clearer picture<br />of your money.</h1>
        <p>Track spending, plan budgets and stay ahead of your bills — all on your own server.</p>
        <div class="auth-hero-feats">
          <div class="auth-feat">
            <svg class="auth-feat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12" /><path d="M5 10l7 7 7-7" /><path d="M5 21h14" /></svg>
            <div class="auth-feat-text">
              <strong>Start in minutes</strong>
              Set up your categories and import past spending from a CSV or JSON file.
            </div>
          </div>
          <div class="auth-feat">
            <svg class="auth-feat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
            <div class="auth-feat-text">
              <strong>Built for one person or a family</strong>
              Everyone gets their own account and data, managed by an admin.
            </div>
          </div>
        </div>
      </div>

    </div>

    <!-- Registration pane -->
    <div class="auth-pane">
      <div class="auth-pane-inner">
        {#if allowRegistration}
          <div class="auth-title">
            <h1>Create an account</h1>
            <p>You can change your name and email later in Settings.</p>
          </div>

          {#if error}
            <div class="auth-error animate-fade-in">{error}</div>
          {/if}

          <form onsubmit={handleRegister} class="auth-form">
            <div>
              <label class="form-label" for="reg-username">Username</label>
              <div class="auth-field">
                <svg class="auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
                <input
                  id="reg-username"
                  type="text"
                  class="form-input auth-input"
                  bind:value={username}
                  autocomplete="username"
                  bind:this={usernameEl}
                  required
                />
              </div>
            </div>

            <div>
              <label class="form-label" for="reg-name">Name <span class="text-muted" style="font-weight:400;">(optional)</span></label>
              <div class="auth-field">
                <svg class="auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4" /><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" /></svg>
                <input
                  id="reg-name"
                  type="text"
                  class="form-input auth-input"
                  placeholder="e.g. Alex Morgan"
                  bind:value={displayName}
                />
              </div>
            </div>

            <div>
              <label class="form-label" for="reg-email">Email <span class="text-muted" style="font-weight:400;">(optional)</span></label>
              <div class="auth-field">
                <svg class="auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="M22 6l-10 7L2 6" /></svg>
                <input
                  id="reg-email"
                  type="email"
                  class="form-input auth-input"
                  placeholder="alex@example.com"
                  bind:value={email}
                />
              </div>
            </div>

            <div>
              <label class="form-label" for="reg-password">Password</label>
              <div class="auth-field">
                <svg class="auth-field-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
                <input
                  id="reg-password"
                  type="password"
                  class="form-input auth-input"
                  placeholder="At least 8 characters"
                  bind:value={password}
                  autocomplete="new-password"
                  required
                />
              </div>
            </div>

            <button type="submit" class="btn btn-primary w-full btn-lg" disabled={loading}>
              {loading ? 'Creating account…' : 'Create account'}
            </button>
          </form>

          <p class="auth-footer">
            Already have an account? <a href="/login">Sign in</a>
          </p>
        {:else}
          <div class="auth-closed animate-fade-in">
            <div class="auth-closed-icon">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
            </div>
            <h2>Sign-ups are turned off</h2>
            <p>Ask the person who runs this app to create an account for you.</p>
            <p style="margin-top:18px;"><a href="/login" style="color:var(--color-accent);font-weight:500;">← Back to sign in</a></p>
          </div>
        {/if}
      </div>
    </div>
  </div>
</div>