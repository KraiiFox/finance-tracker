<script lang="ts">
  interface Props {
    open: boolean;
    title: string;
    onclose?: () => void;
    children: import('svelte').Snippet;
    footer?: import('svelte').Snippet;
    size?: 'sm' | 'md' | 'lg';
  }

  let { open, title, onclose, children, footer, size = 'md' }: Props = $props();

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && onclose) onclose();
  }

  const maxWidths = { sm: '400px', md: '520px', lg: '720px' };
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
  <div
    class="modal-overlay"
    role="presentation"
    onclick={(e) => e.target === e.currentTarget && onclose?.()}
  >
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title-heading" style="max-width: {maxWidths[size]}">
      <div class="modal-header">
        <h3 id="modal-title-heading">{title}</h3>
        {#if onclose}
          <button class="btn btn-ghost btn-icon" onclick={onclose} aria-label="Close modal" title="Close">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        {/if}
      </div>
      {@render children()}
      {#if footer}
        <div class="modal-footer">{@render footer()}</div>
      {/if}
    </div>
  </div>
{/if}
