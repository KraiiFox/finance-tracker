<script lang="ts">
  import MarkdownRenderer from './MarkdownRenderer.svelte';
  import AIToolWidget, { type ToolCallItem } from './AIToolWidget.svelte';

  let { content = '', toolCalls = [] } = $props<{ content: string; toolCalls?: ToolCallItem[] }>();

  // Parse content and interleave [CARD:x] placeholders with toolCalls
  let segments = $derived.by(() => {
    if (!toolCalls || toolCalls.length === 0) {
      return [{ type: 'text' as const, text: content }];
    }

    const regex = /\[CARD:(\d+)\]/gi;
    const result: Array<{ type: 'text'; text: string } | { type: 'card'; toolCall: ToolCallItem }> = [];
    const usedIndices = new Set<number>();
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = regex.exec(content)) !== null) {
      const textBefore = content.slice(lastIndex, match.index);
      if (textBefore.trim()) {
        result.push({ type: 'text', text: textBefore });
      }

      const cardIdx = parseInt(match[1], 10);
      if (toolCalls[cardIdx]) {
        result.push({ type: 'card', toolCall: toolCalls[cardIdx] });
        usedIndices.add(cardIdx);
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
    gap: 10px;
  }
</style>
