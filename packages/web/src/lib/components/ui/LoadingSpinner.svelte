<script lang="ts">
  let { size = 20, color = 'var(--color-accent)' } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke={color}
  stroke-width="2.5"
  stroke-linecap="round"
  style="animation: spin 0.8s linear infinite;"
>
  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
</svg>

<style>
  @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
</style>
