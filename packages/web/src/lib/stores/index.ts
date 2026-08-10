import { writable, derived, get } from 'svelte/store';
import type { User, Settings, AnalyticsSummary, Transaction, RecurringBill, Budget, Category, Insight } from '$lib/api/client';

// Auth store
function createAuthStore() {
  let initialUser: User | null = null;
  let initialToken: string | null = null;

  if (typeof window !== 'undefined') {
    try {
      const savedUser = localStorage.getItem('ft_user');
      const savedToken = localStorage.getItem('ft_token');
      if (savedUser && savedToken) {
        initialUser = JSON.parse(savedUser);
        initialToken = savedToken;
      }
    } catch {}
  }

  const { subscribe, set, update } = writable<{
    user: User | null;
    token: string | null;
    loading: boolean;
  }>({ user: initialUser, token: initialToken, loading: false });

  return {
    subscribe,
    setUser: (user: User | null, token: string | null) => {
      if (typeof window !== 'undefined') {
        if (user && token) {
          localStorage.setItem('ft_user', JSON.stringify(user));
          localStorage.setItem('ft_token', token);
        } else {
          localStorage.removeItem('ft_user');
          localStorage.removeItem('ft_token');
        }
      }
      set({ user, token, loading: false });
    },
    setLoading: (loading: boolean) => update(s => ({ ...s, loading })),
    logout: () => {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('ft_user');
        localStorage.removeItem('ft_token');
      }
      set({ user: null, token: null, loading: false });
    },
  };
}

export const auth = createAuthStore();
export const isAuthenticated = derived(auth, $auth => !!$auth.user);

// Toast notifications
export interface Toast {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  message?: string;
  duration?: number;
}

function createToastStore() {
  const { subscribe, update } = writable<Toast[]>([]);

  function add(toast: Omit<Toast, 'id'>) {
    const id = Math.random().toString(36).slice(2);
    update(toasts => [...toasts, { ...toast, id }]);
    setTimeout(() => remove(id), toast.duration ?? 4000);
    return id;
  }

  function remove(id: string) {
    update(toasts => toasts.filter(t => t.id !== id));
  }

  return {
    subscribe,
    success: (title: string, message?: string) => add({ type: 'success', title, message }),
    error: (title: string, message?: string) => add({ type: 'error', title, message, duration: 6000 }),
    info: (title: string, message?: string) => add({ type: 'info', title, message }),
    warning: (title: string, message?: string) => add({ type: 'warning', title, message }),
    remove,
  };
}

export const toasts = createToastStore();

// Modal store
interface ModalState {
  open: boolean;
  component: unknown;
  props: Record<string, unknown>;
}

function createModalStore() {
  const { subscribe, set, update } = writable<ModalState>({
    open: false,
    component: null,
    props: {},
  });

  return {
    subscribe,
    open: (component: unknown, props: Record<string, unknown> = {}) =>
      set({ open: true, component, props }),
    close: () => update(s => ({ ...s, open: false })),
  };
}

export const modal = createModalStore();

// Settings store
export const settings = writable<Settings | null>(null);

// Data stores (cached)
export const summary = writable<AnalyticsSummary | null>(null);
export const transactions = writable<Transaction[]>([]);
export const bills = writable<RecurringBill[]>([]);
export const budgets = writable<Budget[]>([]);
export const categories = writable<Category[]>([]);
export const insights = writable<Insight[]>([]);

// UI state
export const sidebarOpen = writable(typeof window !== 'undefined' ? window.innerWidth > 768 : true);
export const commandPaletteOpen = writable(false);
export const selectedPeriod = writable<'weekly' | 'monthly' | 'quarterly' | 'yearly'>('monthly');

// Re-export currency store & utilities
export * from './currency';
import { autoConvert, activeTargetCurrency, convertCurrency } from './currency';

// Auto-sync activeTargetCurrency when settings are updated
settings.subscribe($s => {
  if ($s?.currency) {
    activeTargetCurrency.set($s.currency);
  }
});

// Format currency based on settings with auto-conversion support
export const currency = derived(settings, $s => $s?.currency ?? 'USD');
export const locale = derived(settings, $s => $s?.locale ?? 'en-US');

export function formatCurrency(amount: number, curr?: string, loc?: string): string {
  const isAuto = get(autoConvert);
  const targetCurr = get(activeTargetCurrency) || get(currency) || 'USD';
  const nativeCurr = curr || targetCurr;
  const l = loc ?? get(locale);

  let finalAmount = Number.isNaN(amount) || amount == null ? 0 : amount;
  let finalCurr = nativeCurr;

  if (isAuto && nativeCurr && nativeCurr !== targetCurr) {
    const converted = convertCurrency(amount, nativeCurr, targetCurr);
    if (converted != null) {
      finalAmount = converted;
      finalCurr = targetCurr;
    }
  }

  try {
    return new Intl.NumberFormat(l, { style: 'currency', currency: finalCurr, minimumFractionDigits: 2 }).format(finalAmount);
  } catch {
    const num = new Intl.NumberFormat(l, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(finalAmount);
    return `${finalCurr} ${num}`;
  }
}

export function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString(get(locale), {
    year: 'numeric', month: 'short', day: 'numeric',
  });
}

export function formatRelativeDate(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
  return formatDate(dateStr);
}
