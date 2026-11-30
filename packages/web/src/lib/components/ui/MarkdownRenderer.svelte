<script lang="ts">
  import { marked } from 'marked';

  import DOMPurify from 'dompurify';

  let { content = '' } = $props<{ content: string }>();

  // Configure marked for safe HTML rendering
  marked.setOptions({
    gfm: true,
    breaks: true,
  });

  let parsedHtml = $derived.by(() => {
    const raw = marked.parse(content) as string;
    if (typeof window !== 'undefined') {
      return DOMPurify.sanitize(raw);
    }
    return raw;
  });
</script>

<div class="markdown-body">
  {@html parsedHtml}
</div>

<style>
  .markdown-body {
    font-size: 0.915rem;
    line-height: 1.65;
    color: var(--color-text-primary);
  }

  .markdown-body :global(h1),
  .markdown-body :global(h2),
  .markdown-body :global(h3),
  .markdown-body :global(h4) {
    color: var(--color-text-primary);
    font-weight: 600;
    margin-top: 16px;
    margin-bottom: 8px;
    letter-spacing: -0.01em;
  }

  .markdown-body :global(h1) { font-size: 1.25rem; border-bottom: 1px solid var(--color-border); padding-bottom: 6px; }
  .markdown-body :global(h2) { font-size: 1.125rem; }
  .markdown-body :global(h3) { font-size: 1rem; color: var(--color-accent); }
  .markdown-body :global(h4) { font-size: 0.929rem; }

  .markdown-body :global(p) {
    margin-bottom: 10px;
  }

  .markdown-body :global(p:last-child) {
    margin-bottom: 0;
  }

  .markdown-body :global(strong) {
    color: var(--color-text-primary);
    font-weight: 600;
  }

  .markdown-body :global(em) {
    font-style: italic;
    color: var(--color-text-secondary);
  }

  .markdown-body :global(ul),
  .markdown-body :global(ol) {
    padding-left: 20px;
    margin-bottom: 12px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .markdown-body :global(li) {
    color: var(--color-text-secondary);
  }

  .markdown-body :global(li strong) {
    color: var(--color-text-primary);
  }

  /* Rich Visual Tables */
  .markdown-body :global(table) {
    width: 100%;
    border-collapse: collapse;
    margin: 14px 0;
    border-radius: var(--radius-lg);
    overflow: hidden;
    border: 1px solid var(--color-border);
    background: var(--color-bg-elevated);
    font-size: 0.857rem;
  }

  .markdown-body :global(th) {
    background: var(--color-bg-card);
    color: var(--color-text-muted);
    font-weight: 600;
    text-transform: uppercase;
    font-size: 0.735rem;
    letter-spacing: 0.05em;
    padding: 10px 14px;
    text-align: left;
    border-bottom: 1px solid var(--color-border);
  }

  .markdown-body :global(td) {
    padding: 9px 14px;
    border-bottom: 1px solid var(--color-border);
    color: var(--color-text-primary);
  }

  .markdown-body :global(tr:last-child td) {
    border-bottom: none;
  }

  .markdown-body :global(tr:hover td) {
    background: var(--color-bg-hover);
  }

  /* Inline Code & Code blocks */
  .markdown-body :global(code) {
    font-family: monospace;
    font-size: 0.85rem;
    padding: 2px 6px;
    background: color-mix(in srgb, var(--color-accent) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--color-accent) 20%, transparent);
    color: var(--color-accent);
    border-radius: 4px;
  }

  .markdown-body :global(pre) {
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    border-radius: var(--radius);
    padding: 12px 14px;
    overflow-x: auto;
    margin: 12px 0;
  }

  .markdown-body :global(pre code) {
    background: none;
    border: none;
    padding: 0;
    color: var(--color-text-secondary);
  }

  .markdown-body :global(blockquote) {
    border-left: 3px solid var(--color-accent);
    padding-left: 12px;
    margin: 12px 0;
    color: var(--color-text-secondary);
    font-style: italic;
    background: var(--color-accent-subtle);
    padding-top: 8px;
    padding-bottom: 8px;
    border-radius: 0 var(--radius) var(--radius) 0;
  }
</style>
