<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { api } from '$lib/api/client';
  import type { AiConversation, AiConversationDetail } from '$lib/api/client';
  import { toasts } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import InlineMessageRenderer from '$lib/components/ui/InlineMessageRenderer.svelte';

  let conversations = $state<AiConversation[]>([]);
  let activeConversation = $state<AiConversationDetail | null>(null);
  let activeConvId = $state<string | null>(null);
  let messages = $state<Array<{ role: 'user' | 'assistant'; content: string; toolCalls?: any[] }>>([]);
  let inputMessage = $state('');
  let sending = $state(false);
  let streamError = $state('');
  let streamErrorHit = $state(false);
  let loadingConversations = $state(true);
  let notConfigured = $state(false);
  let showMobileHistory = $state(false);

  let messagesEl: HTMLDivElement;

  async function loadConversations() {
    try {
      conversations = await api.ai.conversations();
    } catch {
      loadingConversations = false;
    } finally {
      loadingConversations = false;
    }
  }

  async function loadConversation(id: string) {
    try {
      const conv = await api.ai.getConversation(id);
      activeConvId = id;
      messages = conv.messages;
      await scrollToBottom();
    } catch (err: unknown) {
      toasts.error('Failed to load conversation');
    }
  }

  async function scrollToBottom() {
    await tick();
    if (messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function newConversation() {
    activeConvId = null;
    messages = [];
    inputMessage = '';
    notConfigured = false;
  }

  async function sendMessage() {
    const msg = inputMessage.trim();
    if (!msg || sending) return;

    inputMessage = '';
    streamError = '';
    streamErrorHit = false;
    messages = [
      ...messages,
      { role: 'user', content: msg },
      { role: 'assistant', content: '', toolCalls: [] as any[] }
    ];
    const assistantIdx = messages.length - 1;
    await scrollToBottom();
    sending = true;
    notConfigured = false;

    try {
      await api.ai.chatStream(msg, activeConvId ?? undefined, async (evt) => {
        if (evt.type === 'tool_done') {
          const currentTools = (messages[assistantIdx] as any).toolCalls ?? [];
          (messages[assistantIdx] as any).toolCalls = [...currentTools, evt.data];
          await scrollToBottom();
        } else if (evt.type === 'token') {
          messages[assistantIdx].content += evt.data.delta;
          await scrollToBottom();
        } else if (evt.type === 'error') {
          streamError = evt.data?.message ?? 'Stream failed';
          streamErrorHit = true;
        } else if (evt.type === 'done') {
          if (!activeConvId) {
            activeConvId = evt.data.conversationId;
            await loadConversations();
          }
          if (evt.data.message && !messages[assistantIdx].content) {
            messages[assistantIdx].content = evt.data.message;
          }
          await scrollToBottom();
        }
      });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to send';
      if (errMsg.includes('not configured')) {
        notConfigured = true;
        messages = messages.slice(0, -2);
        inputMessage = msg;
      } else {
        toasts.error('AI Error', errMsg);
        messages = messages.slice(0, -2);
      }
    } finally {
      if (streamErrorHit) {
        if (messages[assistantIdx]?.content) {
          messages[assistantIdx].content += `\n\n⚠ ${streamError}`;
        } else {
          messages[assistantIdx].content = `⚠ ${streamError}`;
        }
        toasts.error('AI Error', streamError);
        await scrollToBottom();
      }
      sending = false;
    }
  }

  async function deleteConversation(id: string, e: Event) {
    e.stopPropagation();
    try {
      await api.ai.deleteConversation(id);
      if (activeConvId === id) newConversation();
      conversations = conversations.filter(c => c.id !== id);
    } catch {
      toasts.error('Failed to delete');
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  onMount(loadConversations);

  // ── Tool pill helpers ──
  const TOOL_ICONS: Record<string, string> = {
    search_transactions: '🔍',
    get_spending_by_category: '📊',
    get_budget_analysis: '📋',
    get_monthly_trends: '📈',
    get_financial_summary: '💰',
    generate_tax_report: '📄',
    get_recurring_bills_status: '🗓️',
    get_bills: '🗓️',
    get_categories: '🏷️',
    get_automation_rules: '⚡',
    get_insights: '💡',
    add_transaction: '✚',
    delete_transaction: '✕',
    update_transaction: '✎',
    add_recurring_bill: '🔁',
    update_recurring_bill: '✎',
    delete_recurring_bill: '✕',
    mark_bill_paid: '✓',
    create_budget: '◎',
    update_budget: '✎',
    delete_budget: '✕',
    create_category: '⬤',
    update_category: '✎',
    delete_category: '✕',
    create_auto_rule: '⚡',
    delete_auto_rule: '✕',
  };

  function toolPillLabel(name: string, result: any): string {
    switch (name) {
      case 'search_transactions':      return `searched ${Array.isArray(result) ? result.length : 0} transactions`;
      case 'get_spending_by_category': return `analyzed spending${result?.period ? ` (${result.period})` : ''}`;
      case 'get_budget_analysis':      return `checked ${Array.isArray(result) ? result.length : 0} budgets`;
      case 'get_monthly_trends':       return `fetched monthly trends`;
      case 'get_financial_summary':    return `fetched financial summary`;
      case 'generate_tax_report':      return `generated tax report`;
      case 'get_recurring_bills_status': return `fetched recurring bills`;
      case 'get_bills':                return `fetched recurring bills`;
      case 'get_categories':           return `fetched ${Array.isArray(result) ? result.length : 0} categories`;
      case 'get_automation_rules':     return `fetched automation rules`;
      case 'get_insights':             return `fetched financial insights`;
      case 'add_transaction':          return result?.success ? `logged transaction` : `transaction failed`;
      case 'delete_transaction':       return result?.success ? `deleted transaction` : `delete failed`;
      case 'update_transaction':       return result?.success ? `updated transaction` : `update failed`;
      case 'add_recurring_bill':       return result?.success ? `added recurring bill` : `bill failed`;
      case 'update_recurring_bill':    return result?.success ? `updated recurring bill` : `bill update failed`;
      case 'delete_recurring_bill':    return result?.success ? `deleted recurring bill` : `bill delete failed`;
      case 'mark_bill_paid':           return result?.success ? `marked bill paid` : `mark paid failed`;
      case 'create_budget':            return result?.success ? `created budget` : `budget failed`;
      case 'update_budget':            return result?.success ? `updated budget` : `budget update failed`;
      case 'delete_budget':            return result?.success ? `deleted budget` : `budget delete failed`;
      case 'create_category':          return result?.success ? `created category` : `category failed`;
      case 'update_category':          return result?.success ? `updated category` : `category update failed`;
      case 'delete_category':          return result?.success ? `deleted category` : `category delete failed`;
      case 'create_auto_rule':         return result?.success ? `created auto rule` : `auto rule failed`;
      case 'delete_auto_rule':         return result?.success ? `deleted auto rule` : `auto rule delete failed`;
      default:                         return name.replace(/_/g, ' ');
    }
  }

  // Conversations grouped by recency
  let convGroups = $derived.by(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const out: { label: string; items: AiConversation[] }[] = [];
    for (const c of conversations) {
      const d = new Date(c.updatedAt); d.setHours(0, 0, 0, 0);
      const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
      const label = diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : diff < 7 ? 'This week' : 'Earlier';
      let g = out.find((x) => x.label === label);
      if (!g) out.push((g = { label, items: [] }));
      g.items.push(c);
    }
    return out;
  });

  const STARTERS = [
    { icon: 'chart', text: 'What changed in my spending this month?' },
    { icon: 'repeat', text: 'Which subscriptions am I paying for?' },
    { icon: 'wand', text: 'Create a rule: Grab rides go to Transport and tag #ride' },
    { icon: 'plus', text: 'Log $12.50 lunch at Subway today' },
    { icon: 'calendar', text: 'Which bills are due this week?' },
    { icon: 'target', text: 'Am I on track with my budgets?' },
  ];

  function ask(text: string) { inputMessage = text; sendMessage(); }

  let taEl: HTMLTextAreaElement | undefined = $state();
  $effect(() => { if (!inputMessage && taEl) taEl.style.height = 'auto'; });

  function autoGrow(e: Event) {
    const el = e.target as HTMLTextAreaElement;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }
</script>

{#snippet StarterIcon(name: string)}
  {#if name === 'chart'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/></svg>
  {:else if name === 'repeat'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
  {:else if name === 'wand'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m15 4-1 2-2 1 2 1 1 2 1-2 2-1-2-1z"/><path d="M3 21 14 10"/></svg>
  {:else if name === 'plus'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
  {:else if name === 'calendar'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>
  {:else}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg>{/if}
{/snippet}

<div class="ai-page">
  {#if showMobileHistory}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="ai-sidebar-backdrop" onclick={() => (showMobileHistory = false)}></div>
  {/if}

  <!-- Conversations -->
  <aside class="ai-sidebar" class:mobile-open={showMobileHistory}>
    <div class="side-head">
      <h2>Chats</h2>
      <button class="icon-btn mobile-close-sidebar-btn" onclick={() => (showMobileHistory = false)} aria-label="Close history">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <button class="new-chat" onclick={() => { newConversation(); showMobileHistory = false; }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
      New chat
    </button>

    {#if loadingConversations}
      <div class="conv-list">{#each [1,2,3,4] as _}<div class="skeleton" style="height:44px;border-radius:14px;margin-bottom:6px;"></div>{/each}</div>
    {:else if conversations.length === 0}
      <p class="no-conv">Your conversations will show up here.</p>
    {:else}
      <div class="conv-list">
        {#each convGroups as g (g.label)}
          <div class="conv-group">{g.label}</div>
          {#each g.items as conv (conv.id)}
            <div
              class="conv-item"
              class:active={activeConvId === conv.id}
              onclick={() => { loadConversation(conv.id); showMobileHistory = false; }}
              onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { loadConversation(conv.id); showMobileHistory = false; } }}
              role="button"
              tabindex="0"
            >
              <span class="conv-title truncate">{conv.title}</span>
              <button class="conv-delete" onclick={(e) => deleteConversation(conv.id, e)} title="Delete conversation" aria-label="Delete conversation">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/></svg>
              </button>
            </div>
          {/each}
        {/each}
      </div>
    {/if}
  </aside>

  <!-- Chat -->
  <section class="ai-chat">
    <header class="chat-header">
      <span class="bot-mark" aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
      </span>
      <div class="ch-title min-w-0">
        <h1 class="truncate">{activeConversation?.title ?? (messages.length ? 'New chat' : 'Assistant')}</h1>
        <p>Knows your transactions, budgets, bills and rules — and can make changes for you.</p>
      </div>
      <div class="ch-actions">
        <button class="btn btn-secondary btn-sm mobile-history-btn" onclick={() => (showMobileHistory = !showMobileHistory)}>Chats{conversations.length ? ` · ${conversations.length}` : ''}</button>
        {#if messages.length > 0}
          <button class="btn btn-secondary btn-sm" onclick={newConversation}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>
            New
          </button>
        {/if}
      </div>
    </header>

    {#if notConfigured}
      <div class="config-notice">
        <span class="cn-ic"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 8v5M12 17h.01"/></svg></span>
        <div>
          <div class="cn-title">Connect an AI provider first</div>
          <div class="cn-body">Add your OpenAI-compatible endpoint, model and key in <a href="/settings">Settings → AI Integration</a>. Your data only goes to the provider you choose.</div>
        </div>
      </div>
    {/if}

    <div class="messages" bind:this={messagesEl}>
      {#if messages.length === 0 && !notConfigured}
        <div class="welcome">
          <div class="hero-card welcome-card">
            <div class="hero-label">Your money assistant</div>
            <h2>Ask anything, or tell me what to do.</h2>
            <p>I can answer questions, log transactions, mark bills paid, create budgets and automation rules — all from a sentence.</p>
          </div>
          <div class="starters">
            {#each STARTERS as s, i}
              <button class="starter" onclick={() => ask(s.text)} style="animation-delay:{120 + i * 50}ms">
                <span class="st-ic">{@render StarterIcon(s.icon)}</span>
                <span>{s.text}</span>
              </button>
            {/each}
          </div>
        </div>
      {:else}
        {#each messages as msg, i}
          <div class="message {msg.role}" class:latest={i === messages.length - 1}>
            {#if msg.role === 'assistant'}
              <span class="ai-avatar" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
              </span>
            {/if}
            <div class="message-content">
              {#if msg.role === 'assistant' && (msg as any).toolCalls?.length > 0}
                <div class="tool-pills">
                  {#each (msg as any).toolCalls as call}
                    <span class="tool-pill">
                      <span class="tool-pill-icon">{TOOL_ICONS[call.name] ?? '⚡'}</span>
                      {toolPillLabel(call.name, call.result)}
                    </span>
                  {/each}
                </div>
              {/if}
              <div class="message-bubble">
                {#if msg.role === 'user'}
                  <p>{msg.content}</p>
                {:else if msg.content || (msg as any).toolCalls?.length > 0}
                  <InlineMessageRenderer content={msg.content} toolCalls={(msg as any).toolCalls} />
                {:else}
                  <div class="typing" aria-label="Assistant is typing"><span></span><span></span><span></span></div>
                {/if}
              </div>
            </div>
          </div>
        {/each}
      {/if}
    </div>

    <div class="composer-wrap">
      <div class="composer" class:busy={sending}>
        <textarea
          class="chat-input"
          placeholder={notConfigured ? 'Set up an AI provider to start chatting' : 'Ask about your money, or tell me what to do…'}
          bind:value={inputMessage}
          onkeydown={handleKeydown}
          oninput={autoGrow}
          bind:this={taEl}
          rows="1"
          disabled={sending}
          aria-label="Message"
        ></textarea>
        <button class="send" onclick={sendMessage} disabled={sending || !inputMessage.trim()} aria-label="Send message">
          {#if sending}
            <LoadingSpinner size={16} color="currentColor" />
          {:else}
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
          {/if}
        </button>
      </div>
      <p class="composer-hint">Enter to send · Shift + Enter for a new line</p>
    </div>
  </section>
</div>

<style>
  .ai-page {
    --ai-h: calc(100dvh - 76px - 32px);
    display: grid;
    grid-template-columns: 280px minmax(0, 1fr);
    gap: 20px;
    max-width: var(--page-max);
    width: 100%;
    margin: 0 auto;
    padding: 8px 32px 24px;
    height: calc(100dvh - 76px);
    box-sizing: border-box;
    animation: pageIn 0.35s var(--ease-out) both;
  }

  /* Sidebar */
  .ai-sidebar {
    background: var(--color-bg-card);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-xs);
    padding: 16px 12px;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .side-head { display: flex; align-items: center; justify-content: space-between; padding: 0 6px 10px; }
  .side-head h2 { font-size: 1.143rem; font-weight: 800; letter-spacing: -0.02em; }
  .icon-btn { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--color-text-muted); }
  .new-chat {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    height: 42px; border-radius: 999px;
    background: var(--color-primary); color: var(--color-on-primary);
    font-weight: 800; font-size: 0.929rem;
    margin-bottom: 12px;
    transition: transform 0.2s var(--ease-spring), box-shadow 0.2s ease;
  }
  .new-chat:hover { transform: translateY(-1px); box-shadow: var(--shadow-sm); }
  .new-chat:active { transform: scale(0.97); }
  .no-conv { padding: 16px 8px; color: var(--color-text-muted); font-size: 0.857rem; font-weight: 600; }
  .conv-list { overflow-y: auto; flex: 1; min-height: 0; margin: 0 -4px; padding: 0 4px; }
  .conv-group { font-size: 0.714rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-text-muted); padding: 12px 10px 4px; }
  .conv-item {
    position: relative;
    display: flex; align-items: center; gap: 6px;
    padding: 10px 12px; border-radius: 14px;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }
  .conv-item:hover { background: var(--color-bg-hover); }
  .conv-item.active { background: var(--color-bg-elevated); }
  .conv-item.active .conv-title { color: var(--color-text-primary); font-weight: 800; }
  .conv-title { flex: 1; font-size: 0.893rem; font-weight: 600; color: var(--color-text-secondary); }
  .conv-delete { width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--color-text-muted); opacity: 0; transition: opacity 0.15s ease, background-color 0.15s ease, color 0.15s ease; }
  .conv-item:hover .conv-delete, .conv-item:focus-within .conv-delete { opacity: 1; }
  .conv-delete:hover { background: var(--color-expense-subtle); color: var(--color-expense); }

  /* Chat panel */
  .ai-chat {
    background: var(--color-bg-card);
    border-radius: var(--radius-panel);
    box-shadow: var(--shadow-xs);
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    overflow: hidden;
  }
  .chat-header { display: flex; align-items: center; gap: 12px; padding: 18px 22px; border-bottom: 1px solid var(--color-border-subtle); }
  .bot-mark { width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--color-coral); color: #fff; }
  .ch-title { flex: 1; }
  .ch-title h1 { font-size: 1.143rem; font-weight: 800; letter-spacing: -0.02em; line-height: 1.3; }
  .ch-title p { font-size: 0.821rem; color: var(--color-text-muted); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .ch-actions { display: flex; gap: 8px; }

  .config-notice { display: flex; gap: 12px; align-items: flex-start; margin: 16px 22px 0; padding: 14px 16px; border-radius: 18px; background: var(--color-warning-subtle); }
  .cn-ic { width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--color-bg-card); color: var(--color-warning); }
  .cn-title { font-weight: 800; }
  .cn-body { font-size: 0.857rem; color: var(--color-text-secondary); font-weight: 500; }
  .cn-body a { color: var(--color-accent); font-weight: 800; }

  .messages { flex: 1; min-height: 0; overflow-y: auto; padding: 22px; display: flex; flex-direction: column; gap: 18px; scroll-behavior: smooth; }

  /* Welcome */
  .welcome { max-width: 720px; width: 100%; margin: auto; display: flex; flex-direction: column; gap: 16px; }
  .welcome-card { padding: 28px; animation: fadeIn 0.45s var(--ease-out) both; }
  .welcome-card h2 { font-size: 1.857rem; font-weight: 800; letter-spacing: -0.04em; line-height: 1.15; margin-top: 6px; max-width: 18ch; position: relative; }
  .welcome-card p { color: rgba(255, 255, 255, 0.75); font-weight: 500; margin-top: 8px; max-width: 46ch; position: relative; }
  .starters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .starter {
    display: flex; align-items: center; gap: 12px; text-align: left;
    padding: 12px 14px; border-radius: 18px;
    background: var(--color-bg-elevated);
    font-weight: 700; font-size: 0.893rem; color: var(--color-text-primary);
    animation: fadeIn 0.35s var(--ease-out) both;
    transition: background-color 0.15s ease, transform 0.2s var(--ease-spring), box-shadow 0.2s ease;
  }
  .starter:hover { background: var(--color-bg-card); box-shadow: var(--shadow); transform: translateY(-2px); }
  .starter:active { transform: scale(0.98); }
  .st-ic { width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--color-bg-card); color: var(--color-accent); transition: transform 0.25s var(--ease-spring); }
  .starter:hover .st-ic { transform: rotate(-8deg) scale(1.08); }

  /* Messages */
  .message { display: flex; gap: 10px; align-items: flex-start; max-width: 820px; width: 100%; margin: 0 auto; }
  .message.latest { animation: msgIn 0.35s var(--ease-out) both; }
  @keyframes msgIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
  .message.user { justify-content: flex-end; }
  .ai-avatar { width: 30px; height: 30px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--color-coral-subtle); color: var(--color-expense); margin-top: 2px; }
  .message-content { max-width: 85%; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .message.user .message-content { max-width: 75%; align-items: flex-end; }
  .message-bubble { font-size: 0.964rem; line-height: 1.6; font-weight: 500; min-width: 0; }
  .message.user .message-bubble { background: var(--color-primary); color: var(--color-on-primary); padding: 10px 16px; border-radius: 22px 22px 6px 22px; }
  .message.user .message-bubble p { margin: 0; color: inherit; white-space: pre-wrap; }
  .message.assistant .message-bubble { padding: 4px 0; color: var(--color-text-primary); }

  .typing { display: flex; gap: 5px; padding: 10px 0; }
  .typing span { width: 8px; height: 8px; border-radius: 50%; background: var(--color-text-muted); animation: bounce 1.2s ease-in-out infinite; }
  .typing span:nth-child(2) { animation-delay: 0.15s; }
  .typing span:nth-child(3) { animation-delay: 0.3s; }
  @keyframes bounce { 0%, 60%, 100% { transform: translateY(0); opacity: 0.4; } 30% { transform: translateY(-6px); opacity: 1; } }

  .tool-pills { display: flex; flex-wrap: wrap; gap: 6px; }
  .tool-pill {
    display: inline-flex; align-items: center; gap: 6px;
    height: 26px; padding: 0 10px; border-radius: 999px;
    background: var(--color-bg-elevated); color: var(--color-text-secondary);
    font-size: 0.75rem; font-weight: 700;
    animation: popIn 0.3s var(--ease-spring) both;
  }
  @keyframes popIn { from { opacity: 0; transform: scale(0.85); } to { opacity: 1; transform: none; } }
  .tool-pill-icon { font-size: 0.75rem; }

  /* Composer */
  .composer-wrap { padding: 12px 22px 16px; }
  .composer {
    display: flex; align-items: flex-end; gap: 8px;
    max-width: 820px; margin: 0 auto;
    padding: 8px 8px 8px 18px;
    background: var(--color-bg-elevated);
    border-radius: 26px;
    transition: box-shadow 0.2s ease, background-color 0.2s ease;
  }
  .composer:focus-within { background: var(--color-bg-card); box-shadow: var(--ring), inset 0 0 0 1px var(--color-accent-muted); }
  .chat-input {
    flex: 1; resize: none; border: 0; outline: none; background: transparent;
    font: inherit; font-size: 0.964rem; font-weight: 500; line-height: 1.5;
    padding: 8px 0; max-height: 160px; color: var(--color-text-primary);
  }
  .chat-input::placeholder { color: var(--color-text-muted); }
  .send {
    width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    background: var(--color-coral); color: var(--color-on-coral);
    transition: transform 0.2s var(--ease-spring), opacity 0.2s ease, background-color 0.2s ease;
  }
  .send:hover:not(:disabled) { transform: scale(1.06) rotate(-8deg); }
  .send:active:not(:disabled) { transform: scale(0.9); }
  .send:disabled { background: var(--color-bg-active); color: var(--color-text-muted); cursor: not-allowed; }
  .composer-hint { text-align: center; font-size: 0.75rem; color: var(--color-text-muted); font-weight: 600; margin-top: 8px; }

  .mobile-history-btn, .mobile-close-sidebar-btn { display: none; }
  .ai-sidebar-backdrop { display: none; }

  @media (max-width: 960px) {
    .ai-page { grid-template-columns: 1fr; padding: 8px 20px 20px; }
    .ai-sidebar {
      position: fixed; top: 0; left: 0; bottom: 0; width: 290px; z-index: 260;
      border-radius: 0 28px 28px 0; transform: translateX(-105%);
      transition: transform 0.35s var(--ease-out); box-shadow: var(--shadow-lg);
      padding-top: calc(16px + env(safe-area-inset-top, 0px));
    }
    .ai-sidebar.mobile-open { transform: none; }
    .ai-sidebar-backdrop { display: block; position: fixed; inset: 0; background: var(--color-bg-overlay); z-index: 255; animation: overlayIn 0.2s ease both; }
    .mobile-history-btn, .mobile-close-sidebar-btn { display: inline-flex; }
  }
  @media (max-width: 768px) {
    .ai-page { height: calc(100dvh - var(--native-topbar-h) - var(--native-navbar-h)); padding: 10px 10px 10px; }
    .ai-chat { border-radius: 22px; }
    .chat-header { padding: 12px 14px; }
    .ch-title p, .bot-mark { display: none; }
    .messages { padding: 14px; }
    .starters { grid-template-columns: 1fr; }
    .welcome-card { padding: 22px; }
    .welcome-card h2 { font-size: 1.5rem; }
    .message-content { max-width: 90%; }
    .composer-wrap { padding: 8px 10px 10px; }
    .composer-hint { display: none; }
  }
</style>
