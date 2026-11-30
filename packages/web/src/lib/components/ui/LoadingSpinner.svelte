<script lang="ts">
  let { size = 20, color = 'var(--color-accent)', label }: { size?: number; color?: string; label?: string } = $props();
</script>

<div class="loading-spinner-wrapper">
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    style:stroke={color}
    stroke-width="2.5"
    stroke-linecap="round"
    style:animation="spin 0.8s linear infinite"
  >
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
  {#if label}
    <span class="loading-spinner-label">{label}</span>
  {/if}
</div>

<style>
  .loading-spinner-wrapper {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }
  .loading-spinner-label {
    font-size: 0.886rem;
    color: var(--color-text-muted);
  }
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
</style>

