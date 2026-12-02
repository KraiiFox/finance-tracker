<script lang="ts">
  import MarkdownRenderer from './MarkdownRenderer.svelte';
  import AIToolWidget, { type ToolCallItem } from './AIToolWidget.svelte';

  let { content = '', toolCalls = [], conversationId = null, onResolve } = $props<{
    content: string;
    toolCalls?: ToolCallItem[];
    conversationId?: string | null;
    onResolve?: (cardId: string, result: any) => void;
  }>();

  // Cards for changes awaiting (or past) confirmation always show, even if the
  // model forgot to place them with a [CARD:id] tag
  const CONFIRM_STATES = new Set(['needs_confirmation', 'running', 'confirmed', 'cancelled', 'failed']);

  // Map cardId -> toolCall item
  let toolMap = $derived.by(() => {
    const map = new Map<string, ToolCallItem>();
    if (!toolCalls) return map;
    toolCalls.forEach((tc: ToolCallItem, idx: number) => {
      if (tc.cardId) map.set(tc.cardId, tc);
      if (tc.result?.cardId) map.set(tc.result.cardId, tc);
      map.set(`card_${idx}`, tc);
    });
    return map;
  });

  type Segment = { type: 'text'; text: string } | { type: 'card'; toolCall: ToolCallItem };

  // Interleave [CARD:id] tags with markdown text
  let segments = $derived.by(() => {
    // Hide a tag that is still streaming in, e.g. "[CARD:card_sea"
    const text = (content ?? '').replace(/\[CARD:[\w-]*$/i, '');
    const result: Segment[] = [];
    const placed = new Set<ToolCallItem>();

    if (toolCalls && toolCalls.length > 0) {
      const regex = /\[CARD:([\w_-]+)\]/gi;
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(text)) !== null) {
        const textBefore = text.slice(lastIndex, match.index);
        if (textBefore.trim()) result.push({ type: 'text', text: textBefore });
        const found = toolMap.get(match[1]);
        if (found && !placed.has(found)) {
          result.push({ type: 'card', toolCall: found });
          placed.add(found);
        }
        lastIndex = regex.lastIndex;
      }
      const remaining = text.slice(lastIndex);
      if (remaining.trim()) result.push({ type: 'text', text: remaining });
    } else if (text.trim()) {
      result.push({ type: 'text', text });
    }

    for (const tc of toolCalls ?? []) {
      if (!placed.has(tc) && CONFIRM_STATES.has(tc.result?.status)) result.push({ type: 'card', toolCall: tc });
    }
    return result;
  });
</script>

<div class="inline-message">
  {#each segments as seg}
    {#if seg.type === 'text'}
      <MarkdownRenderer content={seg.text} />
    {:else if seg.type === 'card'}
      <AIToolWidget toolCalls={[seg.toolCall]} {conversationId} {onResolve} />
    {/if}
  {/each}
</div>

<style>
  .inline-message {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
</style>
