import { writable, get } from 'svelte/store';

// Comprehensive static fallback exchange rates (Base: USD = 1.0)
const FALLBACK_RATES: Record<string, number> = {
  USD: 1.0,
  EUR: 0.922,
  GBP: 0.788,
  JPY: 154.50,
  CAD: 1.365,
  AUD: 1.520,
  CHF: 0.902,
  CNY: 7.235,
  CNH: 7.240,
  HKD: 7.820,
  SGD: 1.348,
  INR: 83.52,
  BRL: 5.450,
  MXN: 18.25,
  KRW: 1378.0,
  SEK: 10.62,
  NZD: 1.645,
  TRY: 32.80,
  AED: 3.673,
};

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

// Exchange Rates Store
export interface RatesState {
  base: string;
  rates: Record<string, number>;
  lastUpdated: string | null;
  loading: boolean;
  error: string | null;
}

function createExchangeRatesStore() {
  let initialRates = { ...FALLBACK_RATES };
  let lastUpdated: string | null = null;

  if (typeof window !== 'undefined') {
    try {
      const cached = localStorage.getItem('ft_rates_cache');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.rates && parsed.timestamp) {
          if (Date.now() - parsed.timestamp < 4 * 3600 * 1000) {
            initialRates = { ...FALLBACK_RATES, ...parsed.rates };
            lastUpdated = new Date(parsed.timestamp).toLocaleTimeString();
          }
        }
      }
    } catch {}
  }

  const { subscribe, set, update } = writable<RatesState>({
    base: 'USD',
    rates: initialRates,
    lastUpdated,
    loading: false,
    error: null,
  });

  async function fetchLiveRates() {
    update(s => ({ ...s, loading: true, error: null }));
    try {
      const res = await fetch('https://open.er-api.com/v6/latest/USD');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.rates) {
        const mergedRates = { ...FALLBACK_RATES, ...data.rates };
        const now = Date.now();
        if (typeof window !== 'undefined') {
          localStorage.setItem('ft_rates_cache', JSON.stringify({
            rates: mergedRates,
            timestamp: now,
          }));
        }
        set({
          base: 'USD',
          rates: mergedRates,
          lastUpdated: new Date(now).toLocaleTimeString(),
          loading: false,
          error: null,
        });
        return;
      }
    } catch (err: unknown) {
      console.warn('Live exchange rates fetch failed, using fallback matrix:', err);
      update(s => ({
        ...s,
        loading: false,
        error: err instanceof Error ? err.message : 'Fetch failed',
      }));
    }
  }

  return {
    subscribe,
    fetchLiveRates,
  };
}

export const exchangeRates = createExchangeRatesStore();

// Helper: Compute conversion rate from any currency to any currency
export function getRate(fromCurrency: string = 'USD', toCurrency: string = 'USD'): number {
  const rates = get(exchangeRates).rates;
  const fromUpper = (fromCurrency || 'USD').toUpperCase();
  const toUpper = (toCurrency || 'USD').toUpperCase();

  if (fromUpper === toUpper) return 1.0;

  const rateFromUSD = rates[fromUpper] ?? FALLBACK_RATES[fromUpper] ?? 1.0;
  const rateToUSD = rates[toUpper] ?? FALLBACK_RATES[toUpper] ?? 1.0;

  return rateToUSD / rateFromUSD;
}

// Helper: Convert amount from native currency to target currency
export function convertCurrency(amount: number, fromCurrency: string = 'USD', toCurrency: string = 'USD'): number {
  const rate = getRate(fromCurrency, toCurrency);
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
  rate: number;
} {
  const isAutoEnabled = forceAutoConvert ?? get(autoConvert);
  const targetCurr = overrideTarget ?? get(activeTargetCurrency) ?? 'USD';

  const fromUpper = (nativeCurrency || 'USD').toUpperCase();
  const toUpper = (targetCurr || 'USD').toUpperCase();

  const nativeFormatted = formatRawCurrency(amount, fromUpper, userLocale);

  if (isAutoEnabled && fromUpper !== toUpper) {
    const rate = getRate(fromUpper, toUpper);
    const convertedVal = amount * rate;
    const formatted = formatRawCurrency(convertedVal, toUpper, userLocale);
    return {
      amount: convertedVal,
      currency: toUpper,
      formatted,
      isConverted: true,
      nativeFormatted,
      rate,
    };
  }

  return {
    amount,
    currency: fromUpper,
    formatted: nativeFormatted,
    isConverted: false,
    nativeFormatted,
    rate: 1.0,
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
