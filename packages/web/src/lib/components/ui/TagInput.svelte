<script lang="ts">
  let {
    tags = $bindable<string[]>([]),
    placeholder = 'Add tag...',
    id = '',
    onchange,
  } = $props<{ tags: string[]; placeholder?: string; id?: string; onchange?: (tags: string[]) => void }>();

  function setTags(v: string[]) {
    tags = v;
    onchange?.(v);
  }

  let inputValue = $state('');
  let inputEl: HTMLInputElement;
  let focused = $state(false);

  function addTag(raw: string) {
    const trimmed = raw.trim().replace(/^#/, '');
    if (!trimmed || tags.includes(trimmed)) {
      inputValue = '';
      return;
    }
    setTags([...tags, trimmed]);
    inputValue = '';
  }

  function removeTag(index: number) {
    setTags(tags.filter((_: string, i: number) => i !== index));
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
      e.preventDefault();
      addTag(inputValue);
    } else if (e.key === 'Backspace' && inputValue === '' && tags.length > 0) {
      setTags(tags.slice(0, -1));
    }
  }

  function onBlur() {
    focused = false;
    if (inputValue.trim()) addTag(inputValue);
  }

  function onPaste(e: ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData?.getData('text') ?? '';
    const parts = pasted.split(/[,\n]+/).map((s: string) => s.trim()).filter(Boolean);
    if (parts.length > 1) {
      parts.forEach(addTag);
    } else {
      inputValue = pasted.trim();
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="tag-input-container"
  class:focused
  onclick={() => { inputEl?.focus(); }}
>
  {#each tags as tag, i}
    <span class="chip">
      <span class="chip-text">{tag}</span>
      <button
        type="button"
        class="chip-remove"
        onclick={(e) => { e.stopPropagation(); removeTag(i); }}
        tabindex="-1"
        aria-label="Remove {tag}"
      >
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </span>
  {/each}

  <input
    bind:this={inputEl}
    bind:value={inputValue}
    {id}
    type="text"
    class="chip-input"
    {placeholder}
    onkeydown={onKeydown}
    onfocus={() => focused = true}
    onblur={onBlur}
    onpaste={onPaste}
    autocomplete="off"
    spellcheck="false"
  />
</div>

<style>
  .tag-input-container {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border);
    border-radius: 14px;
    cursor: text;
    min-height: 42px;
    box-shadow: var(--shadow-xs);
    transition: border-color var(--transition), box-shadow var(--transition);
  }

  .tag-input-container.focused {
    border-color: var(--color-accent);
    box-shadow: var(--ring);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px 3px 10px;
    background: var(--color-accent-subtle);
    border: 0;
    border-radius: 100px;
    font-size: 0.821rem;
    font-weight: 700;
    color: var(--color-accent);
    white-space: nowrap;
    animation: chipIn 0.3s var(--ease-spring);
  }

  @keyframes chipIn {
    from { opacity: 0; transform: scale(0.8); }
    to   { opacity: 1; transform: scale(1); }
  }

  .chip-text { line-height: 1.4; }

  .chip-remove {
    display: flex;
    align-items: center;
    justify-content: center;
    background: none;
    border: none;
    padding: 0;
    cursor: pointer;
    color: var(--color-accent);
    opacity: 0.6;
    border-radius: 50%;
    transition: opacity var(--transition), background var(--transition);
    line-height: 1;
  }

  .chip-remove:hover {
    opacity: 1;
    background: color-mix(in srgb, var(--color-accent) 20%, transparent);
  }

  .chip-input {
    flex: 1;
    min-width: 80px;
    border: none;
    outline: none;
    background: transparent;
    font-family: inherit;
    font-size: 0.929rem;
    color: var(--color-text-primary);
    padding: 0;
    line-height: 1.5;
  }

  .chip-input::placeholder {
    color: var(--color-text-muted);
  }
</style>
