<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { api } from '$lib/api/client';
  import type { AiConversation, Transaction } from '$lib/api/client';
  import { toasts, settings } from '$lib/stores';
  import LoadingSpinner from '$lib/components/ui/LoadingSpinner.svelte';
  import InlineMessageRenderer from '$lib/components/ui/InlineMessageRenderer.svelte';
  import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
  import TransactionDetailSheet from '$lib/components/ui/TransactionDetailSheet.svelte';
  import TransactionModal from '$lib/components/ui/TransactionModal.svelte';
  import { setAiCardActions } from '$lib/components/ui/aiCardActions';
  import { takePendingAsk, type AssistantAsk } from '$lib/stores/assistant';

  type ChatToolCall = { cardId?: string; name: string; args: any; result: any; pending?: boolean };
  type ChatMessage = {
    role: 'user' | 'assistant';
    content: string;
    toolCalls?: ChatToolCall[];
    /** Shown under the reply when the request failed (not saved on the server) */
    error?: string;
  };

  let conversations = $state<AiConversation[]>([]);
  let activeConvId = $state<string | null>(null);
  let activeTitle = $derived(conversations.find((c) => c.id === activeConvId)?.title ?? null);
  let messages = $state<ChatMessage[]>([]);
  let inputMessage = $state('');
  let sending = $state(false);
  let abortCtrl: AbortController | null = null;
  let loadingConversations = $state(true);
  /** Whether an AI provider is set up: checked when the page opens */
  let aiStatus = $state<'checking' | 'ready' | 'missing'>('checking');
  let showMobileHistory = $state(false);
  /** Editing the last user message: sending replaces the last exchange */
  let editingLast = $state(false);
  let copiedIdx = $state<number | null>(null);
  /** Text for screen readers when a reply finishes */
  let announcement = $state('');

  let messagesEl: HTMLDivElement;
  let taEl: HTMLTextAreaElement | undefined = $state();

  // ── Setup & loading ────────────────────────────────────────────
  async function checkSetup() {
    try {
      // Ask the server: the cached settings store isn't updated when Settings is saved
      const s = await api.settings.get();
      aiStatus = s?.aiEndpoint && s?.aiModel && s?.aiApiKey ? 'ready' : 'missing';
    } catch {
      aiStatus = 'ready'; // let the server say so if it isn't
    }
  }

  async function loadConversations() {
    try {
      const list = await api.ai.conversations();
      // The open chat may not be saved yet (e.g. just stopped): keep it listed
      const current = conversations.find((c) => c.id === activeConvId);
      conversations = current && !list.some((c) => c.id === current.id) ? [current, ...list] : list;
    } catch {
      // keep whatever is shown
    } finally {
      loadingConversations = false;
    }
  }

  async function loadConversation(id: string) {
    if (sending) stop();
    try {
      const conv = await api.ai.getConversation(id);
      activeConvId = id;
      messages = conv.messages;
      editingLast = false;
      await scrollToBottom();
    } catch {
      toasts.error('Failed to load conversation');
    }
  }

  async function scrollToBottom() {
    await tick();
    if (messagesEl) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function newConversation() {
    if (sending) stop();
    activeConvId = null;
    messages = [];
    inputMessage = '';
    editingLast = false;
  }

  /** Something the user pressed "Ask AI" on elsewhere in the app */
  let askContext = $state<AssistantAsk | null>(null);

  onMount(() => {
    const ask = takePendingAsk();
    const setup = checkSetup();
    loadConversations();
    if (ask?.send) {
      const question = ask.context ? `About ${ask.context}:\n${ask.send}` : ask.send;
      setup.then(() => runTurn(question));
    } else if (ask?.context) {
      askContext = ask;
      tick().then(() => taEl?.focus());
    }
  });

  // ── Sending ────────────────────────────────────────────────────
  const READ_TOOLS = new Set([
    'search_transactions', 'get_spending_by_category', 'get_spending_by_payment_method', 'get_monthly_trends',
    'get_recurring_bills_status', 'get_budget_analysis', 'get_categories', 'get_payment_methods', 'generate_tax_report', 'check_tax_relief',
  ]);

  /** Same rule as the server: a reply that changed data can't be re-run */
  function changedData(c: ChatToolCall) {
    if (READ_TOOLS.has(c.name)) return false;
    return !!c.result?.success || ['confirmed', 'running'].includes(c.result?.status);
  }

  function lastUserIndex() {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') return i;
    return -1;
  }

  let canRedoLast = $derived.by(() => {
    if (sending || !activeConvId) return false;
    const start = lastUserIndex();
    if (start < 0) return false;
    return !messages.slice(start).some((m) => (m.toolCalls ?? []).some(changedData));
  });

  function plainText(md: string) {
    return md
      .replace(/\[CARD:[\w-]+\]/g, '')
      .replace(/[*_`#>]/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function runTurn(msg: string, retry = false) {
    if (sending || aiStatus === 'missing') return;
    if (retry) {
      const start = lastUserIndex();
      if (start >= 0) messages = messages.slice(0, start);
    }
    messages = [...messages, { role: 'user', content: msg }, { role: 'assistant', content: '', toolCalls: [] }];
    const assistantIdx = messages.length - 1;
    const target = messages[assistantIdx];
    await scrollToBottom();

    sending = true;
    announcement = '';
    const ctrl = new AbortController();
    abortCtrl = ctrl;
    let errorText = '';

    try {
      await api.ai.chatStream(msg, activeConvId ?? undefined, async (evt) => {
        if (evt.type === 'start') {
          if (!activeConvId) {
            activeConvId = evt.data.conversationId;
            const placeholder = msg.slice(0, 60) + (msg.length > 60 ? '...' : '');
            const ts = new Date().toISOString();
            conversations = [{ id: evt.data.conversationId, title: placeholder, createdAt: ts, updatedAt: ts }, ...conversations];
          }
        } else if (evt.type === 'tool_start') {
          // Show the tool as running until its result arrives
          target.toolCalls = [...(target.toolCalls ?? []), { ...evt.data, result: undefined, pending: true }];
          await scrollToBottom();
        } else if (evt.type === 'tool_done') {
          const current = target.toolCalls ?? [];
          const i = current.findIndex((c) => c.cardId === evt.data.cardId);
          target.toolCalls = i >= 0 ? current.map((c, j) => (j === i ? evt.data : c)) : [...current, evt.data];
          await scrollToBottom();
        } else if (evt.type === 'token') {
          target.content += evt.data.delta;
          await scrollToBottom();
        } else if (evt.type === 'error') {
          errorText = evt.data?.message ?? 'The reply failed.';
        } else if (evt.type === 'done') {
          // Match what the server saved
          if (evt.data.message) target.content = evt.data.message;
          target.toolCalls = evt.data.toolCalls ?? [];
          announcement = `Assistant replied: ${plainText(target.content).slice(0, 300)}`;
          loadConversations();
          await scrollToBottom();
        } else if (evt.type === 'title') {
          conversations = conversations.map((c) => (c.id === evt.data.conversationId ? { ...c, title: evt.data.title } : c));
        }
      }, { retry, signal: ctrl.signal });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Failed to send';
      if (ctrl.signal.aborted) {
        // The server saves what it had and adds the same note
        target.content = `${target.content.trim()}\n\n_Stopped._`.trim();
        target.toolCalls = (target.toolCalls ?? []).filter((c) => !c.pending);
        announcement = 'Reply stopped.';
        loadConversations();
      } else if (errMsg.includes('not configured')) {
        aiStatus = 'missing';
        messages = messages.slice(0, -2);
        inputMessage = msg;
      } else if (retry && activeConvId) {
        // The retry was refused before anything ran: show the saved chat again
        toasts.error('Could not retry', errMsg);
        await loadConversation(activeConvId);
      } else {
        errorText = errMsg;
      }
    } finally {
      if (errorText) {
        target.error = errorText;
        target.toolCalls = (target.toolCalls ?? []).filter((c) => !c.pending);
        announcement = `The reply failed: ${errorText}`;
        await scrollToBottom();
      }
      if (abortCtrl === ctrl) abortCtrl = null;
      sending = false;
    }
  }

  function sendMessage() {
    let msg = inputMessage.trim();
    if (!msg || sending) return;
    if (askContext?.context) {
      msg = `About ${askContext.context}:\n${msg}`;
      askContext = null;
    }
    inputMessage = '';
    const retry = editingLast;
    editingLast = false;
    runTurn(msg, retry);
  }

  function stop() {
    abortCtrl?.abort();
  }

  function retryLast() {
    const start = lastUserIndex();
    if (start >= 0 && canRedoLast) runTurn(messages[start].content, true);
  }

  async function editLast() {
    const start = lastUserIndex();
    if (start < 0 || !canRedoLast) return;
    inputMessage = messages[start].content;
    editingLast = true;
    await tick();
    taEl?.focus();
    if (taEl) {
      taEl.style.height = 'auto';
      taEl.style.height = Math.min(taEl.scrollHeight, 160) + 'px';
    }
  }

  function cancelEdit() {
    editingLast = false;
    inputMessage = '';
  }

  async function copyMessage(i: number) {
    try {
      await navigator.clipboard.writeText(plainText(messages[i].content));
      copiedIdx = i;
      setTimeout(() => { if (copiedIdx === i) copiedIdx = null; }, 1500);
    } catch {
      toasts.error('Could not copy');
    }
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    } else if (e.key === 'Escape' && editingLast) {
      cancelEdit();
    }
  }

  /** A confirm card was confirmed or cancelled: store the new result */
  function resolveCard(cardId: string, result: any) {
    for (const m of messages) {
      const call = m.toolCalls?.find((c) => c.cardId === cardId);
      if (call) { call.result = result; break; }
    }
  }

  // ── Chat list: search, rename, delete ──────────────────────────
  let convSearch = $state('');
  let renamingId = $state<string | null>(null);
  let renameValue = $state('');
  let deleteTarget = $state<AiConversation | null>(null);
  let deleting = $state(false);

  let filteredConversations = $derived(
    convSearch.trim()
      ? conversations.filter((c) => c.title.toLowerCase().includes(convSearch.trim().toLowerCase()))
      : conversations
  );

  function startRename(conv: AiConversation, e: Event) {
    e.stopPropagation();
    renamingId = conv.id;
    renameValue = conv.title;
  }

  async function saveRename() {
    const id = renamingId;
    const title = renameValue.trim();
    renamingId = null;
    if (!id) return;
    const current = conversations.find((c) => c.id === id);
    if (!title || title === current?.title) return;
    conversations = conversations.map((c) => (c.id === id ? { ...c, title } : c));
    try {
      await api.ai.renameConversation(id, title);
    } catch {
      toasts.error('Could not rename chat');
      loadConversations();
    }
  }

  function focusOnMount(el: HTMLInputElement) {
    el.focus();
    el.select();
  }

  async function confirmDelete() {
    const conv = deleteTarget;
    if (!conv) return;
    deleting = true;
    try {
      await api.ai.deleteConversation(conv.id);
      if (activeConvId === conv.id) newConversation();
      conversations = conversations.filter((c) => c.id !== conv.id);
      deleteTarget = null;
    } catch {
      toasts.error('Failed to delete chat');
    } finally {
      deleting = false;
    }
  }

  // Conversations grouped by recency
  let convGroups = $derived.by(() => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const out: { label: string; items: AiConversation[] }[] = [];
    for (const c of filteredConversations) {
      const d = new Date(c.updatedAt); d.setHours(0, 0, 0, 0);
      const diff = Math.round((today.getTime() - d.getTime()) / 86400000);
      const label = diff <= 0 ? 'Today' : diff === 1 ? 'Yesterday' : diff < 7 ? 'This week' : 'Earlier';
      let g = out.find((x) => x.label === label);
      if (!g) out.push((g = { label, items: [] }));
      g.items.push(c);
    }
    return out;
  });

  // ── Cards: open a transaction from a card ──────────────────────
  let detailTx = $state<Transaction | null>(null);
  let showDetail = $state(false);
  let editTx = $state<Transaction | null>(null);
  let showEdit = $state(false);

  setAiCardActions({
    openTransaction: async (id: string) => {
      try {
        detailTx = await api.transactions.get(id);
        showDetail = true;
      } catch {
        toasts.error('That transaction no longer exists');
      }
    },
  });

  // ── Tool labels ────────────────────────────────────────────────
  const TOOL_ICON: Record<string, string> = {
    search_transactions: 'search',
    get_spending_by_category: 'pie',
    get_spending_by_payment_method: 'card',
    get_budget_analysis: 'target',
    get_monthly_trends: 'trend',
    generate_tax_report: 'file',
    check_tax_relief: 'search',
    propose_tax_claim: 'plus',
    get_recurring_bills_status: 'calendar',
    get_categories: 'tag',
    get_payment_methods: 'card',
    add_transaction: 'plus',
    delete_transaction: 'trash',
    update_transaction: 'edit',
    add_recurring_bill: 'repeat',
    mark_bill_paid: 'check',
    create_budget: 'target',
    create_category: 'tag',
    update_category: 'edit',
    delete_category: 'trash',
    create_auto_rule: 'zap',
  };

  const RUNNING_LABELS: Record<string, string> = {
    search_transactions: 'searching transactions',
    get_spending_by_category: 'analyzing spending',
    get_spending_by_payment_method: 'analyzing payment methods',
    get_budget_analysis: 'checking budgets',
    get_monthly_trends: 'fetching monthly trends',
    generate_tax_report: 'working out tax',
    check_tax_relief: 'checking tax rules',
    get_recurring_bills_status: 'fetching bills',
    get_categories: 'fetching categories',
    get_payment_methods: 'fetching payment methods',
  };

  function toolPillLabel(call: ChatToolCall): string {
    const { name, result } = call;
    if (call.pending) return `${RUNNING_LABELS[name] ?? name.replace(/_/g, ' ')}…`;
    switch (result?.status) {
      case 'needs_confirmation': return 'waiting for your OK';
      case 'running':            return 'applying change…';
      case 'cancelled':          return 'change cancelled';
      case 'failed':             return 'change failed';
    }
    if (result?.error) return `${name.replace(/_/g, ' ')} failed`;
    switch (name) {
      case 'search_transactions': {
        const n = Array.isArray(result) ? result.length : (result?.matchCount ?? 0);
        return `found ${n} transaction${n === 1 ? '' : 's'}`;
      }
      case 'get_spending_by_category':       return `analyzed spending${result?.period ? ` (${result.period})` : ''}`;
      case 'get_spending_by_payment_method': return `analyzed payment methods${result?.period ? ` (${result.period})` : ''}`;
      case 'get_budget_analysis':            return `checked ${Array.isArray(result) ? result.length : 0} budgets`;
      case 'get_monthly_trends':             return 'fetched monthly trends';
      case 'generate_tax_report':            return 'worked out tax';
      case 'check_tax_relief':               return 'checked tax rules';
      case 'propose_tax_claim':              return 'added to Tax page';
      case 'get_recurring_bills_status':     return `fetched ${Array.isArray(result) ? result.length : 0} bills`;
      case 'get_categories':                 return `fetched ${Array.isArray(result) ? result.length : 0} categories`;
      case 'get_payment_methods':            return `fetched ${Array.isArray(result) ? result.length : 0} payment methods`;
      case 'add_transaction':                return 'logged transaction';
      case 'delete_transaction':             return 'deleted transaction';
      case 'update_transaction':             return 'updated transaction';
      case 'add_recurring_bill':             return 'added recurring bill';
      case 'mark_bill_paid':                 return 'marked bill paid';
      case 'create_budget':                  return 'created budget';
      case 'create_category':                return 'created category';
      case 'update_category':                return 'updated category';
      case 'delete_category':                return 'deleted category';
      case 'create_auto_rule':               return 'created auto rule';
      default:                               return name.replace(/_/g, ' ');
    }
  }

  // ── Welcome ────────────────────────────────────────────────────
  function sampleAmount(n: number) {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: $settings?.currency || 'USD' }).format(n);
    } catch {
      return n.toFixed(2);
    }
  }

  let starters = $derived([
    { icon: 'trend', text: 'What changed in my spending this month?' },
    { icon: 'repeat', text: 'Which subscriptions am I paying for?' },
    { icon: 'zap', text: 'Create a rule: Grab rides go to Transport and tag #ride' },
    { icon: 'plus', text: `Log ${sampleAmount(12.5)} lunch at Subway today` },
    { icon: 'calendar', text: 'Which bills are due this week?' },
    { icon: 'target', text: 'Am I on track with my budgets?' },
  ]);

  function ask(text: string) { inputMessage = text; sendMessage(); }

  $effect(() => { if (!inputMessage && taEl) taEl.style.height = 'auto'; });

  function autoGrow(e: Event) {
    const el = e.target as HTMLTextAreaElement;
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  }
</script>

{#snippet Icon(name: string, size = 16)}
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if name === 'search'}<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>
    {:else if name === 'pie'}<path d="M21.2 15.9A10 10 0 1 1 8 2.8"/><path d="M22 12A10 10 0 0 0 12 2v10z"/>
    {:else if name === 'card'}<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>
    {:else if name === 'target'}<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>
    {:else if name === 'trend'}<path d="M3 3v18h18"/><path d="m7 14 4-4 3 3 5-6"/>
    {:else if name === 'file'}<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>
    {:else if name === 'calendar'}<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>
    {:else if name === 'tag'}<path d="M12 2H2v10l9.3 9.3a1 1 0 0 0 1.4 0l7.3-7.3a1 1 0 0 0 0-1.4z"/><circle cx="7" cy="7" r="1.2"/>
    {:else if name === 'plus'}<path d="M12 5v14M5 12h14"/>
    {:else if name === 'trash'}<path d="M3 6h18"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>
    {:else if name === 'edit'}<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>
    {:else if name === 'repeat'}<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>
    {:else if name === 'check'}<path d="M20 6 9 17l-5-5"/>
    {:else if name === 'zap'}<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>
    {:else if name === 'copy'}<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>
    {:else if name === 'retry'}<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>
    {:else if name === 'alert'}<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>
    {:else}<circle cx="12" cy="12" r="9"/>{/if}
  </svg>
{/snippet}

<div class="ai-page">
  {#if showMobileHistory}
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div class="ai-sidebar-backdrop" onclick={() => (showMobileHistory = false)}></div>
  {/if}

  <!-- Conversations -->
  <aside class="ai-sidebar" class:mobile-open={showMobileHistory} aria-label="Chats">
    <div class="side-head">
      <h2>Chats</h2>
      <button class="icon-btn mobile-close-sidebar-btn" onclick={() => (showMobileHistory = false)} aria-label="Close chats">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    </div>
    <button class="new-chat" onclick={() => { newConversation(); showMobileHistory = false; }}>
      {@render Icon('plus', 15)}
      New chat
    </button>

    {#if conversations.length > 0}
      <label class="conv-search">
        {@render Icon('search', 14)}
        <span class="sr-only">Search chats</span>
        <input type="search" placeholder="Search chats" bind:value={convSearch} />
      </label>
    {/if}

    {#if loadingConversations}
      <div class="conv-list">{#each [1,2,3,4] as _}<div class="skeleton" style="height:44px;border-radius:14px;margin-bottom:6px;"></div>{/each}</div>
    {:else if conversations.length === 0}
      <p class="no-conv">Your conversations will show up here.</p>
    {:else if filteredConversations.length === 0}
      <p class="no-conv">No chats match “{convSearch}”.</p>
    {:else}
      <div class="conv-list">
        {#each convGroups as g (g.label)}
          <div class="conv-group">{g.label}</div>
          {#each g.items as conv (conv.id)}
            {#if renamingId === conv.id}
              <div class="conv-item active">
                <input
                  class="conv-rename"
                  bind:value={renameValue}
                  maxlength="80"
                  aria-label="Chat name"
                  use:focusOnMount
                  onkeydown={(e) => { if (e.key === 'Enter') saveRename(); else if (e.key === 'Escape') renamingId = null; }}
                  onblur={saveRename}
                />
              </div>
            {:else}
              <div class="conv-item" class:active={activeConvId === conv.id}>
                <button
                  class="conv-open"
                  onclick={() => { loadConversation(conv.id); showMobileHistory = false; }}
                  aria-current={activeConvId === conv.id ? 'page' : undefined}
                >
                  <span class="conv-title truncate">{conv.title}</span>
                </button>
                <div class="conv-actions">
                  <button class="conv-act" onclick={(e) => startRename(conv, e)} title="Rename" aria-label="Rename chat “{conv.title}”">{@render Icon('edit', 13)}</button>
                  <button class="conv-act danger" onclick={(e) => { e.stopPropagation(); deleteTarget = conv; }} title="Delete" aria-label="Delete chat “{conv.title}”">{@render Icon('trash', 13)}</button>
                </div>
              </div>
            {/if}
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
        <h1 class="truncate">{activeTitle ?? (messages.length ? 'New chat' : 'Assistant')}</h1>
        <p>Knows your transactions, budgets, bills and rules — and can make changes for you.</p>
      </div>
      <div class="ch-actions">
        <button class="btn btn-secondary btn-sm mobile-history-btn" onclick={() => (showMobileHistory = !showMobileHistory)}>Chats{conversations.length ? ` · ${conversations.length}` : ''}</button>
        {#if messages.length > 0}
          <button class="btn btn-secondary btn-sm" onclick={newConversation}>
            {@render Icon('plus', 13)}
            New
          </button>
        {/if}
      </div>
    </header>

    <div class="messages" bind:this={messagesEl} aria-busy={sending}>
      {#if messages.length === 0}
        <div class="welcome">
          <div class="hero-card welcome-card">
            <div class="hero-label">Your money assistant</div>
            <h2>Ask anything, or tell me what to do.</h2>
            <p>I can answer questions, log transactions, mark bills paid, create budgets and automation rules — all from a sentence.</p>
          </div>
          {#if aiStatus === 'missing'}
            <div class="config-notice">
              <span class="cn-ic">{@render Icon('alert', 18)}</span>
              <div class="cn-text">
                <div class="cn-title">Connect an AI provider to start</div>
                <div class="cn-body">Add an OpenAI-compatible endpoint, model and key. Your data only goes to the provider you choose.</div>
              </div>
              <a class="btn btn-primary btn-sm" href="/settings">Open Settings</a>
            </div>
          {:else if !askContext}
            <div class="starters">
              {#each starters as s, i}
                <button class="starter" onclick={() => ask(s.text)} style="animation-delay:{120 + i * 50}ms" disabled={aiStatus === 'checking'}>
                  <span class="st-ic">{@render Icon(s.icon)}</span>
                  <span>{s.text}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
      {:else}
        {#each messages as msg, i}
          {@const isLast = i === messages.length - 1}
          {@const isLastUser = msg.role === 'user' && i === messages.length - 2}
          <div class="message {msg.role}" class:latest={isLast}>
            {#if msg.role === 'assistant'}
              <span class="ai-avatar" aria-hidden="true">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/></svg>
              </span>
            {/if}
            <div class="message-content">
              {#if msg.role === 'assistant' && (msg.toolCalls?.length ?? 0) > 0}
                <div class="tool-pills">
                  {#each msg.toolCalls ?? [] as call}
                    <span class="tool-pill" class:running={call.pending} class:failed={!call.pending && (call.result?.error || call.result?.status === 'failed')}>
                      {#if call.pending}
                        <LoadingSpinner size={11} color="currentColor" />
                      {:else}
                        {@render Icon(TOOL_ICON[call.name] ?? 'zap', 12)}
                      {/if}
                      {toolPillLabel(call)}
                    </span>
                  {/each}
                </div>
              {/if}
              <div class="message-bubble">
                {#if msg.role === 'user'}
                  <p>{msg.content}</p>
                {:else if msg.content || msg.toolCalls?.some((c) => !c.pending)}
                  <InlineMessageRenderer
                    content={msg.content}
                    toolCalls={msg.toolCalls?.filter((c) => !c.pending)}
                    conversationId={sending && isLast ? null : activeConvId}
                    onResolve={resolveCard}
                  />
                {:else if !msg.error}
                  <div class="typing" role="status" aria-label="Assistant is replying"><span></span><span></span><span></span></div>
                {/if}
              </div>

              {#if msg.error}
                <div class="msg-error" role="alert">
                  {@render Icon('alert', 15)}
                  <span>{msg.error}</span>
                  {#if isLast && canRedoLast}
                    <button class="msg-error-retry" onclick={retryLast}>Try again</button>
                  {/if}
                </div>
              {/if}

              {#if msg.role === 'assistant' && msg.content && !(sending && isLast)}
                <div class="msg-actions">
                  <button class="msg-act" onclick={() => copyMessage(i)} aria-label="Copy reply">
                    {@render Icon(copiedIdx === i ? 'check' : 'copy', 13)}
                    <span>{copiedIdx === i ? 'Copied' : 'Copy'}</span>
                  </button>
                  {#if isLast && canRedoLast && !msg.error}
                    <button class="msg-act" onclick={retryLast} aria-label="Retry this reply">
                      {@render Icon('retry', 13)}
                      <span>Retry</span>
                    </button>
                  {/if}
                </div>
              {/if}
              {#if isLastUser && canRedoLast && !editingLast}
                <div class="msg-actions user-actions">
                  <button class="msg-act" onclick={editLast} aria-label="Edit your last message">
                    {@render Icon('edit', 13)}
                    <span>Edit</span>
                  </button>
                </div>
              {/if}
            </div>
          </div>
        {/each}
      {/if}
    </div>

    <div class="sr-only" aria-live="polite">{announcement}</div>

    <div class="composer-wrap">
      {#if askContext}
        <div class="ask-ctx">
          <div class="ask-chip">
            {@render Icon('tag', 13)}
            <span class="truncate">About: {askContext.label ?? askContext.context}</span>
            <button onclick={() => (askContext = null)} aria-label="Remove this context">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          </div>
          {#if askContext.suggestions?.length}
            <div class="ask-sugs">
              {#each askContext.suggestions as q}
                <button class="ask-sug" disabled={aiStatus === 'missing'} onclick={() => ask(q)}>{q}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
      {#if editingLast}
        <div class="edit-bar">
          {@render Icon('edit', 13)}
          <span>Editing your last message. Sending replaces the reply.</span>
          <button onclick={cancelEdit}>Cancel</button>
        </div>
      {/if}
      <div class="composer" class:busy={sending}>
        <textarea
          class="chat-input"
          placeholder={aiStatus === 'missing' ? 'Connect an AI provider in Settings first' : 'Ask anything about your money…'}
          bind:value={inputMessage}
          onkeydown={handleKeydown}
          oninput={autoGrow}
          bind:this={taEl}
          rows="1"
          disabled={aiStatus === 'missing'}
          aria-label="Message"
        ></textarea>
        {#if sending}
          <button class="send stop" onclick={stop} aria-label="Stop the reply" title="Stop">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="3"/></svg>
          </button>
        {:else}
          <button class="send" onclick={sendMessage} disabled={!inputMessage.trim() || aiStatus === 'missing'} aria-label="Send message">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
          </button>
        {/if}
      </div>
      <p class="composer-hint">Enter to send · Shift + Enter for a new line</p>
    </div>
  </section>
</div>

<ConfirmModal
  open={deleteTarget !== null}
  title="Delete this chat?"
  message={deleteTarget ? `“${deleteTarget.title}” will be deleted for good. Changes the assistant made to your data stay.` : ''}
  confirmText="Delete chat"
  loading={deleting}
  onconfirm={confirmDelete}
  oncancel={() => (deleteTarget = null)}
/>

<TransactionDetailSheet
  open={showDetail}
  transaction={detailTx}
  onclose={() => (showDetail = false)}
  onedit={(tx) => { showDetail = false; editTx = tx; showEdit = true; }}
/>
<TransactionModal open={showEdit} transactionToEdit={editTx} onclose={() => { showEdit = false; editTx = null; }} />

<style>
  .ai-page {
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
    margin-bottom: 10px;
    transition: transform 0.2s var(--ease-spring), box-shadow 0.2s ease;
  }
  .new-chat:hover { transform: translateY(-1px); box-shadow: var(--shadow-sm); }
  .new-chat:active { transform: scale(0.97); }
  .conv-search {
    display: flex; align-items: center; gap: 8px;
    height: 36px; padding: 0 12px; margin-bottom: 4px;
    border-radius: 999px; background: var(--color-bg-elevated); color: var(--color-text-muted);
  }
  .conv-search:focus-within { box-shadow: var(--ring); }
  .conv-search input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; font: inherit; font-size: 0.857rem; font-weight: 600; color: var(--color-text-primary); }
  .no-conv { padding: 16px 8px; color: var(--color-text-muted); font-size: 0.857rem; font-weight: 600; }
  .conv-list { overflow-y: auto; flex: 1; min-height: 0; margin: 0 -4px; padding: 0 4px; }
  .conv-group { font-size: 0.714rem; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: var(--color-text-muted); padding: 12px 10px 4px; }
  .conv-item {
    position: relative;
    display: flex; align-items: center; gap: 2px;
    border-radius: 14px;
    transition: background-color 0.15s ease;
  }
  .conv-item:hover { background: var(--color-bg-hover); }
  .conv-item.active { background: var(--color-bg-elevated); }
  .conv-open { flex: 1; min-width: 0; display: flex; text-align: left; padding: 10px 4px 10px 12px; border-radius: 14px; }
  .conv-open:focus-visible { box-shadow: var(--ring); }
  .conv-item.active .conv-title { color: var(--color-text-primary); font-weight: 800; }
  .conv-title { flex: 1; font-size: 0.893rem; font-weight: 600; color: var(--color-text-secondary); }
  .conv-actions { display: flex; gap: 2px; padding-right: 6px; opacity: 0; transition: opacity 0.15s ease; }
  .conv-item:hover .conv-actions, .conv-item:focus-within .conv-actions, .conv-item.active .conv-actions { opacity: 1; }
  .conv-act { width: 26px; height: 26px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--color-text-muted); transition: background-color 0.15s ease, color 0.15s ease; }
  .conv-act:hover { background: var(--color-bg-active); color: var(--color-text-primary); }
  .conv-act.danger:hover { background: var(--color-expense-subtle); color: var(--color-expense); }
  /* Touch screens have no hover: always show the buttons */
  @media (hover: none) { .conv-actions { opacity: 1; } }
  .conv-rename {
    flex: 1; min-width: 0; margin: 4px; padding: 6px 10px; border-radius: 10px;
    border: 0; outline: none; font: inherit; font-size: 0.893rem; font-weight: 700;
    background: var(--color-bg-card); color: var(--color-text-primary); box-shadow: var(--ring);
  }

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

  .config-notice { display: flex; gap: 12px; align-items: center; padding: 14px 16px; border-radius: 18px; background: var(--color-warning-subtle); }
  .cn-ic { width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--color-bg-card); color: var(--color-warning); }
  .cn-text { flex: 1; min-width: 0; }
  .cn-title { font-weight: 800; }
  .cn-body { font-size: 0.857rem; color: var(--color-text-secondary); font-weight: 500; }
  .config-notice .btn { flex-shrink: 0; }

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
  .starter:hover:not(:disabled) { background: var(--color-bg-card); box-shadow: var(--shadow); transform: translateY(-2px); }
  .starter:active:not(:disabled) { transform: scale(0.98); }
  .starter:disabled { opacity: 0.6; cursor: default; }
  .st-ic { width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; display: flex; align-items: center; justify-content: center; background: var(--color-bg-card); color: var(--color-accent); transition: transform 0.25s var(--ease-spring); }
  .starter:hover:not(:disabled) .st-ic { transform: rotate(-8deg) scale(1.08); }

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

  .msg-actions { display: flex; gap: 4px; margin-left: -6px; }
  .user-actions { margin: 0 -6px 0 0; }
  .msg-act {
    display: inline-flex; align-items: center; gap: 5px;
    height: 26px; padding: 0 8px; border-radius: 999px;
    font-size: 0.75rem; font-weight: 700; color: var(--color-text-muted);
    transition: background-color 0.15s ease, color 0.15s ease;
  }
  .msg-act:hover { background: var(--color-bg-hover); color: var(--color-text-primary); }
  .msg-act:focus-visible { box-shadow: var(--ring); }

  .msg-error {
    display: flex; align-items: center; gap: 8px;
    padding: 10px 12px; border-radius: 14px;
    background: var(--color-expense-subtle); color: var(--color-expense);
    font-size: 0.857rem; font-weight: 600;
  }
  .msg-error span { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .msg-error-retry { flex-shrink: 0; font-weight: 800; padding: 4px 10px; border-radius: 999px; background: var(--color-bg-card); color: var(--color-text-primary); }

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
  .tool-pill.running { color: var(--color-accent); }
  .tool-pill.failed { background: var(--color-expense-subtle); color: var(--color-expense); }

  /* Composer */
  .composer-wrap { padding: 12px 22px 16px; }
  .ask-ctx { max-width: 820px; margin: 0 auto 10px; display: flex; flex-direction: column; gap: 8px; }
  .ask-chip {
    align-self: flex-start; max-width: 100%;
    display: inline-flex; align-items: center; gap: 8px;
    height: 30px; padding: 0 6px 0 12px; border-radius: 999px;
    background: var(--color-accent-subtle); color: var(--color-accent);
    font-size: 0.821rem; font-weight: 800;
  }
  .ask-chip button { width: 22px; height: 22px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; color: inherit; }
  .ask-chip button:hover { background: var(--color-bg-card); }
  .ask-sugs { display: flex; flex-wrap: wrap; gap: 6px; }
  .ask-sug {
    padding: 6px 12px; border-radius: 999px;
    background: var(--color-bg-elevated); color: var(--color-text-primary);
    font-size: 0.821rem; font-weight: 700;
    transition: background-color 0.15s ease;
  }
  .ask-sug:hover:not(:disabled) { background: var(--color-bg-hover); }
  .ask-sug:disabled { opacity: 0.6; }
  .edit-bar {
    display: flex; align-items: center; gap: 8px;
    max-width: 820px; margin: 0 auto 8px; padding: 0 8px;
    font-size: 0.786rem; font-weight: 700; color: var(--color-accent);
  }
  .edit-bar span { flex: 1; }
  .edit-bar button { font-weight: 800; color: var(--color-text-secondary); padding: 2px 8px; border-radius: 999px; }
  .edit-bar button:hover { background: var(--color-bg-hover); }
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
  .chat-input:disabled { cursor: not-allowed; }
  .send {
    width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    background: var(--color-coral); color: var(--color-on-coral);
    transition: transform 0.2s var(--ease-spring), opacity 0.2s ease, background-color 0.2s ease;
  }
  .send:hover:not(:disabled) { transform: scale(1.06) rotate(-8deg); }
  .send.stop { background: var(--color-primary); color: var(--color-on-primary); }
  .send.stop:hover { transform: scale(1.06); }
  .send:active:not(:disabled) { transform: scale(0.9); }
  .send:disabled { background: var(--color-bg-active); color: var(--color-text-muted); cursor: not-allowed; }
  .composer-hint { text-align: center; font-size: 0.75rem; color: var(--color-text-muted); font-weight: 600; margin-top: 8px; }

  @media (prefers-reduced-motion: reduce) {
    .send:hover:not(:disabled), .starter:hover:not(:disabled), .starter:hover:not(:disabled) .st-ic, .new-chat:hover { transform: none; }
    .typing span { animation: none; opacity: 0.6; }
  }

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
    .welcome { margin: 0 auto auto; gap: 12px; }
    /* Compact welcome so the suggestions fit on screen */
    .welcome-card { padding: 18px 20px; }
    .welcome-card h2 { font-size: 1.286rem; }
    .welcome-card p { display: none; }
    .starters { grid-template-columns: 1fr; gap: 8px; }
    .starter { padding: 10px 12px; font-size: 0.857rem; }
    .st-ic { width: 28px; height: 28px; }
    .config-notice { flex-wrap: wrap; }
    .message-content { max-width: 90%; }
    .composer-wrap { padding: 8px 10px 10px; }
    .composer-hint { display: none; }
  }
</style>
