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
</script>



<div class="ai-layout">
  <!-- Mobile History Backdrop -->
  {#if showMobileHistory}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="ai-sidebar-backdrop" onclick={() => showMobileHistory = false}></div>
  {/if}

  <!-- Sidebar -->
  <div class="ai-sidebar" class:mobile-open={showMobileHistory}>
    <div class="ai-sidebar-header">
      <h2 style="font-size:0.929rem;">Conversations</h2>
      <div style="display:flex;gap:4px;">
        <button class="btn btn-ghost btn-icon-sm" onclick={newConversation} title="New conversation">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
        </button>
        <button class="btn btn-ghost btn-icon-sm mobile-close-sidebar-btn" onclick={() => showMobileHistory = false} title="Close history">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    </div>

    {#if loadingConversations}
      <div style="padding:16px;display:flex;flex-direction:column;gap:8px;">
        {#each [1,2,3] as _}<div class="skeleton" style="height:40px;border-radius:8px;"></div>{/each}
      </div>
    {:else if conversations.length === 0}
      <div style="padding:24px;text-align:center;color:var(--color-text-muted);font-size:0.836rem;">
        No conversations yet.
      </div>
    {:else}
      <div class="conv-list">
        {#each conversations as conv}
          <div
            class="conv-item"
            class:active={activeConvId === conv.id}
            onclick={() => { loadConversation(conv.id); showMobileHistory = false; }}
            onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { loadConversation(conv.id); showMobileHistory = false; } }}
            role="button"
            tabindex="0"
          >
            <div class="truncate conv-title">{conv.title}</div>
            <div class="conv-date">{new Date(conv.updatedAt).toLocaleDateString()}</div>
            <button
              class="conv-delete btn btn-ghost btn-icon-sm"
              onclick={(e) => deleteConversation(conv.id, e)}
              title="Delete conversation"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>
            </button>
          </div>
        {/each}
      </div>
    {/if}
  </div>

  <!-- Chat area -->
  <div class="ai-chat">
    <div class="chat-header">
      <div>
        <h1>AI Assistant</h1>
        <p class="text-muted text-sm">Ask about your spending, budgets, and financial health</p>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-secondary btn-sm mobile-history-btn" onclick={() => showMobileHistory = !showMobileHistory}>
          History ({conversations.length})
        </button>
        {#if messages.length > 0}
          <button class="btn btn-secondary btn-sm" onclick={newConversation}>New Chat</button>
        {/if}
      </div>
    </div>

    {#if notConfigured}
      <div class="config-notice">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
        <div>
          <div style="font-weight:600;">AI not configured</div>
          <div class="text-sm text-muted">Go to <a href="/settings" style="color:var(--color-accent);">Settings</a> to set up your AI provider (OpenAI, Anthropic, etc.).</div>
        </div>
      </div>
    {/if}

    <div class="messages" bind:this={messagesEl}>
      {#if messages.length === 0 && !notConfigured}
        <div class="welcome-screen">
          <div class="welcome-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.44-4.04A2.5 2.5 0 0 1 9.5 2Z" /><path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.44-4.04A2.5 2.5 0 0 0 14.5 2Z" /></svg>
          </div>
          <h2 style="font-size:1.143rem;">How can I help you today?</h2>
          <p class="text-muted text-sm" style="max-width:400px;text-align:center;">I have access to your transaction history, budgets, and financial data. Ask me anything.</p>
          <div class="suggestions">
            {#each [
              'How much did I spend this month?',
              'What is my biggest expense category?',
              'Am I on track with my savings goals?',
              'Which bills are coming up this week?',
            ] as suggestion}
              <button class="suggestion-btn" onclick={() => { inputMessage = suggestion; sendMessage(); }}>
                {suggestion}
              </button>
            {/each}
          </div>
        </div>
      {:else}
        {#each messages as msg, i}
          <div class="message {msg.role}" class:animate-fade-in={i === messages.length - 1}>
            <div class="message-avatar">
              {#if msg.role === 'user'}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
              {:else}
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.44-4.04A2.5 2.5 0 0 1 9.5 2Z" /></svg>
              {/if}
            </div>
            <div class="message-content">
              <!-- Tool pills: tiny chips showing what the AI ran — rendered above the bubble -->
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
              <!-- Message bubble: prose with interleaved inline cards -->
              <div class="message-bubble">
                {#if msg.role === 'user'}
                  <p style="margin:0;">{msg.content}</p>
                {:else if msg.content || (msg as any).toolCalls?.length > 0}
                  <InlineMessageRenderer content={msg.content} toolCalls={(msg as any).toolCalls} />
                {:else}
                  <div class="typing-indicator" style="border:none;padding:4px 6px;background:none;">
                    <span></span><span></span><span></span>
                  </div>
                {/if}
              </div>
            </div>
          </div>
        {/each}
      {/if}
    </div>

    <div class="chat-input-area">
      <textarea
        class="chat-input"
        placeholder="Ask about your finances..."
        bind:value={inputMessage}
        onkeydown={handleKeydown}
        rows="1"
        disabled={sending}
      ></textarea>
      <button class="btn btn-primary btn-icon chat-send-btn" onclick={sendMessage} disabled={sending || !inputMessage.trim()}>
        {#if sending}
          <LoadingSpinner size={16} color="#fff" />
        {:else}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>
        {/if}
      </button>
    </div>
  </div>
</div>

<style>
  .ai-layout {
    display: flex;
    width: 100%;
    height: 100vh;
    overflow: hidden;
    background: var(--color-bg);
  }

  .ai-sidebar {
    width: 280px;
    background: var(--color-bg-card);
    border-right: 1px solid var(--color-border);
    display: flex;
    flex-direction: column;
    flex-shrink: 0;
    overflow: hidden;
  }

  .ai-sidebar-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px;
    border-bottom: 1px solid var(--color-border);
  }

  .conv-list { overflow-y: auto; flex: 1; padding: 8px; }

  .conv-item {
    padding: 10px 12px;
    border-radius: var(--radius);
    cursor: pointer;
    position: relative;
    transition: background var(--transition);
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .conv-item:hover { background: var(--color-bg-hover); }
  .conv-item.active { background: var(--color-accent-subtle); }
  .conv-title { font-size: 0.836rem; font-weight: 500; color: var(--color-text-primary); }
  .conv-date { font-size: 0.714rem; color: var(--color-text-muted); }
  .conv-delete { opacity: 0; position: absolute; top: 8px; right: 8px; }
  .conv-item:hover .conv-delete { opacity: 1; }

  .ai-chat {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    padding: 32px 40px;
    background: var(--color-bg);
  }

  .chat-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 24px;
    flex-shrink: 0;
  }

  .config-notice {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    padding: 14px 16px;
    background: var(--color-warning-subtle);
    border: 1px solid color-mix(in srgb, var(--color-warning) 20%, transparent);
    border-radius: var(--radius-lg);
    color: var(--color-warning);
    margin-bottom: 16px;
    flex-shrink: 0;
  }

  .messages {
    flex: 1;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-right: 4px;
  }

  .welcome-screen {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    flex: 1;
    gap: 16px;
    padding: 48px 0;
  }

  .welcome-icon {
    width: 60px;
    height: 60px;
    background: var(--color-accent-subtle);
    border-radius: var(--radius-xl);
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--color-accent);
  }

  .suggestions {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
    max-width: 480px;
    margin-top: 8px;
  }

  .suggestion-btn {
    text-align: left;
    padding: 10px 14px;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    font-size: 0.886rem;
    color: var(--color-text-secondary);
    cursor: pointer;
    transition: all var(--transition);
  }
  .suggestion-btn:hover {
    background: var(--color-bg-hover);
    border-color: var(--color-accent);
    color: var(--color-text-primary);
  }

  .message {
    display: flex;
    gap: 10px;
    align-items: flex-start;
  }

  .message.user { flex-direction: row-reverse; }

  .message-avatar {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .message.user .message-avatar { background: var(--color-accent); color: #fff; }
  .message.assistant .message-avatar { background: var(--color-bg-elevated); color: var(--color-text-secondary); border: 1px solid var(--color-border); }

  .message-content { max-width: 85%; }

  .message-bubble {
    padding: 10px 14px;
    border-radius: var(--radius-lg);
    font-size: 0.9rem;
    line-height: 1.6;
  }

  .message.user .message-bubble {
    background: var(--color-accent);
    color: #fff;
    border-radius: 12px 12px 4px 12px;
  }

  .message.assistant .message-bubble {
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    color: var(--color-text-primary);
    border-radius: 4px 12px 12px 12px;
  }

  .message-bubble p { margin: 0; color: inherit; }

  .typing-indicator {
    display: flex;
    gap: 4px;
    padding: 12px 16px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: 4px 12px 12px 12px;
  }
  .typing-indicator span {
    width: 6px; height: 6px;
    background: var(--color-text-muted);
    border-radius: 50%;
    animation: bounce 1.4s infinite;
  }
  .typing-indicator span:nth-child(2) { animation-delay: 0.2s; }
  .typing-indicator span:nth-child(3) { animation-delay: 0.4s; }
  @keyframes bounce { 0%,80%,100% { transform: translateY(0); } 40% { transform: translateY(-6px); } }

  .chat-input-area {
    display: flex;
    gap: 8px;
    align-items: flex-end;
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--color-border);
    flex-shrink: 0;
  }

  .chat-input {
    flex: 1;
    padding: 10px 14px;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    color: var(--color-text-primary);
    font-size: 0.929rem;
    resize: none;
    outline: none;
    font-family: inherit;
    line-height: 1.5;
    max-height: 160px;
    transition: border-color var(--transition);
  }
  .chat-input:focus { border-color: var(--color-accent); }
  .chat-input::placeholder { color: var(--color-text-muted); }

  /* ── Tool pills ── */
  .tool-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-bottom: 6px;
  }

  .tool-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 9px;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: 100px;
    font-size: 0.714rem;
    color: var(--color-text-muted);
    font-weight: 500;
    white-space: nowrap;
  }

  .tool-pill-icon {
    font-size: 0.8em;
    line-height: 1;
  }

  /* ── Quick suggestion chips above input ── */
  .quick-suggestion-chips {
    display: flex;
    gap: 8px;
    overflow-x: auto;
    padding: 6px 0;
    margin-top: 8px;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .quick-suggestion-chips::-webkit-scrollbar { display: none; }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: 100px;
    font-size: 0.786rem;
    font-weight: 500;
    color: var(--color-text-secondary);
    white-space: nowrap;
    cursor: pointer;
    transition: all var(--transition);
    flex-shrink: 0;
  }
  .chip:active, .chip:hover {
    background: var(--color-accent-subtle);
    border-color: var(--color-accent);
    color: var(--color-accent);
  }

  .mobile-history-btn, .mobile-close-sidebar-btn { display: none; }
  .ai-sidebar-backdrop { display: none; }

  @media (max-width: 768px) {
    .mobile-history-btn, .mobile-close-sidebar-btn { display: inline-flex; }

    .ai-layout {
      height: calc(100vh - 116px);
      height: calc(100dvh - 116px);
    }

    .ai-sidebar-backdrop {
      display: block;
      position: fixed;
      inset: 0;
      background: rgba(0,0,0,0.7);
      backdrop-filter: blur(4px);
      z-index: 240;
      animation: fadeIn 0.2s ease;
    }

    .ai-sidebar {
      position: fixed;
      top: 56px;
      bottom: 64px;
      left: 0;
      width: 82% !important;
      max-width: 290px;
      z-index: 250;
      box-shadow: var(--shadow-lg);
      transform: translateX(-100%);
      transition: transform var(--transition-slow);
    }

    .ai-sidebar.mobile-open {
      transform: translateX(0);
    }

    .ai-chat {
      padding: 12px 10px;
    }

    .chat-header {
      margin-bottom: 12px;
    }

    .chat-header h1 {
      font-size: 1.15rem;
    }

    .message-content {
      max-width: 90%;
    }

    .message-bubble {
      padding: 10px 12px;
      font-size: 0.886rem;
    }

    .chat-input {
      font-size: 16px; /* Prevents auto-zoom on iOS Safari */
      padding: 10px 14px;
      border-radius: var(--radius-xl);
    }

    .chat-send-btn {
      width: 42px;
      height: 42px;
      border-radius: 50%;
      flex-shrink: 0;
    }
  }
</style>
