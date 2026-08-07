import { writable, get } from 'svelte/store';

// Real-time exchange rates are fetched from a live source (open.er-api.com) on
// app load. NO synthetic/fallback rates are ever used — if a live rate is
// unavailable for a currency pair, conversion is skipped (the true native
// amount is shown) rather than fabricating a value. The localStorage cache is
// only a snapshot of previously-fetched real rates and is refreshed when stale.

// Exchange Rates Store
export interface RatesState {
  base: string;
  rates: Record<string, number>;
  lastUpdated: string | null;
  loading: boolean;
  error: string | null;
}

const CACHE_KEY = 'ft_rates_cache';
const CACHE_TTL = 4 * 3600 * 1000;

function readCachedRates(): { rates: Record<string, number>; lastUpdated: string | null } {
  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.rates && parsed.timestamp && Date.now() - parsed.timestamp < CACHE_TTL) {
          return {
            rates: parsed.rates,
            lastUpdated: new Date(parsed.timestamp).toLocaleTimeString(),
          };
        }
      }
    } catch {}
  }
  return { rates: {}, lastUpdated: null };
}

function createExchangeRatesStore() {
  const initial = readCachedRates();
  const { subscribe, set, update } = writable<RatesState>({
    base: 'USD',
    rates: initial.rates,
    lastUpdated: initial.lastUpdated,
    loading: false,
    error: null,
  });

  async function fetchLiveRates(): Promise<boolean> {
    update(s => ({ ...s, loading: true, error: null }));
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { rates?: Record<string, number> };
      if (!data?.rates) throw new Error('Rate API returned no rates');
      const now = Date.now();
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ rates: data.rates, timestamp: now }));
        } catch {}
      }
      set({
        base: 'USD',
        rates: data.rates,
        lastUpdated: new Date(now).toLocaleTimeString(),
        loading: false,
        error: null,
      });
      return true;
    } catch (err: unknown) {
      update(s => ({
        ...s,
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to fetch exchange rates',
      }));
      return false;
    }
  }

  return { subscribe, fetchLiveRates };
}

export const exchangeRates = createExchangeRatesStore();

// Kick off a live-rate fetch on the client as soon as the store is loaded, so
// real rates are (re)loaded without waiting for a UI component to trigger it.
if (typeof window !== 'undefined') {
  exchangeRates.fetchLiveRates();
}

// Helper: Compute conversion rate from any currency to any currency.
// Returns null when a live rate for either currency is unavailable. Never 1.0.
export function getRate(fromCurrency: string = 'USD', toCurrency: string = 'USD'): number | null {
  const fromUpper = (fromCurrency || 'USD').toUpperCase();
  const toUpper = (toCurrency || 'USD').toUpperCase();

  if (fromUpper === toUpper) return 1;

  const rates = get(exchangeRates).rates;
  const rateFromUSD = rates[fromUpper];
  const rateToUSD = rates[toUpper];

  if (rateFromUSD == null || rateToUSD == null) return null;
  return rateToUSD / rateFromUSD;
}

// Helper: Convert amount from source currency to target currency.
// Returns null when no live rate is available (nothing is invented).
export function convertCurrency(amount: number, fromCurrency: string = 'USD', toCurrency: string = 'USD'): number | null {
  const rate = getRate(fromCurrency, toCurrency);
  if (rate == null) return null;
  return amount * rate;
}

// Helper: Format amount with optional auto-conversion
export function formatAmountWithConversion(
  amount: number,
  nativeCurrency: string = 'USD',
  overrideTarget?: string,
  forceAutoConvert?: boolean,
  userLocale: string = 'en-US'
): {
  amount: number;
  currency: string;
  formatted: string;
  isConverted: boolean;
  nativeFormatted: string;
  rate: number | null;
  rateAvailable: boolean;
} {
  const isAutoEnabled = forceAutoConvert ?? get(autoConvert);
  const targetCurr = overrideTarget ?? get(activeTargetCurrency) ?? 'USD';

  const fromUpper = (nativeCurrency || 'USD').toUpperCase();
  const toUpper = (targetCurr || 'USD').toUpperCase();

  const nativeFormatted = formatRawCurrency(amount, fromUpper, userLocale);

  if (isAutoEnabled && fromUpper !== toUpper) {
    const rate = getRate(fromUpper, toUpper);
    if (rate != null) {
      const convertedVal = amount * rate;
      return {
        amount: convertedVal,
        currency: toUpper,
        formatted: formatRawCurrency(convertedVal, toUpper, userLocale),
        isConverted: true,
        nativeFormatted,
        rate,
        rateAvailable: true,
      };
    }
    // No live rate for this pair -> fall back to showing the true native amount.
    return {
      amount,
      currency: fromUpper,
      formatted: nativeFormatted,
      isConverted: false,
      nativeFormatted,
      rate: null,
      rateAvailable: false,
    };
  }

  return {
    amount,
    currency: fromUpper,
    formatted: nativeFormatted,
    isConverted: false,
    nativeFormatted,
    rate: 1.0,
    rateAvailable: true,
  };
}

function formatRawCurrency(val: number, curr: string, loc: string): string {
  try {
    return new Intl.NumberFormat(loc, { style: 'currency', currency: curr, minimumFractionDigits: 2 }).format(val);
  } catch {
    const num = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val);
    return `${curr} ${num}`;
  }
}

// Auto-conversion toggle state (Persisted in localStorage)
function createAutoConvertStore() {
  let initial = true;
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('ft_auto_convert');
      if (saved !== null) {
        initial = saved === 'true';
      }
    } catch {}
  }
  const { subscribe, set, update } = writable<boolean>(initial);

  return {
    subscribe,
    toggle: () => update(val => {
      const next = !val;
      if (typeof window !== 'undefined') {
        localStorage.setItem('ft_auto_convert', String(next));
      }
      return next;
    }),
    set: (val: boolean) => {
      if (typeof window !== 'undefined') {
        localStorage.setItem('ft_auto_convert', String(val));
      }
      set(val);
    }
  };
}

export const autoConvert = createAutoConvertStore();

// Target Currency Store (Uses user's preferred currency from settings or defaults to USD)
export const activeTargetCurrency = writable<string>('USD');