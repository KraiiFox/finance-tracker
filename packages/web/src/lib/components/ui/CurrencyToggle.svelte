<script lang="ts">
  import { onMount } from 'svelte';
  import { autoConvert, activeTargetCurrency, exchangeRates } from '$lib/stores/currency';
  import { settings, toasts } from '$lib/stores';

  let showDropdown = $state(false);

  const currencies = [
    { code: 'USD', name: 'US Dollar ($)' },
    { code: 'EUR', name: 'Euro (€)' },
    { code: 'GBP', name: 'British Pound (£)' },
    { code: 'JPY', name: 'Japanese Yen (¥)' },
    { code: 'CAD', name: 'Canadian Dollar (C$)' },
    { code: 'AUD', name: 'Australian Dollar (A$)' },
    { code: 'CHF', name: 'Swiss Franc (CHF)' },
    { code: 'CNY', name: 'Chinese Yuan (¥)' },
    { code: 'SGD', name: 'Singapore Dollar (S$)' },
    { code: 'INR', name: 'Indian Rupee (₹)' },
    { code: 'BRL', name: 'Brazilian Real (R$)' },
    { code: 'MXN', name: 'Mexican Peso (Mex$)' },
    { code: 'KRW', name: 'South Korean Won (₩)' },
  ];

  onMount(() => {
    exchangeRates.fetchLiveRates();
  });

  function selectCurrency(code: string) {
    activeTargetCurrency.set(code);
    showDropdown = false;
    toasts.success(`Target currency updated to ${code}`);
  }
</script>

<div class="currency-toggle-root">
  <!-- Auto-Convert Main Button -->
  <button
    type="button"
    class="currency-btn"
    class:is-active={$autoConvert}
    onclick={() => autoConvert.toggle()}
    title={$autoConvert ? `Auto-converting all values to ${$activeTargetCurrency}. Click to view native currencies.` : 'Click to enable automatic currency conversion.'}
  >
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="convert-icon">
      <path d="M7 16V4M7 4L3 8M7 4L11 8M17 8V20M17 20L21 16M17 20L13 16"/>
    </svg>
    <span class="btn-label font-medium">Auto-Convert:</span>
    <span class="status-pill" class:on={$autoConvert}>
      {$autoConvert ? 'ON' : 'OFF'}
    </span>
  </button>

  <!-- Target Currency Selector Pill -->
  {#if $autoConvert}
    <div class="dropdown-wrapper">
      <button
        type="button"
        class="target-curr-btn"
        onclick={() => showDropdown = !showDropdown}
        title="Change target preferred currency"
      >
        <span class="font-mono font-bold text-accent">{$activeTargetCurrency}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="chevron"><path d="M6 9l6 6 6-6"/></svg>
      </button>

      {#if showDropdown}
        <div class="curr-menu animate-scale-in">
          <div class="menu-header">
            <span class="text-xs font-semibold text-muted">Preferred Target Currency</span>
          </div>
          <div class="menu-list">
            {#each currencies as c}
              <button
                type="button"
                class="menu-item"
                class:selected={$activeTargetCurrency === c.code}
                onclick={() => selectCurrency(c.code)}
              >
                <span class="font-mono font-bold">{c.code}</span>
                <span class="text-muted text-xs truncate">{c.name}</span>
                {#if $activeTargetCurrency === c.code}
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="ml-auto text-accent"><polyline points="20 6 9 17 4 12"/></svg>
                {/if}
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <!-- Live Rate Pulse Dot -->
  {#if $exchangeRates.lastUpdated}
    <span class="rates-dot" title="Live exchange rates active (Updated {$exchangeRates.lastUpdated})"></span>
  {/if}
</div>

<style>
  .currency-toggle-root {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .currency-btn {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border-radius: var(--radius-full);
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    color: var(--color-text-secondary);
    font-size: 0.786rem;
    transition: var(--transition);
    cursor: pointer;
  }

  .currency-btn:hover {
    background: var(--color-bg-hover);
    border-color: var(--color-border-strong);
    color: var(--color-text-primary);
  }

  .currency-btn.is-active {
    border-color: color-mix(in srgb, var(--color-accent) 35%, transparent);
    background: var(--color-accent-subtle);
    color: var(--color-text-primary);
  }

  .convert-icon {
    color: var(--color-accent);
  }

  .status-pill {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--color-bg-card);
    color: var(--color-text-muted);
  }

  .status-pill.on {
    background: var(--color-accent);
    color: #FFF;
  }

  .dropdown-wrapper {
    position: relative;
  }

  .target-curr-btn {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 5px 9px;
    border-radius: var(--radius-full);
    background: var(--color-bg-elevated);
    border: 1px solid var(--color-border);
    font-size: 0.786rem;
    cursor: pointer;
    transition: var(--transition);
  }

  .target-curr-btn:hover {
    border-color: var(--color-accent);
  }

  .chevron {
    color: var(--color-text-muted);
  }

  .curr-menu {
    position: absolute;
    top: 100%;
    right: 0;
    margin-top: 6px;
    width: 210px;
    background: var(--color-bg-card);
    border: 1px solid var(--color-border-strong);
    border-radius: var(--radius);
    box-shadow: var(--shadow-lg);
    z-index: 120;
    overflow: hidden;
  }

  .menu-header {
    padding: 8px 12px;
    border-bottom: 1px solid var(--color-border);
  }

  .menu-list {
    max-height: 220px;
    overflow-y: auto;
    padding: 4px;
  }

  .menu-item {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 6px 10px;
    border-radius: var(--radius-sm);
    font-size: 0.8rem;
    color: var(--color-text-primary);
    text-align: left;
    transition: background 100ms ease;
  }

  .menu-item:hover {
    background: var(--color-bg-hover);
  }

  .menu-item.selected {
    background: var(--color-accent-subtle);
  }

  .rates-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-income);
    box-shadow: 0 0 6px var(--color-income);
    flex-shrink: 0;
  }
</style>
