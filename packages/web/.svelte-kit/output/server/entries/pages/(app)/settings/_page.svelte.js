import { s as store_get, j as head, a as attr_class, h as attr_style, b as attr, e as escape_html, c as ensure_array_like, u as unsubscribe_stores } from "../../../../chunks/index.js";
import { a as api } from "../../../../chunks/client.js";
import { a as auth, d as settings, b as autoConvert, g as exchangeRates, t as toasts } from "../../../../chunks/index3.js";
import { M as Modal } from "../../../../chunks/Modal.js";
import { C as ConfirmModal } from "../../../../chunks/ConfirmModal.js";
/* empty css                                                              */
function _page($$renderer, $$props) {
  $$renderer.component(($$renderer2) => {
    var $$store_subs;
    let activeTab = "profile";
    let profileDisplayName = store_get($$store_subs ??= {}, "$auth", auth).user?.displayName ?? "";
    let profileEmail = store_get($$store_subs ??= {}, "$auth", auth).user?.email ?? "";
    let savingProfile = false;
    let currentPassword = "";
    let newPassword = "";
    let confirmPassword = "";
    let savingPassword = false;
    store_get($$store_subs ??= {}, "$settingsStore", settings);
    let prefCurrency = store_get($$store_subs ??= {}, "$settingsStore", settings)?.currency ?? "USD";
    let prefLocale = store_get($$store_subs ??= {}, "$settingsStore", settings)?.locale ?? "en-US";
    store_get($$store_subs ??= {}, "$settingsStore", settings)?.theme ?? "dark";
    store_get($$store_subs ??= {}, "$settingsStore", settings)?.timezone ?? "UTC";
    store_get($$store_subs ??= {}, "$settingsStore", settings)?.firstDayOfWeek ?? 1;
    let savingPreferences = false;
    let aiProvider = store_get($$store_subs ??= {}, "$settingsStore", settings)?.aiProvider ?? "openai";
    let aiEndpoint = store_get($$store_subs ??= {}, "$settingsStore", settings)?.aiEndpoint ?? "https://api.openai.com/v1";
    let aiModel = store_get($$store_subs ??= {}, "$settingsStore", settings)?.aiModel ?? "gpt-4o";
    let aiApiKey = store_get($$store_subs ??= {}, "$settingsStore", settings)?.aiApiKey ?? "";
    let savingAi = false;
    let apiKeys = [];
    let showApiKeyModal = false;
    let newKeyName = "";
    let createdKey = null;
    let webhooksList = [];
    let showWebhookModal = false;
    let webhookName = "";
    let webhookUrl = "";
    let webhookEvents = ["transaction.created"];
    let testingWebhookId = null;
    let apiKeyToDelete = null;
    let deletingApiKey = false;
    let webhookToDelete = null;
    let deletingWebhook = false;
    async function confirmDeleteApiKey() {
      if (!apiKeyToDelete) return;
      deletingApiKey = true;
      try {
        await api.apiKeys.delete(apiKeyToDelete);
        apiKeys = apiKeys.filter((k) => k.id !== apiKeyToDelete);
        toasts.success("API Key revoked");
        apiKeyToDelete = null;
      } catch (err) {
        toasts.error("Failed to revoke key", err instanceof Error ? err.message : "");
      } finally {
        deletingApiKey = false;
      }
    }
    async function confirmDeleteWebhook() {
      if (!webhookToDelete) return;
      deletingWebhook = true;
      try {
        await api.webhooks.delete(webhookToDelete);
        webhooksList = webhooksList.filter((w) => w.id !== webhookToDelete);
        toasts.success("Webhook deleted");
        webhookToDelete = null;
      } catch (err) {
        toasts.error("Failed to delete webhook", err instanceof Error ? err.message : "");
      } finally {
        deletingWebhook = false;
      }
    }
    head("15kgmsr", $$renderer2, ($$renderer3) => {
      $$renderer3.title(($$renderer4) => {
        $$renderer4.push(`<title>Settings — Finance Tracker</title>`);
      });
    });
    $$renderer2.push(`<div class="page"><div class="page-header"><div><h1 class="page-title">Settings</h1> <p class="text-muted text-sm">Manage your profile, security, preferences, AI config, API keys, and webhooks.</p></div></div> <div class="settings-layout svelte-15kgmsr"><div class="settings-nav card svelte-15kgmsr"><button type="button"${attr_class("settings-nav-item svelte-15kgmsr", void 0, { "active": activeTab === "profile" })}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg> Profile</button> <button type="button"${attr_class("settings-nav-item svelte-15kgmsr", void 0, { "active": activeTab === "security" })}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg> Security</button> <button type="button"${attr_class("settings-nav-item svelte-15kgmsr", void 0, { "active": activeTab === "preferences" })}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg> Preferences</button> <button type="button"${attr_class("settings-nav-item svelte-15kgmsr", void 0, { "active": activeTab === "ai" })}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a10 10 0 1 0 10 10H12V2z"></path><path d="M12 2a10 10 0 0 1 10 10h-10V2z"></path></svg> AI Integration</button> <button type="button"${attr_class("settings-nav-item svelte-15kgmsr", void 0, { "active": activeTab === "apikeys" })}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.778-7.778zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path></svg> API Keys (IFTTT)</button> <button type="button"${attr_class("settings-nav-item svelte-15kgmsr", void 0, { "active": activeTab === "webhooks" })}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg> Webhooks</button></div> <div class="settings-content card svelte-15kgmsr">`);
    {
      $$renderer2.push("<!--[-1-->");
      $$renderer2.push(`<div${attr_style("", { display: "block" })}><h3>Profile Information</h3> <p class="text-sm text-muted" style="margin-bottom:20px;">Manage your account details and display preferences.</p> <div class="flex-col gap-4" style="max-width:480px;"><div class="form-group"><label class="form-label" for="profile-name">Display Name</label> <input id="profile-name" type="text" class="form-input"${attr("value", profileDisplayName)}/></div> <div class="form-group"><label class="form-label" for="profile-email">Email Address</label> <input id="profile-email" type="email" class="form-input" placeholder="user@example.com"${attr("value", profileEmail)}/></div> <button type="button" class="btn btn-primary" style="align-self:flex-start;"${attr("disabled", savingProfile, true)}>`);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> Save Profile</button></div></div> <div${attr_style("", { display: "none" })}><h3>Security &amp; Password</h3> <p class="text-sm text-muted" style="margin-bottom:20px;">Update your account password with Argon2id protection.</p> <div class="flex-col gap-4" style="max-width:480px;"><div class="form-group"><label class="form-label" for="curr-pass">Current Password</label> <input id="curr-pass" type="password" class="form-input"${attr("value", currentPassword)}/></div> <div class="form-group"><label class="form-label" for="new-pass">New Password (min 8 characters)</label> <input id="new-pass" type="password" class="form-input"${attr("value", newPassword)}/></div> <div class="form-group"><label class="form-label" for="confirm-pass">Confirm New Password</label> <input id="confirm-pass" type="password" class="form-input"${attr("value", confirmPassword)}/></div> <button type="button" class="btn btn-primary" style="align-self:flex-start;"${attr("disabled", savingPassword, true)}>`);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> Update Password</button></div></div> <div${attr_style("", { display: "none" })}><h3>Regional &amp; Display Preferences</h3> <p class="text-sm text-muted" style="margin-bottom:20px;">Customize currency formatting and locale settings.</p> <div class="flex-col gap-4" style="max-width:480px;"><div class="grid-2 gap-4"><div class="form-group"><label class="form-label" for="pref-curr">Primary Currency Preset</label> `);
      $$renderer2.select({ id: "pref-curr", class: "form-input", value: prefCurrency }, ($$renderer3) => {
        $$renderer3.option({ value: "USD" }, ($$renderer4) => {
          $$renderer4.push(`USD — US Dollar ($)`);
        });
        $$renderer3.option({ value: "EUR" }, ($$renderer4) => {
          $$renderer4.push(`EUR — Euro (€)`);
        });
        $$renderer3.option({ value: "GBP" }, ($$renderer4) => {
          $$renderer4.push(`GBP — British Pound (£)`);
        });
        $$renderer3.option({ value: "MYR" }, ($$renderer4) => {
          $$renderer4.push(`MYR — Malaysian Ringgit (RM)`);
        });
        $$renderer3.option({ value: "SGD" }, ($$renderer4) => {
          $$renderer4.push(`SGD — Singapore Dollar ($)`);
        });
        $$renderer3.option({ value: "CAD" }, ($$renderer4) => {
          $$renderer4.push(`CAD — Canadian Dollar ($)`);
        });
        $$renderer3.option({ value: "AUD" }, ($$renderer4) => {
          $$renderer4.push(`AUD — Australian Dollar ($)`);
        });
        $$renderer3.option({ value: "JPY" }, ($$renderer4) => {
          $$renderer4.push(`JPY — Japanese Yen (¥)`);
        });
        $$renderer3.option({ value: "CNY" }, ($$renderer4) => {
          $$renderer4.push(`CNY — Chinese Yuan (¥)`);
        });
        $$renderer3.option({ value: "INR" }, ($$renderer4) => {
          $$renderer4.push(`INR — Indian Rupee (₹)`);
        });
        $$renderer3.option({ value: "CHF" }, ($$renderer4) => {
          $$renderer4.push(`CHF — Swiss Franc (CHF)`);
        });
        $$renderer3.option({ value: "NZD" }, ($$renderer4) => {
          $$renderer4.push(`NZD — NZ Dollar ($)`);
        });
        $$renderer3.option({ value: "BRL" }, ($$renderer4) => {
          $$renderer4.push(`BRL — Brazilian Real (R$)`);
        });
        $$renderer3.option({ value: "ZAR" }, ($$renderer4) => {
          $$renderer4.push(`ZAR — S. African Rand (R)`);
        });
        $$renderer3.option({ value: "AED" }, ($$renderer4) => {
          $$renderer4.push(`AED — UAE Dirham (DH)`);
        });
        $$renderer3.option({ value: "HKD" }, ($$renderer4) => {
          $$renderer4.push(`HKD — HK Dollar ($)`);
        });
        $$renderer3.option({ value: "KRW" }, ($$renderer4) => {
          $$renderer4.push(`KRW — S. Korean Won (₩)`);
        });
        $$renderer3.option({ value: "THB" }, ($$renderer4) => {
          $$renderer4.push(`THB — Thai Baht (฿)`);
        });
        $$renderer3.option({ value: "IDR" }, ($$renderer4) => {
          $$renderer4.push(`IDR — Indonesian Rupiah (Rp)`);
        });
        $$renderer3.option({ value: "PHP" }, ($$renderer4) => {
          $$renderer4.push(`PHP — Philippine Peso (₱)`);
        });
        $$renderer3.option({ value: "VND" }, ($$renderer4) => {
          $$renderer4.push(`VND — Vietnamese Dong (₫)`);
        });
      });
      $$renderer2.push(`</div> <div class="form-group"><label class="form-label" for="custom-curr">Custom Symbol / Code</label> <input id="custom-curr" type="text" class="form-input font-mono" placeholder="e.g. MYR, RM, BTC, $"${attr("value", prefCurrency)}/></div></div> <div class="form-group"><label class="form-label" for="pref-loc">Display Locale</label> `);
      $$renderer2.select({ id: "pref-loc", class: "form-input", value: prefLocale }, ($$renderer3) => {
        $$renderer3.option({ value: "en-US" }, ($$renderer4) => {
          $$renderer4.push(`en-US (United States)`);
        });
        $$renderer3.option({ value: "en-GB" }, ($$renderer4) => {
          $$renderer4.push(`en-GB (United Kingdom)`);
        });
        $$renderer3.option({ value: "ms-MY" }, ($$renderer4) => {
          $$renderer4.push(`ms-MY (Malaysia)`);
        });
        $$renderer3.option({ value: "de-DE" }, ($$renderer4) => {
          $$renderer4.push(`de-DE (Germany)`);
        });
        $$renderer3.option({ value: "fr-FR" }, ($$renderer4) => {
          $$renderer4.push(`fr-FR (France)`);
        });
        $$renderer3.option({ value: "ja-JP" }, ($$renderer4) => {
          $$renderer4.push(`ja-JP (Japan)`);
        });
        $$renderer3.option({ value: "zh-CN" }, ($$renderer4) => {
          $$renderer4.push(`zh-CN (China)`);
        });
      });
      $$renderer2.push(`</div> <div class="card p-4" style="background:var(--color-bg-elevated);border:1px solid var(--color-border);margin-top:4px;margin-bottom:8px;"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;"><div><div class="font-semibold text-sm">Automatic Currency Conversion</div> <div class="text-xs text-muted" style="margin-top:2px;">Automatically convert foreign currency transactions and totals into your preferred currency (${escape_html(prefCurrency)}).</div></div> <input type="checkbox"${attr("checked", store_get($$store_subs ??= {}, "$autoConvert", autoConvert), true)} style="width:18px;height:18px;cursor:pointer;accent-color:var(--color-accent);"/></div> `);
      if (store_get($$store_subs ??= {}, "$exchangeRates", exchangeRates).lastUpdated) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<div class="text-xs text-muted" style="font-size:0.72rem;margin-top:6px;display:flex;align-items:center;gap:6px;"><span class="color-dot" style="background:var(--color-income);width:6px;height:6px;"></span> Live Exchange Rates Active • Updated ${escape_html(store_get($$store_subs ??= {}, "$exchangeRates", exchangeRates).lastUpdated)}</div>`);
      } else {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--></div> <button type="button" class="btn btn-primary" style="align-self:flex-start;"${attr("disabled", savingPreferences, true)}>`);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> Save Preferences</button></div></div> <div${attr_style("", { display: "none" })}><h3>AI Assistant Integration</h3> <p class="text-sm text-muted" style="margin-bottom:20px;">Configure your OpenAI, Anthropic, or custom LLM endpoint and API Key for natural language financial management.</p> <div class="flex-col gap-4" style="max-width:540px;"><div class="form-group"><label class="form-label" for="ai-prov">Provider</label> `);
      $$renderer2.select({ id: "ai-prov", class: "form-input", value: aiProvider }, ($$renderer3) => {
        $$renderer3.option({ value: "openai" }, ($$renderer4) => {
          $$renderer4.push(`OpenAI (Official)`);
        });
        $$renderer3.option({ value: "custom" }, ($$renderer4) => {
          $$renderer4.push(`Custom / OpenAI Compatible (e.g. LocalAI, Ollama)`);
        });
      });
      $$renderer2.push(`</div> <div class="form-group"><label class="form-label" for="ai-ep">Base Endpoint URL</label> <input id="ai-ep" type="url" class="form-input font-mono" placeholder="https://api.openai.com/v1"${attr("value", aiEndpoint)}/></div> <div class="form-group"><label class="form-label" for="ai-mod">Model Name</label> <input id="ai-mod" type="text" class="form-input font-mono" placeholder="gpt-4o"${attr("value", aiModel)}/></div> <div class="form-group"><label class="form-label" for="ai-key">API Key</label> <input id="ai-key" type="password" class="form-input font-mono" placeholder="sk-proj-..."${attr("value", aiApiKey)}/></div> <button type="button" class="btn btn-primary" style="align-self:flex-start;"${attr("disabled", savingAi, true)}>`);
      {
        $$renderer2.push("<!--[-1-->");
      }
      $$renderer2.push(`<!--]--> Save AI Configuration</button></div></div> <div${attr_style("", { display: "none" })}><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;"><div><h3>API Keys (REST &amp; IFTTT)</h3> <p class="text-sm text-muted">Generate secure API keys to integrate with external tools like IFTTT, iOS Shortcuts, or Home Assistant.</p></div> <button type="button" class="btn btn-primary btn-sm">Create Key</button></div> `);
      if (apiKeys.length === 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<p class="text-sm text-muted">No API keys created yet.</p>`);
      } else {
        $$renderer2.push("<!--[-1-->");
        $$renderer2.push(`<div class="flex-col gap-3"><!--[-->`);
        const each_array = ensure_array_like(apiKeys);
        for (let $$index = 0, $$length = each_array.length; $$index < $$length; $$index++) {
          let key = each_array[$$index];
          $$renderer2.push(`<div class="webhook-card svelte-15kgmsr"><div><div class="font-semibold text-sm">${escape_html(key.name)}</div> <div class="text-xs text-muted">Created ${escape_html(new Date(key.createdAt).toLocaleDateString())}</div></div> <button type="button" class="btn btn-ghost btn-icon-sm" title="Revoke Key"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></div>`);
        }
        $$renderer2.push(`<!--]--></div>`);
      }
      $$renderer2.push(`<!--]--></div> <div${attr_style("", { display: "none" })}><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;"><div><h3>Webhooks</h3> <p class="text-sm text-muted">Receive real-time HTTP POST notifications when transactions are logged or bills are paid.</p></div> <button type="button" class="btn btn-primary btn-sm">Add Webhook</button></div> `);
      if (webhooksList.length === 0) {
        $$renderer2.push("<!--[0-->");
        $$renderer2.push(`<p class="text-sm text-muted">No webhooks configured yet.</p>`);
      } else {
        $$renderer2.push("<!--[-1-->");
        $$renderer2.push(`<div class="flex-col gap-3"><!--[-->`);
        const each_array_1 = ensure_array_like(webhooksList);
        for (let $$index_1 = 0, $$length = each_array_1.length; $$index_1 < $$length; $$index_1++) {
          let hook = each_array_1[$$index_1];
          $$renderer2.push(`<div class="webhook-card svelte-15kgmsr"><div><div class="font-semibold text-sm">${escape_html(hook.name)}</div> <div class="text-xs font-mono text-muted">${escape_html(hook.url)}</div></div> <div style="display:flex;gap:6px;"><button type="button" class="btn btn-secondary btn-sm"${attr("disabled", testingWebhookId === hook.id, true)}>${escape_html(testingWebhookId === hook.id ? "Testing..." : "Test")}</button> <button type="button" class="btn btn-ghost btn-icon-sm" title="Delete Webhook"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></button></div></div>`);
        }
        $$renderer2.push(`<!--]--></div>`);
      }
      $$renderer2.push(`<!--]--></div>`);
    }
    $$renderer2.push(`<!--]--></div></div></div> `);
    Modal($$renderer2, {
      open: showApiKeyModal,
      title: "Create New API Key",
      onclose: () => {
        showApiKeyModal = false;
        createdKey = null;
      },
      children: ($$renderer3) => {
        if (createdKey) {
          $$renderer3.push("<!--[0-->");
          $$renderer3.push(`<div class="flex-col gap-3"><p class="text-sm text-warning">Copy your new API Key now. You won't be able to see it again!</p> <div class="p-3 font-mono text-sm bg-elevated text-accent" style="word-break:break-all;border-radius:var(--radius);border:1px solid var(--color-border);">${escape_html(createdKey.key)}</div> <button type="button" class="btn btn-primary w-full">Done</button></div>`);
        } else {
          $$renderer3.push("<!--[-1-->");
          $$renderer3.push(`<div class="flex-col gap-4"><div class="form-group"><label class="form-label" for="key-name">Key Name</label> <input id="key-name" type="text" class="form-input" placeholder="e.g. Home Assistant Automation"${attr("value", newKeyName)}/></div> <button type="button" class="btn btn-primary"${attr("disabled", !newKeyName, true)}>`);
          {
            $$renderer3.push("<!--[-1-->");
          }
          $$renderer3.push(`<!--]--> Generate Key</button></div>`);
        }
        $$renderer3.push(`<!--]-->`);
      }
    });
    $$renderer2.push(`<!----> `);
    Modal($$renderer2, {
      open: showWebhookModal,
      title: "Add New Webhook",
      onclose: () => showWebhookModal = false,
      children: ($$renderer3) => {
        $$renderer3.push(`<div class="flex-col gap-4"><div class="form-group"><label class="form-label" for="webhook-name">Webhook Name</label> <input id="webhook-name" type="text" class="form-input" placeholder="e.g. IFTTT Expense Event"${attr("value", webhookName)}/></div> <div class="form-group"><label class="form-label" for="webhook-url">Payload URL</label> <input id="webhook-url" type="url" class="form-input" placeholder="https://maker.ifttt.com/trigger/..."${attr("value", webhookUrl)}/></div> <div class="form-group"><label class="form-label">Subscribed Events</label> <div style="display:flex;flex-direction:column;gap:6px;"><!--[-->`);
        const each_array_2 = ensure_array_like([
          "transaction.created",
          "transaction.updated",
          "transaction.deleted",
          "bill.created",
          "bill.paid"
        ]);
        for (let $$index_2 = 0, $$length = each_array_2.length; $$index_2 < $$length; $$index_2++) {
          let evt = each_array_2[$$index_2];
          $$renderer3.push(`<label style="display:flex;align-items:center;gap:8px;font-size:0.886rem;cursor:pointer;"><input type="checkbox"${attr("checked", webhookEvents.includes(evt), true)}/> <code>${escape_html(evt)}</code></label>`);
        }
        $$renderer3.push(`<!--]--></div></div> <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:12px;"><button type="button" class="btn btn-secondary">Cancel</button> <button type="button" class="btn btn-primary"${attr("disabled", !webhookName, true)}>`);
        {
          $$renderer3.push("<!--[-1-->");
        }
        $$renderer3.push(`<!--]--> Save Webhook</button></div></div>`);
      }
    });
    $$renderer2.push(`<!----> `);
    ConfirmModal($$renderer2, {
      open: apiKeyToDelete !== null,
      title: "Revoke API Key",
      message: "Are you sure you want to revoke this API Key? Any external applications or services using it will immediately lose access.",
      confirmText: "Revoke Key",
      loading: deletingApiKey,
      oncancel: () => apiKeyToDelete = null,
      onconfirm: confirmDeleteApiKey
    });
    $$renderer2.push(`<!----> `);
    ConfirmModal($$renderer2, {
      open: webhookToDelete !== null,
      title: "Delete Webhook",
      message: "Are you sure you want to delete this webhook endpoint?",
      confirmText: "Delete Webhook",
      loading: deletingWebhook,
      oncancel: () => webhookToDelete = null,
      onconfirm: confirmDeleteWebhook
    });
    $$renderer2.push(`<!---->`);
    if ($$store_subs) unsubscribe_stores($$store_subs);
  });
}
export {
  _page as default
};
