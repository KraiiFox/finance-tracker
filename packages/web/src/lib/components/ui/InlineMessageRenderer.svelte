<script lang="ts">
  import MarkdownRenderer from './MarkdownRenderer.svelte';
  import AIToolWidget, { type ToolCallItem } from './AIToolWidget.svelte';

  let { content = '', toolCalls = [] } = $props<{ content: string; toolCalls?: (ToolCallItem & { cardId?: string })[] }>();

  // Map cardId -> toolCall item
  let toolMap = $derived.by(() => {
    const map = new Map<string, ToolCallItem>();
    if (!toolCalls) return map;
    toolCalls.forEach((tc, idx) => {
      if (tc.cardId) {
        map.set(tc.cardId, tc);
      }
      if (tc.result?.cardId) {
        map.set(tc.result.cardId, tc);
      }
      map.set(`card_${idx}`, tc);
    });
    return map;
  });

  // Interleave [CARD:id] tags with markdown text
  let segments = $derived.by(() => {
    if (!content) return [];
    if (!toolCalls || toolCalls.length === 0) {
      return [{ type: 'text' as const, text: content }];
    }

    const regex = /\[CARD:([\w_-]+)\]/gi;
    const result: Array<{ type: 'text'; text: string } | { type: 'card'; toolCall: ToolCallItem }> = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(content)) !== null) {
      const textBefore = content.slice(lastIndex, match.index);
      if (textBefore.trim()) {
        result.push({ type: 'text', text: textBefore });
      }

      const id = match[1];
      const foundCall = toolMap.get(id);
      if (foundCall) {
        result.push({ type: 'card', toolCall: foundCall });
      }
      lastIndex = regex.lastIndex;
    }

    const remainingText = content.slice(lastIndex);
    if (remainingText.trim()) {
      result.push({ type: 'text', text: remainingText });
    }

    return result;
  });
</script>

<div class="inline-message">
  {#each segments as seg}
    {#if seg.type === 'text'}
      <MarkdownRenderer content={seg.text} />
    {:else if seg.type === 'card'}
      <AIToolWidget toolCalls={[seg.toolCall]} />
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
