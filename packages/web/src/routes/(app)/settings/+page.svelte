<script lang="ts">
  import { onMount } from 'svelte';
  import { api } from '$lib/api/client';
  import type { Settings, ApiKey, Webhook, ApiKeyCreated } from '$lib/api/client';
  import { auth, toasts, settings as settingsStore, autoConvert, activeTargetCurrency, exchangeRates } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';

  let activeTab = $state<'profile' | 'security' | 'preferences' | 'ai' | 'apikeys' | 'webhooks'>('profile');
  let initialLoading = $state(false);

  // Profile form
  let profileDisplayName = $state($auth.user?.displayName ?? '');
  let profileEmail = $state($auth.user?.email ?? '');
  let savingProfile = $state(false);

  // Security form
  let currentPassword = $state('');
  let newPassword = $state('');
  let confirmPassword = $state('');
  let savingPassword = $state(false);

  // Preferences / Settings form
  let currentSettings = $state<Settings | null>($settingsStore);
  let prefCurrency = $state($settingsStore?.currency ?? 'USD');
  let prefLocale = $state($settingsStore?.locale ?? 'en-US');
  let prefTheme = $state<'dark' | 'light' | 'system'>($settingsStore?.theme ?? 'dark');
  let prefTimezone = $state($settingsStore?.timezone ?? 'UTC');
  let prefFirstDay = $state($settingsStore?.firstDayOfWeek ?? 1);
  let savingPreferences = $state(false);

  // AI Settings
  let aiProvider = $state($settingsStore?.aiProvider ?? 'openai');
  let aiEndpoint = $state($settingsStore?.aiEndpoint ?? 'https://api.openai.com/v1');
  let aiModel = $state($settingsStore?.aiModel ?? 'gpt-4o');
  let aiApiKey = $state($settingsStore?.aiApiKey ?? '');
  let savingAi = $state(false);

  // API Keys
  let apiKeys = $state<ApiKey[]>([]);
  let showApiKeyModal = $state(false);
  let newKeyName = $state('');
  let createdKey = $state<ApiKeyCreated | null>(null);
  let creatingKey = $state(false);

  // Webhooks
  let webhooksList = $state<Webhook[]>([]);
  let showWebhookModal = $state(false);
  let webhookName = $state('');
  let webhookUrl = $state('');
  let webhookEvents = $state<string[]>(['transaction.created']);
  let creatingWebhook = $state(false);
  let testingWebhookId = $state<string | null>(null);

  // Confirmation Modals State
  let apiKeyToDelete = $state<string | null>(null);
  let deletingApiKey = $state(false);

  let webhookToDelete = $state<string | null>(null);
  let deletingWebhook = $state(false);

  async function loadData() {
    if (!currentSettings) initialLoading = true;
    try {
      const [s, keys, hooks] = await Promise.all([
        api.settings.get(),
        api.apiKeys.list(),
        api.webhooks.list(),
      ]);
      currentSettings = s;
      settingsStore.set(s);

      prefCurrency = s.currency;
      prefLocale = s.locale;
      prefTheme = s.theme;
      prefTimezone = s.timezone;
      prefFirstDay = s.firstDayOfWeek;

      aiProvider = s.aiProvider ?? 'openai';
      aiEndpoint = s.aiEndpoint ?? 'https://api.openai.com/v1';
      aiModel = s.aiModel ?? 'gpt-4o';
      aiApiKey = s.aiApiKey ?? '';

      apiKeys = keys;
      webhooksList = hooks;
    } catch (err: unknown) {
      toasts.error('Failed to load settings', err instanceof Error ? err.message : '');
    } finally {
      initialLoading = false;
    }
  }

  onMount(loadData);

  async function saveProfile() {
    savingProfile = true;
    try {
      await api.auth.updateProfile({ displayName: profileDisplayName, email: profileEmail || null });
      if ($auth.user) {
        auth.setUser({ ...$auth.user, displayName: profileDisplayName, email: profileEmail }, $auth.token);
      }
      toasts.success('Profile updated');
    } catch (err: unknown) {
      toasts.error('Failed to update profile', err instanceof Error ? err.message : '');
    } finally {
      savingProfile = false;
    }
  }

  async function changePassword() {
    if (newPassword !== confirmPassword) {
      toasts.error('Passwords do not match');
      return;
    }
    if (newPassword.length < 8) {
      toasts.error('Password must be at least 8 characters');
      return;
    }
    savingPassword = true;
    try {
      await api.auth.changePassword(currentPassword, newPassword);
      toasts.success('Password updated');
      currentPassword = '';
      newPassword = '';
      confirmPassword = '';
    } catch (err: unknown) {
      toasts.error('Failed to change password', err instanceof Error ? err.message : '');
    } finally {
      savingPassword = false;
    }
  }

  async function savePreferences() {
    savingPreferences = true;
    try {
      const updated = await api.settings.update({
        currency: prefCurrency,
        locale: prefLocale,
        theme: prefTheme,
        timezone: prefTimezone,
        firstDayOfWeek: prefFirstDay,
      });
      settingsStore.set(updated);
      currentSettings = updated;
      activeTargetCurrency.set(prefCurrency);
      toasts.success('Preferences saved');
    } catch (err: unknown) {
      toasts.error('Failed to save preferences', err instanceof Error ? err.message : '');
    } finally {
      savingPreferences = false;
    }
  }

  async function saveAiSettings() {
    savingAi = true;
    try {
      const updated = await api.settings.update({
        aiProvider,
        aiEndpoint,
        aiModel,
        aiApiKey,
      });
      settingsStore.set(updated);
      currentSettings = updated;
      toasts.success('AI Settings saved');
    } catch (err: unknown) {
      toasts.error('Failed to save AI settings', err instanceof Error ? err.message : '');
    } finally {
      savingAi = false;
    }
  }

  async function createApiKey() {
    if (!newKeyName) return;
    creatingKey = true;
    try {
      const key = await api.apiKeys.create(newKeyName);
      createdKey = key;
      newKeyName = '';
      apiKeys = await api.apiKeys.list();
    } catch (err: unknown) {
      toasts.error('Failed to create API Key', err instanceof Error ? err.message : '');
    } finally {
      creatingKey = false;
    }
  }

  async function confirmDeleteApiKey() {
    if (!apiKeyToDelete) return;
    deletingApiKey = true;
    try {
      await api.apiKeys.delete(apiKeyToDelete);
      apiKeys = apiKeys.filter(k => k.id !== apiKeyToDelete);
      toasts.success('API Key revoked');
      apiKeyToDelete = null;
    } catch (err: unknown) {
      toasts.error('Failed to revoke key', err instanceof Error ? err.message : '');
    } finally {
      deletingApiKey = false;
    }
  }

  async function createWebhook() {
    if (!webhookName || !webhookUrl) return;
    creatingWebhook = true;
    try {
      await api.webhooks.create({
        name: webhookName,
        url: webhookUrl,
        events: webhookEvents,
      });
      toasts.success('Webhook created');
      showWebhookModal = false;
      webhookName = '';
      webhookUrl = '';
      webhooksList = await api.webhooks.list();
    } catch (err: unknown) {
      toasts.error('Failed to create webhook', err instanceof Error ? err.message : '');
    } finally {
      creatingWebhook = false;
    }
  }

  async function confirmDeleteWebhook() {
    if (!webhookToDelete) return;
    deletingWebhook = true;
    try {
      await api.webhooks.delete(webhookToDelete);
      webhooksList = webhooksList.filter(w => w.id !== webhookToDelete);
      toasts.success('Webhook deleted');
      webhookToDelete = null;
    } catch (err: unknown) {
      toasts.error('Failed to delete webhook', err instanceof Error ? err.message : '');
    } finally {
      deletingWebhook = false;
    }
  }

  async function testWebhook(id: string) {
    testingWebhookId = id;
    try {
      await api.webhooks.test(id);
      toasts.success('Test payload sent to webhook');
    } catch (err: unknown) {
      toasts.error('Webhook test failed', err instanceof Error ? err.message : '');
    } finally {
      testingWebhookId = null;
    }
  }

  function toggleEvent(evt: string) {
    if (webhookEvents.includes(evt)) {
      webhookEvents = webhookEvents.filter(e => e !== evt);
    } else {
      webhookEvents = [...webhookEvents, evt];
    }
  }
</script>

<svelte:head>
  <title>Settings — Finance Tracker</title>
</svelte:head>

<div class="page">
  <div class="page-header">
    <div>
      <h1 class="page-title">Settings</h1>
      <p class="text-muted text-sm">Manage your profile, security, preferences, AI config, API keys, and webhooks.</p>
    </div>
  </div>

  <div class="settings-layout">
    <!-- Sub-navigation -->
    <div class="settings-nav card">
      <button type="button" class="settings-nav-item" class:active={activeTab === 'profile'} onclick={() => activeTab = 'profile'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
        Profile
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'security'} onclick={() => activeTab = 'security'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
        Security
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'preferences'} onclick={() => activeTab = 'preferences'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" /></svg>
        Preferences
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'ai'} onclick={() => activeTab = 'ai'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10H12V2z" /><path d="M12 2a10 10 0 0 1 10 10h-10V2z" /></svg>
        AI Integration
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'apikeys'} onclick={() => activeTab = 'apikeys'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.778-7.778zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
        API Keys (IFTTT)
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'webhooks'} onclick={() => activeTab = 'webhooks'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
        Webhooks
      </button>
    </div>

    <!-- Main Content Panel (Instant CSS Display Toggle) -->
    <div class="settings-content card">
      {#if initialLoading}
        <div style="display:flex;align-items:center;justify-content:center;padding:48px;">
          <LoadingSpinner size={28} />
        </div>
      {:else}
        <!-- Panel 1: Profile -->
        <div style:display={activeTab === 'profile' ? 'block' : 'none'}>
          <h3>Profile Information</h3>
          <p class="text-sm text-muted" style="margin-bottom:20px;">Manage your account details and display preferences.</p>
          <div class="flex-col gap-4" style="max-width:480px;">
            <div class="form-group">
              <label class="form-label" for="profile-name">Display Name</label>
              <input id="profile-name" type="text" class="form-input" bind:value={profileDisplayName} />
            </div>
            <div class="form-group">
              <label class="form-label" for="profile-email">Email Address</label>
              <input id="profile-email" type="email" class="form-input" placeholder="user@example.com" bind:value={profileEmail} />
            </div>
            <button type="button" class="btn btn-primary" style="align-self:flex-start;" onclick={saveProfile} disabled={savingProfile}>
              {#if savingProfile}<LoadingSpinner size={14} color="#fff" />{/if}
              Save Profile
            </button>
          </div>
        </div>

        <!-- Panel 2: Security -->
        <div style:display={activeTab === 'security' ? 'block' : 'none'}>
          <h3>Security & Password</h3>
          <p class="text-sm text-muted" style="margin-bottom:20px;">Update your account password with Argon2id protection.</p>
          <div class="flex-col gap-4" style="max-width:480px;">
            <div class="form-group">
              <label class="form-label" for="curr-pass">Current Password</label>
              <input id="curr-pass" type="password" class="form-input" bind:value={currentPassword} />
            </div>
            <div class="form-group">
              <label class="form-label" for="new-pass">New Password (min 8 characters)</label>
              <input id="new-pass" type="password" class="form-input" bind:value={newPassword} />
            </div>
            <div class="form-group">
              <label class="form-label" for="confirm-pass">Confirm New Password</label>
              <input id="confirm-pass" type="password" class="form-input" bind:value={confirmPassword} />
            </div>
            <button type="button" class="btn btn-primary" style="align-self:flex-start;" onclick={changePassword} disabled={savingPassword}>
              {#if savingPassword}<LoadingSpinner size={14} color="#fff" />{/if}
              Update Password
            </button>
          </div>
        </div>

        <!-- Panel 3: Preferences -->
        <div style:display={activeTab === 'preferences' ? 'block' : 'none'}>
          <h3>Regional & Display Preferences</h3>
          <p class="text-sm text-muted" style="margin-bottom:20px;">Customize currency formatting and locale settings.</p>
          <div class="flex-col gap-4" style="max-width:480px;">
            <div class="grid-2 gap-4">
              <div class="form-group">
                <label class="form-label" for="pref-curr">Primary Currency Preset</label>
                <select id="pref-curr" class="form-input" bind:value={prefCurrency}>
                  <option value="USD">USD — US Dollar ($)</option>
                  <option value="EUR">EUR — Euro (€)</option>
                  <option value="GBP">GBP — British Pound (£)</option>
                  <option value="MYR">MYR — Malaysian Ringgit (RM)</option>
                  <option value="SGD">SGD — Singapore Dollar ($)</option>
                  <option value="CAD">CAD — Canadian Dollar ($)</option>
                  <option value="AUD">AUD — Australian Dollar ($)</option>
                  <option value="JPY">JPY — Japanese Yen (¥)</option>
                  <option value="CNY">CNY — Chinese Yuan (¥)</option>
                  <option value="INR">INR — Indian Rupee (₹)</option>
                  <option value="CHF">CHF — Swiss Franc (CHF)</option>
                  <option value="NZD">NZD — NZ Dollar ($)</option>
                  <option value="BRL">BRL — Brazilian Real (R$)</option>
                  <option value="ZAR">ZAR — S. African Rand (R)</option>
                  <option value="AED">AED — UAE Dirham (DH)</option>
                  <option value="HKD">HKD — HK Dollar ($)</option>
                  <option value="KRW">KRW — S. Korean Won (₩)</option>
                  <option value="THB">THB — Thai Baht (฿)</option>
                  <option value="IDR">IDR — Indonesian Rupiah (Rp)</option>
                  <option value="PHP">PHP — Philippine Peso (₱)</option>
                  <option value="VND">VND — Vietnamese Dong (₫)</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="custom-curr">Custom Symbol / Code</label>
                <input id="custom-curr" type="text" class="form-input font-mono" placeholder="e.g. MYR, RM, BTC, $" bind:value={prefCurrency} />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="pref-loc">Display Locale</label>
              <select id="pref-loc" class="form-input" bind:value={prefLocale}>
                <option value="en-US">en-US (United States)</option>
                <option value="en-GB">en-GB (United Kingdom)</option>
                <option value="ms-MY">ms-MY (Malaysia)</option>
                <option value="de-DE">de-DE (Germany)</option>
                <option value="fr-FR">fr-FR (France)</option>
                <option value="ja-JP">ja-JP (Japan)</option>
                <option value="zh-CN">zh-CN (China)</option>
              </select>
            </div>

            <!-- Auto-Convert Currency Toggle Card -->
            <div class="card p-4" style="background:var(--color-bg-elevated);border:1px solid var(--color-border);margin-top:4px;margin-bottom:8px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">
                <div>
                  <div class="font-semibold text-sm">Automatic Currency Conversion</div>
                  <div class="text-xs text-muted" style="margin-top:2px;">
                    Automatically convert foreign currency transactions and totals into your preferred currency ({prefCurrency}).
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={$autoConvert}
                  onchange={() => autoConvert.toggle()}
                  style="width:18px;height:18px;cursor:pointer;accent-color:var(--color-accent);"
                />
              </div>
              {#if $exchangeRates.lastUpdated}
                <div class="text-xs text-muted" style="font-size:0.72rem;margin-top:6px;display:flex;align-items:center;gap:6px;">
                  <span class="color-dot" style="background:var(--color-income);width:6px;height:6px;"></span>
                  Live Exchange Rates Active • Updated {$exchangeRates.lastUpdated}
                </div>
              {/if}
            </div>

            <button type="button" class="btn btn-primary" style="align-self:flex-start;" onclick={savePreferences} disabled={savingPreferences}>
              {#if savingPreferences}<LoadingSpinner size={14} color="#fff" />{/if}
              Save Preferences
            </button>
          </div>
        </div>

        <!-- Panel 4: AI Integration -->
        <div style:display={activeTab === 'ai' ? 'block' : 'none'}>
          <h3>AI Assistant Integration</h3>
          <p class="text-sm text-muted" style="margin-bottom:20px;">Configure your OpenAI, Anthropic, or custom LLM endpoint and API Key for natural language financial management.</p>
          <div class="flex-col gap-4" style="max-width:540px;">
            <div class="form-group">
              <label class="form-label" for="ai-prov">Provider</label>
              <select id="ai-prov" class="form-input" bind:value={aiProvider}>
                <option value="openai">OpenAI (Official)</option>
                <option value="custom">Custom / OpenAI Compatible (e.g. LocalAI, Ollama)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="ai-ep">Base Endpoint URL</label>
              <input id="ai-ep" type="url" class="form-input font-mono" placeholder="https://api.openai.com/v1" bind:value={aiEndpoint} />
            </div>
            <div class="form-group">
              <label class="form-label" for="ai-mod">Model Name</label>
              <input id="ai-mod" type="text" class="form-input font-mono" placeholder="gpt-4o" bind:value={aiModel} />
            </div>
            <div class="form-group">
              <label class="form-label" for="ai-key">API Key</label>
              <input id="ai-key" type="password" class="form-input font-mono" placeholder="sk-proj-..." bind:value={aiApiKey} />
            </div>
            <button type="button" class="btn btn-primary" style="align-self:flex-start;" onclick={saveAiSettings} disabled={savingAi}>
              {#if savingAi}<LoadingSpinner size={14} color="#fff" />{/if}
              Save AI Configuration
            </button>
          </div>
        </div>

        <!-- Panel 5: API Keys -->
        <div style:display={activeTab === 'apikeys' ? 'block' : 'none'}>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
            <div>
              <h3>API Keys (REST & IFTTT)</h3>
              <p class="text-sm text-muted">Generate secure API keys to integrate with external tools like IFTTT, iOS Shortcuts, or Home Assistant.</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick={() => showApiKeyModal = true}>
              Create Key
            </button>
          </div>

          {#if apiKeys.length === 0}
            <p class="text-sm text-muted">No API keys created yet.</p>
          {:else}
            <div class="flex-col gap-3">
              {#each apiKeys as key}
                <div class="webhook-card">
                  <div>
                    <div class="font-semibold text-sm">{key.name}</div>
                    <div class="text-xs text-muted">Created {new Date(key.createdAt).toLocaleDateString()}</div>
                  </div>
                  <button type="button" class="btn btn-ghost btn-icon-sm" onclick={() => apiKeyToDelete = key.id} title="Revoke Key">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                  </button>
                </div>
              {/each}
            </div>
          {/if}
        </div>

        <!-- Panel 6: Webhooks -->
        <div style:display={activeTab === 'webhooks' ? 'block' : 'none'}>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
            <div>
              <h3>Webhooks</h3>
              <p class="text-sm text-muted">Receive real-time HTTP POST notifications when transactions are logged or bills are paid.</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm" onclick={() => showWebhookModal = true}>
              Add Webhook
            </button>
          </div>

          {#if webhooksList.length === 0}
            <p class="text-sm text-muted">No webhooks configured yet.</p>
          {:else}
            <div class="flex-col gap-3">
              {#each webhooksList as hook}
                <div class="webhook-card">
                  <div>
                    <div class="font-semibold text-sm">{hook.name}</div>
                    <div class="text-xs font-mono text-muted">{hook.url}</div>
                  </div>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-secondary btn-sm" onclick={() => testWebhook(hook.id)} disabled={testingWebhookId === hook.id}>
                      {testingWebhookId === hook.id ? 'Testing...' : 'Test'}
                    </button>
                    <button type="button" class="btn btn-ghost btn-icon-sm" onclick={() => webhookToDelete = hook.id} title="Delete Webhook">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </div>
  </div>
</div>

<!-- Modal: Create API Key -->
<Modal open={showApiKeyModal} title="Create New API Key" onclose={() => { showApiKeyModal = false; createdKey = null; }}>
  {#if createdKey}
    <div class="flex-col gap-3">
      <p class="text-sm text-warning">Copy your new API Key now. You won't be able to see it again!</p>
      <div class="p-3 font-mono text-sm bg-elevated text-accent" style="word-break:break-all;border-radius:var(--radius);border:1px solid var(--color-border);">
        {createdKey.key}
      </div>
      <button type="button" class="btn btn-primary w-full" onclick={() => { showApiKeyModal = false; createdKey = null; }}>
        Done
      </button>
    </div>
  {:else}
    <div class="flex-col gap-4">
      <div class="form-group">
        <label class="form-label" for="key-name">Key Name</label>
        <input id="key-name" type="text" class="form-input" placeholder="e.g. Home Assistant Automation" bind:value={newKeyName} />
      </div>
      <button type="button" class="btn btn-primary" onclick={createApiKey} disabled={creatingKey || !newKeyName}>
        {#if creatingKey}<LoadingSpinner size={14} color="#fff" />{/if}
        Generate Key
      </button>
    </div>
  {/if}
</Modal>

<!-- Modal: Create Webhook -->
<Modal open={showWebhookModal} title="Add New Webhook" onclose={() => showWebhookModal = false}>
  <div class="flex-col gap-4">
    <div class="form-group">
      <label class="form-label" for="webhook-name">Webhook Name</label>
      <input id="webhook-name" type="text" class="form-input" placeholder="e.g. IFTTT Expense Event" bind:value={webhookName} />
    </div>
    <div class="form-group">
      <label class="form-label" for="webhook-url">Payload URL</label>
      <input id="webhook-url" type="url" class="form-input" placeholder="https://maker.ifttt.com/trigger/..." bind:value={webhookUrl} />
    </div>
    <div class="form-group">
      <label class="form-label">Subscribed Events</label>
      <div style="display:flex;flex-direction:column;gap:6px;">
        {#each ['transaction.created', 'transaction.updated', 'transaction.deleted', 'bill.created', 'bill.paid'] as evt}
          <label style="display:flex;align-items:center;gap:8px;font-size:0.886rem;cursor:pointer;">
            <input type="checkbox" checked={webhookEvents.includes(evt)} onchange={() => toggleEvent(evt)} />
            <code>{evt}</code>
          </label>
        {/each}
      </div>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
      <button type="button" class="btn btn-secondary" onclick={() => showWebhookModal = false}>Cancel</button>
      <button type="button" class="btn btn-primary" onclick={createWebhook} disabled={creatingWebhook || !webhookName || !webhookUrl}>
        {#if creatingWebhook}<LoadingSpinner size={14} color="#fff" />{/if}
        Save Webhook
      </button>
    </div>
  </div>
</Modal>

<!-- Modal: Revoke API Key -->
<ConfirmModal
  open={apiKeyToDelete !== null}
  title="Revoke API Key"
  message="Are you sure you want to revoke this API Key? Any external applications or services using it will immediately lose access."
  confirmText="Revoke Key"
  loading={deletingApiKey}
  oncancel={() => apiKeyToDelete = null}
  onconfirm={confirmDeleteApiKey}
/>

<!-- Modal: Delete Webhook -->
<ConfirmModal
  open={webhookToDelete !== null}
  title="Delete Webhook"
  message="Are you sure you want to delete this webhook endpoint?"
  confirmText="Delete Webhook"
  loading={deletingWebhook}
  oncancel={() => webhookToDelete = null}
  onconfirm={confirmDeleteWebhook}
/>

<style>
  .settings-layout {
    display: flex;
    gap: 24px;
    align-items: flex-start;
  }
  @media (max-width: 900px) {
    .settings-layout { flex-direction: column; }
    .settings-nav { width: 100% !important; }
  }

  .settings-nav {
    width: 240px;
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex-shrink: 0;
  }

  .settings-nav-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--radius);
    color: var(--color-text-secondary);
    font-size: 0.886rem;
    font-weight: 500;
    transition: background 100ms ease, color 100ms ease;
    width: 100%;
    text-align: left;
    cursor: pointer;
  }
  .settings-nav-item:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
  .settings-nav-item.active { background: var(--color-accent-subtle); color: var(--color-accent); }

  .settings-content {
    flex: 1;
    min-width: 0;
    padding: 28px;
  }

  .webhook-card {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 16px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-bg-elevated);
  }
</style>
