<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/stores';
  import { goto, invalidateAll } from '$app/navigation';
  import { api } from '$lib/api/client';
  import type { Settings, ApiKey, Webhook, ApiKeyCreated, User, PaymentMethod, ParseImportResponse } from '$lib/api/client';
  import { auth, toasts, settings as settingsStore, autoConvert, activeTargetCurrency, exchangeRates, formatCurrency } from '$lib/stores';
  import Modal from '$lib/components/ui/Modal.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';

  import PaymentMethodModal from '$lib/components/ui/PaymentMethodModal.svelte';

  let activeTab = $state<'profile' | 'security' | 'preferences' | 'payment-methods' | 'ai' | 'apikeys' | 'webhooks' | 'export' | 'import' | 'users'>('profile');
  $effect(() => {
    const tab = $page.url.searchParams.get('tab') as string | null;
    const valid = ['profile', 'security', 'preferences', 'payment-methods', 'ai', 'apikeys', 'webhooks', 'export', 'import', 'users'];
    if (tab && valid.includes(tab)) activeTab = tab as typeof activeTab;
  });
  let initialLoading = $state(false);

  // Payment Methods
  let paymentMethodsList = $state<PaymentMethod[]>([]);
  let showPmModal = $state(false);
  let pmToEdit = $state<PaymentMethod | null>(null);
  let pmToDelete = $state<PaymentMethod | null>(null);
  let deletingPm = $state(false);

  async function loadPaymentMethods() {
    try {
      paymentMethodsList = await api.paymentMethods.list();
    } catch {}
  }

  async function confirmDeletePm() {
    if (!pmToDelete) return;
    deletingPm = true;
    try {
      await api.paymentMethods.delete(pmToDelete.id);
      paymentMethodsList = paymentMethodsList.filter(p => p.id !== pmToDelete!.id);
      toasts.success('Payment method deleted');
      pmToDelete = null;
    } catch (err: unknown) {
      toasts.error('Failed to delete payment method', err instanceof Error ? err.message : '');
    } finally {
      deletingPm = false;
    }
  }

  // Export
  let exportFromDate = $state('');
  let exportToDate = $state('');
  let exportingCsv = $state(false);
  let exportingJson = $state(false);

  async function exportCsv() {
    exportingCsv = true;
    try {
      await api.export.csv({ from: exportFromDate || undefined, to: exportToDate || undefined });
      toasts.success('CSV export started');
    } catch (err: unknown) {
      toasts.error('Export failed', err instanceof Error ? err.message : '');
    } finally { exportingCsv = false; }
  }

  async function exportJson() {
    exportingJson = true;
    try {
      await api.export.json({ from: exportFromDate || undefined, to: exportToDate || undefined });
      toasts.success('JSON export started');
    } catch (err: unknown) {
      toasts.error('Export failed', err instanceof Error ? err.message : '');
    } finally { exportingJson = false; }
  }

  // Import
  interface CommitResult {
    imported: number;
    skipped: number;
    invalid: number;
    totals: { income: number; expense: number };
  }

  let importMode = $state<'file' | 'paste'>('file');
  let importFileName = $state('');
  let importContent = $state('');
  let importFormat = $state<'json' | 'csv'>('csv');
  let importingParsing = $state(false);
  let importParsed: ParseImportResponse | null = $state(null);
  let importParseError = $state('');
  let importDragOver = $state(false);
  let importPaymentMethodId = $state('');
  let importSkipDuplicates = $state(true);
  let importDefaultTag = $state('');
  let importCommitting = $state(false);
  let importCommitResult: CommitResult | null = $state(null);

  function detectImportFormat(name: string): 'json' | 'csv' {
    const lower = (name || '').toLowerCase();
    if (lower.endsWith('.json')) return 'json';
    if (lower.endsWith('.csv')) return 'csv';
    const t = importContent.trimStart();
    if (t.startsWith('{') || t.startsWith('[')) return 'json';
    return 'csv';
  }

  function setImportFile(file: File) {
    importFileName = file.name;
    return file.text().then((text) => {
      importContent = text;
      importFormat = detectImportFormat(file.name);
    });
  }

  function onImportDrop(e: DragEvent) {
    importDragOver = false;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      setImportFile(file)
        .then(runImportParse)
        .catch((err) => toasts.error('Could not read file', String(err)));
    }
  }

  async function handleImportFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    await setImportFile(file);
    await runImportParse();
  }

  async function runImportParse() {
    if (!importContent.trim()) {
      toasts.warning('No data to parse');
      return;
    }
    importingParsing = true;
    importParseError = '';
    importParsed = null;
    importCommitResult = null;
    try {
      importParsed = await api.imports.parse({ format: importFormat, content: importContent });
      if (importParsed && importParsed.total === 0 && importParsed.invalid === 0) {
        toasts.info('No transactions found in input');
      }
    } catch (e) {
      importParseError = e instanceof Error ? e.message : String(e);
    } finally {
      importingParsing = false;
    }
  }

  async function runImportCommit() {
    if (!importParsed || importParsed.transactions.length === 0) return;
    importCommitting = true;
    try {
      const transactions = importParsed.transactions.map(({ duplicate: _d, ...tx }) => tx);
      importCommitResult = await api.imports.commit({
        transactions,
        options: {
          skipDuplicates: importSkipDuplicates,
          paymentMethodId: importPaymentMethodId || null,
          defaultTag: importDefaultTag.trim() || undefined,
        },
      });
      toasts.success(`Imported ${importCommitResult.imported} transactions`);
    } catch (e) {
      toasts.error('Import failed', e instanceof Error ? e.message : String(e));
    } finally {
      importCommitting = false;
    }
  }

  function resetImport() {
    importParsed = null;
    importCommitResult = null;
    importParseError = '';
    importContent = '';
    importFileName = '';
  }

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

  // Users (admin only)
  let usersListState = $state<User[]>([]);
  let allowRegistration = $state(true);
  let showUserModal = $state(false);
  let newUsername = $state('');
  let newUserPassword = $state('');
  let newDisplayName = $state('');
  let newUserRole = $state<'admin' | 'user'>('user');
  let creatingUser = $state(false);
  let userToDelete = $state<User | null>(null);
  let deletingUser = $state(false);
  let userToResetPw = $state<User | null>(null);
  let resetPw = $state('');
  let resettingPw = $state(false);
  let updatingUserId = $state<string | null>(null);
  let savingRegistration = $state(false);

  async function createUser() {
    if (!newUsername || !newUserPassword) return;
    creatingUser = true;
    try {
      await api.users.create({
        username: newUsername,
        password: newUserPassword,
        displayName: newDisplayName || undefined,
        role: newUserRole,
      });
      toasts.success('User created', newUsername);
      showUserModal = false;
      newUsername = '';
      newUserPassword = '';
      newDisplayName = '';
      newUserRole = 'user';
      usersListState = await api.users.list();
    } catch (err: unknown) {
      toasts.error('Failed to create user', err instanceof Error ? err.message : '');
    } finally {
      creatingUser = false;
    }
  }

  async function toggleUserActive(u: User) {
    updatingUserId = u.id;
    try {
      await api.users.update(u.id, { isActive: !u.isActive });
      usersListState = await api.users.list();
      toasts.success(u.isActive ? 'User disabled' : 'User enabled', u.username);
    } catch (err: unknown) {
      toasts.error('Failed to update user', err instanceof Error ? err.message : '');
    } finally {
      updatingUserId = null;
    }
  }

  async function toggleUserRole(u: User) {
    updatingUserId = u.id;
    try {
      await api.users.update(u.id, { role: u.role === 'admin' ? 'user' : 'admin' });
      usersListState = await api.users.list();
      toasts.success(u.username, u.role === 'admin' ? 'Demoted to user' : 'Promoted to admin');
    } catch (err: unknown) {
      toasts.error('Failed to update user', err instanceof Error ? err.message : '');
    } finally {
      updatingUserId = null;
    }
  }

  async function confirmResetPassword() {
    if (!userToResetPw) return;
    if (resetPw.length < 8) {
      toasts.error('Password must be at least 8 characters');
      return;
    }
    resettingPw = true;
    try {
      await api.users.resetPassword(userToResetPw.id, resetPw);
      toasts.success('Password reset', userToResetPw.username);
      userToResetPw = null;
      resetPw = '';
    } catch (err: unknown) {
      toasts.error('Failed to reset password', err instanceof Error ? err.message : '');
    } finally {
      resettingPw = false;
    }
  }

  async function confirmDeleteUser() {
    if (!userToDelete) return;
    deletingUser = true;
    try {
      await api.users.delete(userToDelete.id);
      usersListState = usersListState.filter((u) => u.id !== userToDelete?.id);
      toasts.success('User deleted', userToDelete.username);
      userToDelete = null;
    } catch (err: unknown) {
      toasts.error('Failed to delete user', err instanceof Error ? err.message : '');
    } finally {
      deletingUser = false;
    }
  }

  async function toggleRegistration() {
    savingRegistration = true;
    try {
      const res = await api.users.setRegistration(!allowRegistration);
      allowRegistration = res.allowRegistration;
      toasts.success(allowRegistration ? 'Registration enabled' : 'Registration disabled');
    } catch (err: unknown) {
      toasts.error('Failed to update registration setting', err instanceof Error ? err.message : '');
    } finally {
      savingRegistration = false;
    }
  }

  // Self-service account actions (Danger Zone)
  let confirmResetAllData = $state(false);
  let resettingData = $state(false);
  let confirmDeleteOwnAccount = $state(false);
  let deletingOwnAccount = $state(false);

  async function resetAllData() {
    resettingData = true;
    try {
      await api.auth.resetData();
      toasts.success('All data cleared', 'Your account is now empty');
      confirmResetAllData = false;
      setTimeout(() => window.location.reload(), 700);
    } catch (err: unknown) {
      toasts.error('Failed to reset data', err instanceof Error ? err.message : '');
    } finally {
      resettingData = false;
    }
  }

  async function deleteOwnAccount() {
    deletingOwnAccount = true;
    try {
      await api.auth.deleteAccount();
      toasts.success('Account deleted', 'Sorry to see you go');
      auth.logout();
      setTimeout(() => (window.location.href = '/login'), 700);
    } catch (err: unknown) {
      toasts.error('Failed to delete account', err instanceof Error ? err.message : '');
    } finally {
      deletingOwnAccount = false;
    }
  }

  // Confirmation Modals State
  let apiKeyToDelete = $state<string | null>(null);
  let deletingApiKey = $state(false);

  let webhookToDelete = $state<string | null>(null);
  let deletingWebhook = $state(false);

  async function loadData() {
    if (!currentSettings) initialLoading = true;
    try {
      const isAdmin = $auth.user?.role === 'admin';
      const [s, keys, hooks, pms, usersList, regSetting] = await Promise.all([
        api.settings.get(),
        api.apiKeys.list(),
        api.webhooks.list(),
        api.paymentMethods.list(),
        isAdmin ? api.users.list() : Promise.resolve<User[]>([]),
        isAdmin ? api.users.getRegistration() : Promise.resolve({ allowRegistration: true }),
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
      paymentMethodsList = pms;
      usersListState = usersList;
      allowRegistration = regSetting.allowRegistration;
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



<div class="page">
  <div class="page-header">
    <div>
      <h1 class="page-title">Settings</h1>
      <p class="text-muted text-sm">Manage your profile, security, preferences, AI config, API keys, webhooks, and data export.</p>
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
      <button type="button" class="settings-nav-item" class:active={activeTab === 'payment-methods'} onclick={() => activeTab = 'payment-methods'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
        Payment Methods
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'ai'} onclick={() => activeTab = 'ai'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10H12V2z" /><path d="M12 2a10 10 0 0 1 10 10h-10V2z" /></svg>
        AI Integration
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'apikeys'} onclick={() => activeTab = 'apikeys'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.778-7.778zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
        API & Integrations
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'webhooks'} onclick={() => activeTab = 'webhooks'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></svg>
        Webhooks
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'export'} onclick={() => activeTab = 'export'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
        Export
      </button>
      <button type="button" class="settings-nav-item" class:active={activeTab === 'import'} onclick={() => activeTab = 'import'}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="17 8 12 3 7 8" /><line x1="12" y1="3" x2="12" y2="15" /></svg>
        Import
      </button>
      {#if $auth.user?.role === 'admin'}
        <button type="button" class="settings-nav-item" class:active={activeTab === 'users'} onclick={() => activeTab = 'users'}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" /></svg>
          Users
        </button>
      {/if}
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
          <p class="text-sm text-muted" style="margin-bottom:20px;">Change your account password.</p>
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

          <hr class="divider" style="margin:28px 0;" />

          <h3 class="danger-title">Danger Zone</h3>

          <div class="flex-col gap-3">
            <div class="danger-row">
              <div>
                <div class="font-semibold text-sm">Clear all data</div>
                <div class="text-xs text-muted">Deletes all transactions, categories, bills, budgets, automation rules, and AI conversations. This action cannot be undone.</div>
              </div>
              <button type="button" class="btn btn-secondary" onclick={() => confirmResetAllData = true}>Clear all data</button>
            </div>
            <div class="danger-row">
              <div>
                <div class="font-semibold text-sm">Delete account</div>
                <div class="text-xs text-muted">Permanently deletes this account and all of its data. This action cannot be undone.</div>
              </div>
              <button type="button" class="btn btn-danger" onclick={() => confirmDeleteOwnAccount = true}>Delete account</button>
            </div>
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

        <!-- Panel: Payment Methods -->
        <div style:display={activeTab === 'payment-methods' ? 'block' : 'none'}>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
            <div>
              <h3>Payment Methods</h3>
              <p class="text-sm text-muted">Manage your payment methods (e.g. Cash, Chase Visa, PayPal, Apple Pay).</p>
            </div>
            <button type="button" class="btn btn-primary" onclick={() => { pmToEdit = null; showPmModal = true; }}>
              + Add Payment Method
            </button>
          </div>

          {#if paymentMethodsList.length === 0}
            <div class="card p-6 text-center" style="margin-top:16px;background:var(--color-bg-elevated);border:1px solid var(--color-border);">
              <p class="text-muted text-sm">No custom payment methods defined yet.</p>
              <button type="button" class="btn btn-secondary text-sm" style="margin-top:12px;" onclick={() => { pmToEdit = null; showPmModal = true; }}>
                Create your first payment method
              </button>
            </div>
          {:else}
            <div style="display:grid;grid-template-columns:repeat(auto-fill, minmax(240px, 1fr));gap:12px;margin-top:16px;">
              {#each paymentMethodsList as pm}
                <div class="card p-4" style="display:flex;align-items:center;justify-content:space-between;background:var(--color-bg-elevated);border:1px solid var(--color-border);">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <div style="width:14px;height:14px;border-radius:50%;background:{pm.color};"></div>
                    <div>
                      <div style="font-weight:600;font-size:0.95rem;display:flex;align-items:center;gap:6px;">
                        {pm.name}
                        {#if pm.isDefault}
                          <span style="font-size:0.7rem;padding:2px 6px;background:var(--color-accent);color:#fff;border-radius:4px;">Default</span>
                        {/if}
                      </div>
                    </div>
                  </div>
                  <div style="display:flex;gap:4px;">
                    <button type="button" class="btn btn-ghost btn-icon-sm" title="Edit" aria-label="Edit" onclick={() => { pmToEdit = pm; showPmModal = true; }}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" /><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" /></svg>
                    </button>
                    <button type="button" class="btn btn-ghost btn-icon-sm text-expense" title="Delete" aria-label="Delete" onclick={() => pmToDelete = pm}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /></svg>
                    </button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </div>

        <!-- Panel: AI Integration -->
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

          <div style="max-width:640px;">
            <h4 style="margin:28px 0 12px;font-size:0.95rem;">REST API</h4>
            <p class="text-sm text-muted" style="margin-bottom:14px;">Use the API with IFTTT, iOS Shortcuts, or Home Assistant. Authenticate with an API key (<code class="font-mono" style="color:var(--color-text-secondary);">x-api-key</code> header).</p>
            <div class="export-endpoints">
              {#each [
                { method: 'GET', path: '/api/transactions', desc: 'List transactions' },
                { method: 'POST', path: '/api/transactions', desc: 'Create transaction' },
                { method: 'GET', path: '/api/analytics/summary', desc: 'Get financial summary' },
                { method: 'GET', path: '/api/export/json', desc: 'Export as JSON' },
                { method: 'GET', path: '/api/bills', desc: 'List recurring bills' },
              ] as ep}
                <div class="endpoint-row">
                  <span class="method-badge method-{ep.method.toLowerCase()}">{ep.method}</span>
                  <code class="font-mono text-sm" style="color:var(--color-text-secondary);">{ep.path}</code>
                  <span class="text-muted text-sm">{ep.desc}</span>
                </div>
              {/each}
            </div>
            <p class="text-xs text-muted" style="margin-top:12px;">Full API docs: <a href="/api/docs" target="_blank" style="color:var(--color-accent);">{$page.url.host}/api/docs</a></p>
          </div>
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

        <!-- Panel 7: Export -->
        <div style:display={activeTab === 'export' ? 'block' : 'none'}>
          <h3>Export Data</h3>
          <p class="text-sm text-muted" style="margin-bottom:20px;">Download your transactions in CSV or JSON.</p>

          <div class="grid-2" style="max-width:480px;margin-bottom:20px;">
            <div class="form-group">
              <label class="form-label" for="export-from">From Date (optional)</label>
              <input id="export-from" type="date" class="form-input" bind:value={exportFromDate} />
            </div>
            <div class="form-group">
              <label class="form-label" for="export-to">To Date (optional)</label>
              <input id="export-to" type="date" class="form-input" bind:value={exportToDate} />
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:12px;max-width:600px;">
            <div class="export-option">
              <div class="export-info">
                <div class="export-icon" style="background:var(--color-income-subtle);color:var(--color-income);">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" /><polyline points="10 9 9 9 8 9" /></svg>
                </div>
                <div>
                  <div class="font-semibold text-sm">CSV</div>
                  <div class="text-muted text-sm">Spreadsheet-compatible. Works with Excel, Google Sheets.</div>
                </div>
              </div>
              <button class="btn btn-secondary" onclick={exportCsv} disabled={exportingCsv}>
                {#if exportingCsv}<LoadingSpinner size={14} />{:else}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                {/if}
                Export
              </button>
            </div>

            <div class="export-option">
              <div class="export-info">
                <div class="export-icon" style="background:var(--color-info-subtle);color:var(--color-info);">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="16 18 22 12 16 6" /><polyline points="8 6 2 12 8 18" /></svg>
                </div>
                <div>
                  <div class="font-semibold text-sm">JSON</div>
                  <div class="text-muted text-sm">Machine-readable. Ideal for IFTTT and automations.</div>
                </div>
              </div>
              <button class="btn btn-secondary" onclick={exportJson} disabled={exportingJson}>
                {#if exportingJson}<LoadingSpinner size={14} />{:else}
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
                {/if}
                Export
              </button>
            </div>
          </div>
        </div>
      <!-- Panel: Import -->
        <div style:display={activeTab === 'import' ? 'block' : 'none'}>
          <h3>Import Transactions</h3>
          <p class="text-sm text-muted" style="margin-bottom:20px;">
            Upload a standardized JSON or CSV file (e.g. the TNG eWallet exporter output). Duplicates are detected automatically.
          </p>

          {#if !importParsed && !importCommitResult}
            <div class="import-card">
              <div class="mode-switch">
                <button class="btn {importMode === 'file' ? 'btn-primary' : 'btn-ghost'}" onclick={() => (importMode = 'file')}>
                  Upload file
                </button>
                <button class="btn {importMode === 'paste' ? 'btn-primary' : 'btn-ghost'}" onclick={() => (importMode = 'paste')}>
                  Paste JSON/CSV
                </button>
              </div>

              {#if importMode === 'file'}
                <label
                  class="dropzone"
                  class:dragover={importDragOver}
                  ondragover={(e) => {
                    e.preventDefault();
                    importDragOver = true;
                  }}
                  ondragleave={() => (importDragOver = false)}
                  ondrop={(e) => {
                    e.preventDefault();
                    onImportDrop(e);
                  }}
                >
                  <input
                    type="file"
                    accept=".json,.csv,application/json,text/csv,text/plain"
                    onchange={handleImportFile}
                    class="file-input"
                  />
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="opacity:0.7">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                    <polyline points="17 8 12 3 7 8" />
                    <line x1="12" y1="3" x2="12" y2="15" />
                  </svg>
                  <div class="dropzone-title">{importFileName || 'Choose a file or drag it here'}</div>
                  <div class="dropzone-hint">Supports .json and .csv in the standardized import format</div>
                </label>
              {:else}
                <textarea
                  class="form-input paste-area"
                  placeholder="Paste JSON (an array, or an object with a transactions array) or CSV with date,type,amount,currency,description headers"
                  bind:value={importContent}
                ></textarea>
                <button class="btn btn-primary" onclick={runImportParse} disabled={!importContent.trim() || importingParsing}>
                  {importingParsing ? 'Parsing...' : 'Parse'}
                </button>
              {/if}

              {#if importingParsing}
                <div class="parsing-state">
                  <LoadingSpinner />
                  <span>Parsing file...</span>
                </div>
              {/if}

              {#if importParseError}
                <div class="error-card">
                  <div class="form-label">Failed to parse</div>
                  <p class="text-expense">{importParseError}</p>
                </div>
              {/if}
            </div>
          {:else if importCommitResult}
            <div class="import-card">
              <h2>Import complete</h2>
              <div class="stat-grid">
                <div class="stat-card">
                  <div class="stat-label">Imported</div>
                  <div class="stat-value">{importCommitResult.imported}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Skipped (duplicates)</div>
                  <div class="stat-value">{importCommitResult.skipped}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Invalid</div>
                  <div class="stat-value">{importCommitResult.invalid}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Income</div>
                  <div class="stat-value text-income">{formatCurrency(importCommitResult.totals.income, importParsed?.currency)}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Expenses</div>
                  <div class="stat-value text-expense">{formatCurrency(importCommitResult.totals.expense, importParsed?.currency)}</div>
                </div>
              </div>
              <div class="page-actions">
                <button class="btn btn-secondary" onclick={resetImport}>Import another file</button>
                <button class="btn btn-primary" onclick={() => goto('/transactions')}>View transactions</button>
              </div>
            </div>
          {:else if importParsed}
            <div class="import-card">
              <div class="summary-row">
                <h2>Preview</h2>
                {#if importFileName}
                  <span class="badge badge-info font-mono">{importFileName}</span>
                {/if}
              </div>

              <div class="stat-grid">
                <div class="stat-card">
                  <div class="stat-label">Transactions</div>
                  <div class="stat-value">{importParsed.total}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Duplicates</div>
                  <div class="stat-value text-warning">{importParsed.duplicates}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Invalid rows</div>
                  <div class="stat-value text-expense">{importParsed.invalid}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Income</div>
                  <div class="stat-value text-income">{formatCurrency(importParsed.totals.income, importParsed.currency)}</div>
                </div>
                <div class="stat-card">
                  <div class="stat-label">Expenses</div>
                  <div class="stat-value text-expense">{formatCurrency(importParsed.totals.expense, importParsed.currency)}</div>
                </div>
              </div>

              <div class="options-row">
                <div class="form-group">
                  <label class="form-label" for="import-pm">Default payment method</label>
                  <select id="import-pm" class="form-input" bind:value={importPaymentMethodId}>
                    <option value="">None</option>
                    {#each paymentMethodsList as pm}
                      <option value={pm.id}>{pm.name}</option>
                    {/each}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="import-tag">Default tag</label>
                  <input id="import-tag" class="form-input" placeholder="e.g. tng-ewallet" bind:value={importDefaultTag} />
                </div>
                <div class="form-group toggle-group">
                  <label class="checkbox-label">
                    <input type="checkbox" bind:checked={importSkipDuplicates} />
                    Skip duplicates
                  </label>
                  <p class="text-xs text-muted">Re-run an import safely; existing transactions are matched by reference.</p>
                </div>
              </div>

              <div class="preview-scroll">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Type</th>
                      <th>Amount</th>
                      <th>Description</th>
                      <th>Reference</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each importParsed.transactions.slice(0, 25) as tx}
                      <tr>
                        <td class="font-mono text-xs">{tx.date}</td>
                        <td>
                          <span class="badge {tx.type === 'income' ? 'badge-income' : 'badge-expense'}">{tx.type}</span>
                        </td>
                        <td>{formatCurrency(tx.amount, tx.currency)}</td>
                        <td class="truncate-cell" title={tx.description}>{tx.description}</td>
                        <td class="font-mono text-xs">{tx.reference ?? '-'}</td>
                        <td>
                          {#if tx.duplicate}
                            <span class="badge badge-warning">dup</span>
                          {/if}
                        </td>
                      </tr>
                    {/each}
                  </tbody>
                </table>
                {#if importParsed.total > 25}
                  <p class="text-xs text-muted">Showing first 25 of {importParsed.total} transactions</p>
                {/if}
              </div>

              {#if importParsed.errors.length > 0}
                <div class="error-list">
                  <h4>Rows that could not be imported</h4>
                  <ul>
                    {#each importParsed.errors.slice(0, 20) as err}
                      <li class="text-xs">#{err.index + 1}: {err.message}</li>
                    {/each}
                  </ul>
                </div>
              {/if}

              <div class="page-actions">
                <button class="btn btn-secondary" onclick={resetImport}>Cancel</button>
                <button
                  class="btn btn-primary"
                  onclick={runImportCommit}
                  disabled={importCommitting || importParsed.transactions.length === 0}
                >
                  {importCommitting ? 'Importing...' : `Import ${importParsed.transactions.length} transaction${importParsed.transactions.length === 1 ? '' : 's'}`}
                </button>
              </div>
            </div>
          {/if}
        </div>

      <!-- Panel 8: Users (admin only) -->
        <div style:display={activeTab === 'users' ? 'block' : 'none'}>
          <div class="users-header-row">
            <div>
              <h3>Users & Access</h3>
              <p class="text-sm text-muted">Create accounts, assign roles, enable or disable sign-ups.</p>
            </div>
            <button type="button" class="btn btn-primary btn-sm add-user-btn" onclick={() => showUserModal = true}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
              Add User
            </button>
          </div>

          <div class="flex-col gap-3" style="margin-bottom:20px;">
            <div class="registration-row card-sm">
              <div style="flex:1;">
                <div class="font-semibold text-sm">Public registration</div>
                <div class="text-xs text-muted" style="margin-top:2px;">
                  {allowRegistration
                    ? 'Anyone can create an account from the sign-up page.'
                    : 'Sign-ups are closed — accounts are created by an administrator.'}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={allowRegistration}
                aria-label="Toggle public registration"
                class="switch"
                class:on={allowRegistration}
                onclick={toggleRegistration}
                disabled={savingRegistration}
              ></button>
            </div>
          </div>

          {#if usersListState.length === 0}
            <div class="text-sm text-muted p-4 text-center">No user accounts found.</div>
          {:else}
            <!-- Desktop Table View -->
            <div class="desktop-users-table table-wrapper">
              <table class="table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th style="text-align:right;">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {#each usersListState as u}
                    <tr>
                      <td>
                        <div class="font-semibold text-sm">{u.displayName}</div>
                        <div class="text-xs text-muted">@{u.username}</div>
                      </td>
                      <td><span class="badge" class:bad-admin={u.role === 'admin'}>{u.role === 'admin' ? 'Admin' : 'User'}</span></td>
                      <td><span class="text-sm" class:text-muted={!u.isActive}>{u.isActive ? 'Active' : 'Disabled'}</span></td>
                      <td class="text-sm text-muted">{u.createdAt ? new Date(u.createdAt).toLocaleDateString([]) : '—'}</td>
                      <td>
                        <div style="display:flex;gap:6px;justify-content:flex-end;">
                          <button type="button" class="btn btn-secondary btn-sm" title="Toggle admin role"
                            onclick={() => toggleUserRole(u)} disabled={updatingUserId === u.id || u.id === $auth.user?.id}>
                            {u.role === 'admin' ? 'Revoke admin' : 'Make admin'}
                          </button>
                          <button type="button" class="btn btn-secondary btn-sm" title="Enable or disable account"
                            onclick={() => toggleUserActive(u)} disabled={updatingUserId === u.id || u.id === $auth.user?.id}>
                            {u.isActive ? 'Disable' : 'Enable'}
                          </button>
                          <button type="button" class="btn btn-ghost btn-icon-sm" title="Reset password"
                            onclick={() => { userToResetPw = u; resetPw = ''; }}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.778-7.778zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
                          </button>
                          <button type="button" class="btn btn-ghost btn-icon-sm text-expense" title="Delete user"
                            onclick={() => userToDelete = u}>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                          </button>
                        </div>
                      </td>
                    </tr>
                  {/each}
                </tbody>
              </table>
            </div>

            <!-- Mobile Card View -->
            <div class="mobile-users-cards">
              {#each usersListState as u}
                <div class="mobile-user-card">
                  <div class="user-card-top">
                    <div class="user-avatar-badge" class:is-admin={u.role === 'admin'}>
                      {u.displayName ? u.displayName[0].toUpperCase() : 'U'}
                    </div>
                    <div class="user-card-info min-w-0">
                      <div class="user-card-name-row">
                        <span class="user-card-name truncate">{u.displayName}</span>
                        {#if u.id === $auth.user?.id}
                          <span class="badge-subtle">You</span>
                        {/if}
                      </div>
                      <div class="user-card-handle text-muted truncate">@{u.username}</div>
                    </div>
                    <div class="user-card-status">
                      <span class="badge" class:bad-admin={u.role === 'admin'}>
                        {u.role === 'admin' ? 'Admin' : 'User'}
                      </span>
                      <span class="status-indicator" class:active={u.isActive}>
                        <span class="status-dot"></span>
                        {u.isActive ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                  </div>

                  <div class="user-card-meta text-xs text-muted">
                    <span>Joined {u.createdAt ? new Date(u.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—'}</span>
                  </div>

                  <div class="user-card-actions">
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm user-act-btn"
                      onclick={() => toggleUserRole(u)}
                      disabled={updatingUserId === u.id || u.id === $auth.user?.id}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                      {u.role === 'admin' ? 'Revoke Admin' : 'Make Admin'}
                    </button>

                    <button
                      type="button"
                      class="btn btn-secondary btn-sm user-act-btn"
                      onclick={() => toggleUserActive(u)}
                      disabled={updatingUserId === u.id || u.id === $auth.user?.id}
                    >
                      {#if u.isActive}
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>
                        Disable
                      {:else}
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
                        Enable
                      {/if}
                    </button>

                    <button
                      type="button"
                      class="btn btn-ghost btn-icon-sm"
                      title="Reset password"
                      aria-label="Reset password"
                      onclick={() => { userToResetPw = u; resetPw = ''; }}
                    >
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.778-7.778zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" /></svg>
                    </button>

                    {#if u.id !== $auth.user?.id}
                      <button
                        type="button"
                        class="btn btn-ghost btn-icon-sm text-expense"
                        title="Delete user"
                        aria-label="Delete user"
                        onclick={() => userToDelete = u}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
                      </button>
                    {/if}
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

<!-- Modal: Payment Method -->
<PaymentMethodModal
  open={showPmModal}
  editingMethod={pmToEdit}
  onclose={() => { showPmModal = false; pmToEdit = null; }}
  onSuccess={() => loadPaymentMethods()}
/>

<ConfirmModal
  open={!!pmToDelete}
  title="Delete Payment Method"
  message={`Are you sure you want to delete payment method "${pmToDelete?.name}"?`}
  confirmText="Delete"
  confirmVariant="danger"
  loading={deletingPm}
  onclose={() => pmToDelete = null}
  onconfirm={confirmDeletePm}
/>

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
      <span class="form-label">Subscribed Events</span>
      <div style="display:flex;flex-direction:column;gap:6px;">
        {#each ['transaction.created', 'transaction.updated', 'transaction.deleted', 'bill.created', 'bill.paid', 'rule.matched'] as evt}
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

<!-- Modal: Add User -->
<Modal open={showUserModal} title="Add User" onclose={() => showUserModal = false}>
  <div class="flex-col gap-4">
    <div class="form-group">
      <label class="form-label" for="user-username">Username</label>
      <input id="user-username" type="text" class="form-input" placeholder="e.g. jessica" bind:value={newUsername} />
    </div>
    <div class="form-group">
      <label class="form-label" for="user-name">Display Name</label>
      <input id="user-name" type="text" class="form-input" placeholder="e.g. Jessica Lee" bind:value={newDisplayName} />
    </div>
    <div class="form-group">
      <label class="form-label" for="user-password">Password</label>
      <input id="user-password" type="password" class="form-input" placeholder="At least 8 characters" bind:value={newUserPassword} />
    </div>
    <div class="form-group">
      <label class="form-label" for="user-role">Role</label>
      <select id="user-role" class="form-input" bind:value={newUserRole}>
        <option value="user">User — standard access</option>
        <option value="admin">Admin — full access incl. user management</option>
      </select>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
      <button type="button" class="btn btn-secondary" onclick={() => showUserModal = false}>Cancel</button>
      <button type="button" class="btn btn-primary" onclick={createUser} disabled={creatingUser || !newUsername || !newUserPassword}>
        {#if creatingUser}<LoadingSpinner size={14} color="#fff" />{/if}
        Create User
      </button>
    </div>
  </div>
</Modal>

<!-- Modal: Reset Password -->
<Modal open={userToResetPw !== null} title="Reset Password" onclose={() => userToResetPw = null}>
  <div class="flex-col gap-4">
    <p class="text-sm text-muted">
      Set a new password for <strong style="color:var(--color-text-primary);">@{userToResetPw?.username}</strong>.
      They will be signed out on their next refresh.
    </p>
    <div class="form-group">
      <label class="form-label" for="reset-pw">New Password</label>
      <input id="reset-pw" type="password" class="form-input" placeholder="At least 8 characters" bind:value={resetPw} />
    </div>
    <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;">
      <button type="button" class="btn btn-secondary" onclick={() => userToResetPw = null}>Cancel</button>
      <button type="button" class="btn btn-primary" onclick={confirmResetPassword} disabled={resettingPw}>
        {#if resettingPw}<LoadingSpinner size={14} color="#fff" />{/if}
        Reset Password
      </button>
    </div>
  </div>
</Modal>

<!-- Modal: Delete User -->
<ConfirmModal
  open={userToDelete !== null}
  title="Delete User"
  message={`Delete @${userToDelete?.username}? This permanently removes their account, transactions, categories and settings.`}
  confirmText="Delete User"
  loading={deletingUser}
  oncancel={() => userToDelete = null}
  onconfirm={confirmDeleteUser}
/>

<!--- Modal: Confirm reset own data -->
<ConfirmModal
  open={confirmResetAllData}
  title="Clear all data"
  message="This will delete all transactions, categories, bills, budgets, automation rules, and AI conversations. This action cannot be undone."
  confirmText="Clear all data"
  loading={resettingData}
  oncancel={() => confirmResetAllData = false}
  onconfirm={resetAllData}
/>

<!-- Modal: Confirm delete own account -->
<ConfirmModal
  open={confirmDeleteOwnAccount}
  title="Delete account"
  message="This will permanently delete your account and all of its data. This action cannot be undone."
  confirmText="Delete account"
  loading={deletingOwnAccount}
  oncancel={() => confirmDeleteOwnAccount = false}
  onconfirm={deleteOwnAccount}
/>

<style>
  .import-card {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .import-card .mode-switch {
    display: flex;
    gap: 8px;
  }

  .import-card .file-input {
    position: absolute;
    inset: 0;
    opacity: 0;
    cursor: pointer;
  }

  .import-card .dropzone {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 40px 20px;
    border: 1.5px dashed var(--color-border-strong);
    border-radius: var(--radius-lg);
    color: var(--color-text-muted);
    cursor: pointer;
    transition: all var(--transition);
    text-align: center;
  }

  .import-card .dropzone:hover,
  .import-card .dropzone.dragover {
    border-color: var(--color-accent);
    background: var(--color-accent-subtle);
    color: var(--color-accent);
  }

  .import-card .dropzone-title {
    font-weight: 600;
    color: var(--color-text-secondary);
  }

  .import-card .dropzone-hint {
    font-size: 0.786rem;
  }

  .import-card .paste-area {
    min-height: 160px;
    font-family: var(--font-mono);
    font-size: 0.812rem;
    resize: vertical;
  }

  .import-card .parsing-state {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--color-text-muted);
    font-size: 0.886rem;
  }

  .import-card .error-card {
    border: 1px solid var(--color-expense);
    border-radius: var(--radius);
    padding: 12px 14px;
  }

  .import-card .summary-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .import-card .stat-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 10px;
  }

  .import-card .options-row {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    align-items: flex-end;
  }

  .import-card .options-row .form-group {
    min-width: 140px;
    flex: 1;
  }

  .import-card .toggle-group {
    flex: 1;
    padding-bottom: 2px;
  }

  .import-card .checkbox-label {
    display: flex;
    align-items: center;
    gap: 8px;
    font-weight: 500;
    cursor: pointer;
  }

  .import-card .preview-scroll {
    overflow-x: auto;
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
  }

  .import-card .data-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.812rem;
  }

  .import-card .data-table th {
    text-align: left;
    padding: 10px 12px;
    font-weight: 600;
    color: var(--color-text-muted);
    border-bottom: 1px solid var(--color-border);
    white-space: nowrap;
    background: var(--color-bg-elevated);
  }

  .import-card .data-table td {
    padding: 8px 12px;
    border-bottom: 1px solid var(--color-border);
    color: var(--color-text-secondary);
  }

  .import-card .data-table tr:last-child td {
    border-bottom: none;
  }

  .import-card .truncate-cell {
    max-width: 280px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .import-card .error-list {
    background: var(--color-expense-subtle);
    border: 1px solid var(--color-expense);
    border-radius: var(--radius);
    padding: 12px 14px;
    color: var(--color-expense);
  }

  .import-card .error-list ul {
    margin: 6px 0 0;
    padding-left: 18px;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .settings-layout {
    display: flex;
    gap: 24px;
    align-items: flex-start;
  }
  .users-header-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 20px;
    gap: 16px;
    flex-wrap: wrap;
  }

  .add-user-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  @media (max-width: 768px) {
    .settings-layout {
      flex-direction: column;
      gap: 14px;
    }

    .settings-nav {
      width: 100% !important;
      flex-direction: row !important;
      overflow-x: auto;
      scroll-snap-type: x mandatory;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      padding: 5px;
      gap: 4px;
      background: var(--color-bg-card);
      border: 0;
      border-radius: 999px;
      position: static;
    }
    .settings-nav::-webkit-scrollbar { display: none; }

    .settings-nav-item {
      white-space: nowrap;
      flex-shrink: 0;
      width: auto !important;
      padding: 8px 14px;
      font-size: 0.82rem;
      border-radius: 999px;
    }

    .settings-content {
      padding: 16px !important;
      border-radius: var(--radius-xl);
    }

    .users-header-row {
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
    }

    .add-user-btn {
      width: 100%;
      min-height: 44px;
      justify-content: center;
    }

    .desktop-users-table { display: none; }
    .mobile-users-cards {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
  }

  @media (min-width: 769px) {
    .desktop-users-table { display: block; }
    .mobile-users-cards { display: none; }
  }

  .settings-nav {
    width: 240px;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex-shrink: 0;
    align-self: flex-start;
    position: sticky;
    top: 16px;
  }

  .settings-nav-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 11px 14px;
    border-radius: 16px;
    color: var(--color-text-secondary);
    font-size: 0.929rem;
    font-weight: 700;
    transition: background-color 0.15s ease, color 0.15s ease, transform 0.15s var(--ease-spring);
    width: 100%;
    text-align: left;
    cursor: pointer;
  }
  .settings-nav-item:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
  .settings-nav-item:active { transform: scale(0.97); }
  .settings-nav-item.active { background: var(--color-primary); color: var(--color-on-primary); box-shadow: var(--shadow-sm); }

  .settings-content {
    flex: 1;
    min-width: 0;
    padding: 28px 32px;
    animation: fadeIn 0.3s var(--ease-out) both;
  }
  .settings-content :global(h3) { font-size: 1.286rem; font-weight: 800; letter-spacing: -0.025em; }

  /* Mobile User Card Styling */
  .mobile-user-card {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
  }

  .user-card-top {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .user-avatar-badge {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: var(--color-bg-active);
    color: var(--color-text-secondary);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-size: 0.92rem;
    flex-shrink: 0;
    border: 1px solid var(--color-border);
  }
  .user-avatar-badge.is-admin {
    background: var(--color-accent);
    color: #fff;
    border-color: var(--color-accent);
  }

  .user-card-info {
    flex: 1;
    min-width: 0;
  }

  .user-card-name-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .user-card-name {
    font-size: 0.95rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  .badge-subtle {
    font-size: 0.68rem;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--color-bg-hover);
    color: var(--color-text-muted);
  }

  .user-card-handle {
    font-size: 0.78rem;
  }

  .user-card-status {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 4px;
    flex-shrink: 0;
  }

  .status-indicator {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 0.75rem;
    color: var(--color-text-muted);
  }
  .status-indicator.active {
    color: var(--color-income);
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-text-muted);
  }
  .status-indicator.active .status-dot {
    background: var(--color-income);
  }

  .user-card-meta {
    padding-top: 8px;
    border-top: 1px solid var(--color-border);
  }

  .user-card-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .user-act-btn {
    flex: 1;
    min-height: 40px;
    justify-content: center;
    font-size: 0.8rem;
    display: inline-flex;
    align-items: center;
    gap: 5px;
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

  .registration-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-bg-elevated);
  }

  .danger-title {
    color: var(--color-expense);
  }

  .danger-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 14px 16px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-bg-elevated);
  }

  .export-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 16px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-bg-elevated);
  }
  .export-info { display: flex; align-items: center; gap: 14px; flex: 1; }
  .export-icon { width: 44px; height: 44px; border-radius: var(--radius); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .export-endpoints { display: flex; flex-direction: column; gap: 6px; }
  .endpoint-row { display: flex; align-items: center; gap: 12px; padding: 8px 10px; background: var(--color-bg-elevated); border-radius: var(--radius-sm); }
  .method-badge { padding: 2px 7px; border-radius: 4px; font-size: 0.714rem; font-weight: 600; font-family: monospace; }
  .method-get { background: var(--color-income-subtle); color: var(--color-income); }
  .method-post { background: var(--color-accent-subtle); color: var(--color-accent); }

  .badge.bad-admin { background: var(--color-accent-subtle); color: var(--color-accent); }
</style>
