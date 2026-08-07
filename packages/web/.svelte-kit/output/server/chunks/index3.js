import { w as writable, g as get, d as derived } from "./index2.js";
const FALLBACK_RATES = {
  USD: 1,
  EUR: 0.922,
  GBP: 0.788,
  JPY: 154.5,
  CAD: 1.365,
  AUD: 1.52,
  CHF: 0.902,
  CNY: 7.235,
  CNH: 7.24,
  HKD: 7.82,
  SGD: 1.348,
  INR: 83.52,
  BRL: 5.45,
  MXN: 18.25,
  KRW: 1378,
  SEK: 10.62,
  NZD: 1.645,
  TRY: 32.8,
  AED: 3.673
};
function createAutoConvertStore() {
  let initial = true;
  if (typeof window !== "undefined") {
    try {
      const saved = localStorage.getItem("ft_auto_convert");
      if (saved !== null) {
        initial = saved === "true";
      }
    } catch {
    }
  }
  const { subscribe, set, update } = writable(initial);
  return {
    subscribe,
    toggle: () => update((val) => {
      const next = !val;
      if (typeof window !== "undefined") {
        localStorage.setItem("ft_auto_convert", String(next));
      }
      return next;
    }),
    set: (val) => {
      if (typeof window !== "undefined") {
        localStorage.setItem("ft_auto_convert", String(val));
      }
      set(val);
    }
  };
}
const autoConvert = createAutoConvertStore();
const activeTargetCurrency = writable("USD");
function createExchangeRatesStore() {
  let initialRates = { ...FALLBACK_RATES };
  let lastUpdated = null;
  if (typeof window !== "undefined") {
    try {
      const cached = localStorage.getItem("ft_rates_cache");
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed.rates && parsed.timestamp) {
          if (Date.now() - parsed.timestamp < 4 * 3600 * 1e3) {
            initialRates = { ...FALLBACK_RATES, ...parsed.rates };
            lastUpdated = new Date(parsed.timestamp).toLocaleTimeString();
          }
        }
      }
    } catch {
    }
  }
  const { subscribe, set, update } = writable({
    base: "USD",
    rates: initialRates,
    lastUpdated,
    loading: false,
    error: null
  });
  async function fetchLiveRates() {
    update((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await fetch("https://open.er-api.com/v6/latest/USD");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.rates) {
        const mergedRates = { ...FALLBACK_RATES, ...data.rates };
        const now = Date.now();
        if (typeof window !== "undefined") {
          localStorage.setItem("ft_rates_cache", JSON.stringify({
            rates: mergedRates,
            timestamp: now
          }));
        }
        set({
          base: "USD",
          rates: mergedRates,
          lastUpdated: new Date(now).toLocaleTimeString(),
          loading: false,
          error: null
        });
        return;
      }
    } catch (err) {
      console.warn("Live exchange rates fetch failed, using fallback matrix:", err);
      update((s) => ({
        ...s,
        loading: false,
        error: err instanceof Error ? err.message : "Fetch failed"
      }));
    }
  }
  return {
    subscribe,
    fetchLiveRates
  };
}
const exchangeRates = createExchangeRatesStore();
function getRate(fromCurrency = "USD", toCurrency = "USD") {
  const rates = get(exchangeRates).rates;
  const fromUpper = (fromCurrency || "USD").toUpperCase();
  const toUpper = (toCurrency || "USD").toUpperCase();
  if (fromUpper === toUpper) return 1;
  const rateFromUSD = rates[fromUpper] ?? FALLBACK_RATES[fromUpper] ?? 1;
  const rateToUSD = rates[toUpper] ?? FALLBACK_RATES[toUpper] ?? 1;
  return rateToUSD / rateFromUSD;
}
function convertCurrency(amount, fromCurrency = "USD", toCurrency = "USD") {
  const rate = getRate(fromCurrency, toCurrency);
  return amount * rate;
}
function formatAmountWithConversion(amount, nativeCurrency = "USD", overrideTarget, forceAutoConvert, userLocale = "en-US") {
  const isAutoEnabled = get(autoConvert);
  const targetCurr = get(activeTargetCurrency) ?? "USD";
  const fromUpper = (nativeCurrency || "USD").toUpperCase();
  const toUpper = (targetCurr || "USD").toUpperCase();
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
      rate
    };
  }
  return {
    amount,
    currency: fromUpper,
    formatted: nativeFormatted,
    isConverted: false,
    nativeFormatted,
    rate: 1
  };
}
function formatRawCurrency(val, curr, loc) {
  try {
    return new Intl.NumberFormat(loc, { style: "currency", currency: curr, minimumFractionDigits: 2 }).format(val);
  } catch {
    const num = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val);
    return `${curr} ${num}`;
  }
}
function createAuthStore() {
  let initialUser = null;
  let initialToken = null;
  if (typeof window !== "undefined") {
    try {
      const savedUser = localStorage.getItem("ft_user");
      const savedToken = localStorage.getItem("ft_token");
      if (savedUser && savedToken) {
        initialUser = JSON.parse(savedUser);
        initialToken = savedToken;
      }
    } catch {
    }
  }
  const { subscribe, set, update } = writable({ user: initialUser, token: initialToken, loading: false });
  return {
    subscribe,
    setUser: (user, token) => {
      if (typeof window !== "undefined") {
        if (user && token) {
          localStorage.setItem("ft_user", JSON.stringify(user));
          localStorage.setItem("ft_token", token);
        } else {
          localStorage.removeItem("ft_user");
          localStorage.removeItem("ft_token");
        }
      }
      set({ user, token, loading: false });
    },
    setLoading: (loading) => update((s) => ({ ...s, loading })),
    logout: () => {
      if (typeof window !== "undefined") {
        localStorage.removeItem("ft_user");
        localStorage.removeItem("ft_token");
      }
      set({ user: null, token: null, loading: false });
    }
  };
}
const auth = createAuthStore();
derived(auth, ($auth) => !!$auth.user);
function createToastStore() {
  const { subscribe, update } = writable([]);
  function add(toast) {
    const id = Math.random().toString(36).slice(2);
    update((toasts2) => [...toasts2, { ...toast, id }]);
    setTimeout(() => remove(id), toast.duration ?? 4e3);
    return id;
  }
  function remove(id) {
    update((toasts2) => toasts2.filter((t) => t.id !== id));
  }
  return {
    subscribe,
    success: (title, message) => add({ type: "success", title, message }),
    error: (title, message) => add({ type: "error", title, message, duration: 6e3 }),
    info: (title, message) => add({ type: "info", title, message }),
    warning: (title, message) => add({ type: "warning", title, message }),
    remove
  };
}
const toasts = createToastStore();
function createModalStore() {
  const { subscribe, set, update } = writable({
    open: false,
    component: null,
    props: {}
  });
  return {
    subscribe,
    open: (component, props = {}) => set({ open: true, component, props }),
    close: () => update((s) => ({ ...s, open: false }))
  };
}
createModalStore();
const settings = writable(null);
const sidebarOpen = writable(true);
const selectedPeriod = writable("monthly");
settings.subscribe(($s) => {
  if ($s?.currency) {
    activeTargetCurrency.set($s.currency);
  }
});
const currency = derived(settings, ($s) => $s?.currency ?? "USD");
const locale = derived(settings, ($s) => $s?.locale ?? "en-US");
function formatCurrency(amount, curr, loc) {
  const isAuto = get(autoConvert);
  const targetCurr = get(activeTargetCurrency) || get(currency) || "USD";
  const nativeCurr = curr || targetCurr;
  const l = get(locale);
  let finalAmount = amount;
  let finalCurr = nativeCurr;
  if (isAuto && nativeCurr && nativeCurr !== targetCurr) {
    finalAmount = convertCurrency(amount, nativeCurr, targetCurr);
    finalCurr = targetCurr;
  }
  try {
    return new Intl.NumberFormat(l, { style: "currency", currency: finalCurr, minimumFractionDigits: 2 }).format(finalAmount);
  } catch {
    const num = new Intl.NumberFormat(l, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(finalAmount);
    return `${finalCurr} ${num}`;
  }
}
export {
  auth as a,
  autoConvert as b,
  activeTargetCurrency as c,
  settings as d,
  selectedPeriod as e,
  formatCurrency as f,
  exchangeRates as g,
  formatAmountWithConversion as h,
  sidebarOpen as s,
  toasts as t
};
