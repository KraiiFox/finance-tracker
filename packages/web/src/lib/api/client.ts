const API_BASE = '/api';

// The access token is kept in memory only — never in localStorage, where any
// injected script could read it. After a reload it is restored from the
// httpOnly refresh-token cookie via /auth/refresh.
let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

// Clean up tokens persisted by older versions of the app.
if (typeof window !== 'undefined') {
  try { localStorage.removeItem('ft_token'); } catch {}
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function refreshAccessToken(): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) {
      setAccessToken(null);
      return null;
    }
    const data = await res.json();
    setAccessToken(data.accessToken);
    return accessToken;
  } catch {
    setAccessToken(null);
    return null;
  }
}

async function request<T>(
  method: string,
  path: string,
  body?: unknown,
  opts?: { skipAuth?: boolean; isFormData?: boolean }
): Promise<T> {
  const headers: Record<string, string> = {};

  if (!opts?.isFormData && body !== undefined) headers['Content-Type'] = 'application/json';
  if (!opts?.skipAuth && accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

  let res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });

  // Token expired — try refresh once
  if (res.status === 401 && !opts?.skipAuth) {
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => { refreshPromise = null; });
    }
    const newToken = await refreshPromise;
    if (newToken) {
      headers['Authorization'] = `Bearer ${newToken}`;
      res = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        credentials: 'include',
        body: body ? JSON.stringify(body) : undefined,
      });
    } else {
      // Redirect to login via SPA router
      if (typeof window !== 'undefined') {
        import('$app/navigation').then(({ goto }) => goto('/login')).catch(() => {
          window.location.href = '/login';
        });
      }
      throw new Error('Session expired');
    }
  }

  if (res.status === 204) return undefined as T;

  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));

  if (!res.ok) {
    throw new Error(data.error ?? data.message ?? `HTTP ${res.status}`);
  }

  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),

  // Auth
  auth: {
    login: (username: string, password: string) =>
      request<{ accessToken: string; user: User }>('POST', '/auth/login', { username, password }, { skipAuth: true }),
    register: (data: { username: string; password: string; displayName?: string; email?: string }) =>
      request<{ accessToken: string; user: User }>('POST', '/auth/register', data, { skipAuth: true }),
    config: () => request<{ allowRegistration: boolean }>('GET', '/auth/config', undefined, { skipAuth: true }),
    logout: () => request<void>('POST', '/auth/logout'),
    refresh: () => request<{ accessToken: string }>('POST', '/auth/refresh', undefined, { skipAuth: true }),
    me: () => request<User>('GET', '/auth/me'),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<void>('PUT', '/auth/change-password', { currentPassword, newPassword }),
    updateProfile: (data: { displayName?: string; email?: string | null }) =>
      request<void>('PUT', '/auth/profile', data),
    resetData: () => request<{ success: boolean; message?: string }>('POST', '/auth/reset-data'),
    deleteAccount: () => request<{ success: boolean }>('POST', '/auth/delete-account'),
  },

  // Transactions
  transactions: {
    list: (params?: TransactionQuery) =>
      request<PaginatedResponse<Transaction>>('GET', `/transactions?${new URLSearchParams(params as Record<string, string>)}`),
    locations: (params: Record<string, string> = {}) =>
      request<LocatedTransactionsResponse>('GET', `/transactions/locations?${new URLSearchParams(params)}`),
    get: (id: string) => request<Transaction>('GET', `/transactions/${id}`),
    /** Turn a quick note ("lunch 12.50 grab") into a draft transaction. Saves nothing. */
    parseText: (text: string) => request<{ draft: DraftTransaction }>('POST', '/transactions/parse-text', { text }),
    create: (data: TransactionInput) => request<Transaction>('POST', '/transactions', data),
    update: (id: string, data: Partial<TransactionInput>) => request<Transaction>('PUT', `/transactions/${id}`, data),
    delete: (id: string) => request<void>('DELETE', `/transactions/${id}`),
  },

  // Bills
  bills: {
    list: () => request<RecurringBill[]>('GET', '/bills'),
    get: (id: string) => request<RecurringBill>('GET', `/bills/${id}`),
    create: (data: BillInput) => request<RecurringBill>('POST', '/bills', data),
    update: (id: string, data: Partial<BillInput>) => request<RecurringBill>('PUT', `/bills/${id}`, data),
    delete: (id: string) => request<void>('DELETE', `/bills/${id}`),
    markPaid: (id: string, paidDate?: string) => request<{ bill: RecurringBill; transactionId: string }>('POST', `/bills/${id}/pay`, { paidDate }),
  },

  // Categories
  categories: {
    list: () => request<Category[]>('GET', '/categories'),
    create: (data: CategoryInput) => request<Category>('POST', '/categories', data),
    update: (id: string, data: Partial<CategoryInput>) => request<Category>('PUT', `/categories/${id}`, data),
    delete: (id: string) => request<void>('DELETE', `/categories/${id}`),
  },

  // Payment Methods
  paymentMethods: {
    list: () => request<PaymentMethod[]>('GET', '/payment-methods'),
    create: (data: PaymentMethodInput) => request<PaymentMethod>('POST', '/payment-methods', data),
    update: (id: string, data: Partial<PaymentMethodInput>) => request<PaymentMethod>('PUT', `/payment-methods/${id}`, data),
    delete: (id: string) => request<void>('DELETE', `/payment-methods/${id}`),
  },

  // Budgets
  budgets: {
    list: () => request<Budget[]>('GET', '/budgets'),
    create: (data: BudgetInput) => request<Budget>('POST', '/budgets', data),
    update: (id: string, data: Partial<BudgetInput>) => request<Budget>('PUT', `/budgets/${id}`, data),
    delete: (id: string) => request<void>('DELETE', `/budgets/${id}`),
  },

  // Analytics
  analytics: {
    summary: (period?: string) => request<AnalyticsSummary>('GET', `/analytics/summary${period ? `?period=${period}` : ''}`),
    spendingByCategory: (params?: { period?: string; type?: string; from?: string; to?: string; paymentMethodId?: string; tag?: string; search?: string }) =>
      request<SpendingByCategoryResponse>('GET', `/analytics/spending-by-category${params ? `?${new URLSearchParams(params as Record<string, string>)}` : ''}`),
    spendingByPaymentMethod: (params?: { period?: string; type?: string; from?: string; to?: string; categoryId?: string; tag?: string; search?: string }) =>
      request<SpendingByPaymentMethodResponse>('GET', `/analytics/spending-by-payment-method${params ? `?${new URLSearchParams(params as Record<string, string>)}` : ''}`),
    trends: (months?: number) => request<TrendData[]>('GET', `/analytics/trends${months ? `?months=${months}` : ''}`),
    insights: () => request<Insight[]>('GET', '/analytics/insights'),
    sankey: (period?: string) => request<SankeyData>('GET', `/analytics/cashflow-sankey${period ? `?period=${period}` : ''}`),
    daily: (from?: string, to?: string) =>
      request<DailyData[]>('GET', `/analytics/daily${from ? `?from=${from}&to=${to}` : ''}`),
    deep: (month?: string) => request<DeepReport>('GET', `/analytics/deep${month ? `?month=${month}` : ''}`),
  },

  // Malaysian income tax (amounts in RM)
  tax: {
    years: () => request<{ year: number; status: 'current' | 'proposed' }[]>('GET', '/tax/years'),
    summary: (year: number) => request<TaxSummary>('GET', `/tax/${year}`),
    addIncome: (data: TaxIncomeInput) => request<{ id: string }>('POST', '/tax/income', data),
    updateIncome: (id: string, data: TaxIncomeInput) => request<{ id: string }>('PUT', `/tax/income/${id}`, data),
    deleteIncome: (id: string) => request<void>('DELETE', `/tax/income/${id}`),
    addClaim: (data: TaxClaimInput) => request<{ id: string }>('POST', '/tax/claims', data),
    updateClaim: (id: string, data: Partial<TaxClaimInput>) => request<{ id: string }>('PUT', `/tax/claims/${id}`, data),
    deleteClaim: (id: string) => request<void>('DELETE', `/tax/claims/${id}`),
  },

  // Receipt files kept as proof
  receipts: {
    forTransaction: (transactionId: string) => request<ReceiptRef[]>('GET', `/receipts?transactionId=${transactionId}`),
    upload: (data: { target: 'transaction' | 'claim' | 'income'; targetId: string; name: string; data: string }) =>
      request<ReceiptRef>('POST', '/receipts', data),
    delete: (id: string) => request<void>('DELETE', `/receipts/${id}`),
    /** The file needs the login token, so it can't be opened with a plain link */
    file: async (id: string): Promise<Blob> => {
      const get = () => fetch(`${API_BASE}/receipts/${id}/file`, { credentials: 'include', headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} });
      let res = await get();
      if (res.status === 401 && (await refreshAccessToken())) res = await get();
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
      return res.blob();
    },
  },

  // AI
  ai: {
    chat: (message: string, conversationId?: string) =>
      request<AiChatResponse>('POST', '/ai/chat', { message, conversationId }),
    chatStream: async (
      message: string,
      conversationId: string | undefined,
      onEvent: (evt: { type: string; data: any }) => void,
      opts: { retry?: boolean; signal?: AbortSignal } = {}
    ) => {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

      const res = await fetch('/api/ai/chat-stream', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ message, conversationId, retry: opts.retry || undefined }),
        signal: opts.signal,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(errData.error || errData.message || `HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Stream reading not supported');

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        let currentEvent = 'message';
        for (const line of lines) {
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const rawData = line.slice(5).trim();
            if (rawData) {
              try {
                const parsed = JSON.parse(rawData);
                onEvent({ type: currentEvent, data: parsed });
              } catch {}
            }
          }
        }
      }
    },
    conversations: () => request<AiConversation[]>('GET', '/ai/conversations'),
    getConversation: (id: string) => request<AiConversationDetail>('GET', `/ai/conversations/${id}`),
    deleteConversation: (id: string) => request<void>('DELETE', `/ai/conversations/${id}`),
    renameConversation: (id: string, title: string) =>
      request<{ id: string; title: string }>('PATCH', `/ai/conversations/${id}`, { title }),
    /** Confirm or cancel a change the assistant proposed */
    resolveAction: (conversationId: string, cardId: string, decision: 'confirm' | 'cancel') =>
      request<{ toolCall: { cardId: string; name: string; args: any; result: any } }>(
        'POST', `/ai/conversations/${conversationId}/actions/${encodeURIComponent(cardId)}`, { decision }),
  },

  // Settings
  settings: {
    get: () => request<Settings>('GET', '/settings'),
    update: (data: Partial<SettingsInput>) => request<Settings>('PUT', '/settings', data),
  },

  // API Keys
  apiKeys: {
    list: () => request<ApiKey[]>('GET', '/api-keys'),
    create: (name: string) => request<ApiKeyCreated>('POST', '/api-keys', { name }),
    delete: (id: string) => request<void>('DELETE', `/api-keys/${id}`),
  },

  // Users (admin only)
  users: {
    list: () => request<User[]>('GET', '/users'),
    create: (data: { username: string; password: string; displayName?: string; email?: string; role?: 'admin' | 'user' }) =>
      request<User>('POST', '/users', data),
    update: (id: string, data: { role?: 'admin' | 'user'; isActive?: boolean; displayName?: string; email?: string | null }) =>
      request<User>('PUT', `/users/${id}`, data),
    resetPassword: (id: string, password: string) => request<{ success: boolean }>('PUT', `/users/${id}/password`, { password }),
    delete: (id: string) => request<void>('DELETE', `/users/${id}`),
    getRegistration: () => request<{ allowRegistration: boolean }>('GET', '/users/registration'),
    setRegistration: (allowRegistration: boolean) =>
      request<{ allowRegistration: boolean }>('PUT', '/users/registration', { allowRegistration }),
  },

  // Webhooks
  webhooks: {
    list: () => request<Webhook[]>('GET', '/webhooks'),
    create: (data: WebhookInput) => request<Webhook>('POST', '/webhooks', data),
    update: (id: string, data: Partial<WebhookInput>) => request<Webhook>('PUT', `/webhooks/${id}`, data),
    delete: (id: string) => request<void>('DELETE', `/webhooks/${id}`),
    test: (id: string) => request<{ success: boolean }>('POST', `/webhooks/${id}/test`),
  },

// Export
  export: {
    csv: (params?: { from?: string; to?: string }) => {
      const url = `/api/export/csv${params ? `?${new URLSearchParams(params as Record<string, string>)}` : ''}`;
      const a = document.createElement('a');
      a.href = url;
      a.download = '';
      return fetch(url, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} })
        .then(r => r.blob())
        .then(blob => {
          const url2 = URL.createObjectURL(blob);
          a.href = url2;
          a.click();
          URL.revokeObjectURL(url2);
        });
    },
    json: (params?: { from?: string; to?: string }) => {
      const url = `/api/export/json${params ? `?${new URLSearchParams(params as Record<string, string>)}` : ''}`;
      return fetch(url, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} })
        .then(r => r.blob())
        .then(blob => {
          const url2 = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url2;
          a.download = 'transactions.json';
          a.click();
          URL.revokeObjectURL(url2);
        });
    },
  },

  // Import
  imports: {
    parse: (data: { format: 'json' | 'csv'; content: string; currency?: string }) =>
      request<ParseImportResponse>('POST', '/import/parse', data),
    commit: (data: { transactions: ImportRow[]; options?: ImportOptions }) =>
      request<ImportCommitResponse>('POST', '/import/commit', data),
    /** Read a receipt photo, PDF or pasted text with the user's AI model. Saves nothing. */
    ai: (data: { kind: 'text'; text: string; name?: string } | { kind: 'image'; mime: string; data: string } | { kind: 'pdf'; data: string; name?: string }) =>
      request<AiImportResponse>('POST', '/import/ai', data),
  },
};

// Types
export interface User {
  id: string;
  username: string;
  displayName: string;
  email?: string | null;
  role?: 'admin' | 'user';
  isActive?: boolean;
  createdAt?: string;
}

export interface Transaction {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  description: string;
  notes?: string | null;
  date: string;
  tags: string[];
  categoryId?: string | null;
  categoryName?: string | null;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  paymentMethodId?: string | null;
  paymentMethodName?: string | null;
  paymentMethodIcon?: string | null;
  paymentMethodColor?: string | null;
  locationName?: string | null;
  locationAddress?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  app?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LocatedTransaction {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  description: string;
  date: string;
  locationName: string | null;
  locationAddress: string | null;
  latitude: number;
  longitude: number;
  categoryId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
  paymentMethodName: string | null;
}

export interface LocatedTransactionsResponse {
  data: LocatedTransaction[];
  totalInRange: number;
  unlocatedCount: number;
}

export interface TransactionInput {
  type: 'income' | 'expense';
  amount: number;
  currency?: string;
  description: string;
  notes?: string;
  date: string;
  categoryId?: string | null;
  paymentMethodId?: string | null;
  tags?: string[];
  locationName?: string | null;
  locationAddress?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  app?: string | null;
}

export interface TransactionQuery {
  page?: string;
  limit?: string;
  type?: string;
  categoryId?: string;
  paymentMethodId?: string;
  from?: string;
  to?: string;
  search?: string;
  minAmount?: string;
  maxAmount?: string;
  tag?: string;
  sortBy?: 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface RecurringBill {
  id: string;
  name: string;
  amount: number;
  currency: string;
  frequency: string;
  nextDueDate: string;
  lastPaidDate?: string | null;
  notes?: string | null;
  isActive: boolean;
  autoLog: boolean;
  categoryId?: string | null;
  categoryName?: string | null;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  paymentMethodId?: string | null;
  paymentMethodName?: string | null;
  paymentMethodIcon?: string | null;
  paymentMethodColor?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BillInput {
  name: string;
  amount: number;
  currency?: string;
  frequency: string;
  nextDueDate: string;
  categoryId?: string | null;
  paymentMethodId?: string | null;
  notes?: string;
  isActive?: boolean;
  autoLog?: boolean;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: 'expense' | 'income' | 'both';
  createdAt: string;
}

export interface CategoryInput {
  name: string;
  icon?: string;
  color?: string;
  type?: 'expense' | 'income' | 'both';
}

export interface PaymentMethod {
  id: string;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  createdAt?: string;
}

export interface PaymentMethodInput {
  name: string;
  icon?: string;
  color?: string;
  isDefault?: boolean;
}

export interface Budget {
  id: string;
  name: string;
  amount: number;
  period: string;
  startDate: string;
  endDate?: string | null;
  isActive: boolean;
  categoryId?: string | null;
  categoryName?: string | null;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  spent?: number;
  remaining?: number;
  percentage?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BudgetInput {
  name: string;
  amount: number;
  period: string;
  startDate: string;
  endDate?: string;
  categoryId?: string | null;
  isActive?: boolean;
}

export interface AnalyticsSummary {
  period: string;
  dateRange?: { start: string; end: string };
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number;
  transactionCount: number;
  upcomingBillsCount?: number;
  upcomingBillsTotal?: number;
  currency: string;
}

export interface DeepInsight {
  id: string;
  tone: 'warn' | 'good' | 'info';
  title: string;
  body: string;
  action?: { label: string; href: string };
}

export interface DeepReport {
  month: string;
  previousMonth: string;
  currency: string;
  isCurrent: boolean;
  fxMissing: string[];
  headline: {
    income: number; spent: number; net: number; savingsRate: number;
    typicalSpend: number; typicalIncome: number; spendVsTypicalPct: number | null;
    dailyAverage: number; transactionCount: number; projected: number;
  };
  insights: DeepInsight[];
  monthly: { ym: string; income: number; expenses: number; net: number; count: number }[];
  categories: {
    id: string | null; name: string; color: string; icon: string | null;
    current: number; previous: number; typical: number; delta: number; deltaPct: number | null;
    share: number; count: number; series: number[];
  }[];
  pace: {
    days: number; dayOfMonth: number; isCurrent: boolean;
    focus: number[]; previous: number[]; typical: number[];
    spentSoFar: number; typicalSoFar: number; typicalTotal: number; projected: number;
  };
  recurring: {
    name: string; category: string | null; color: string | null; amount: number; average: number;
    perYear: number; annualCost: number; occurrences: number; lastDate: string; lastSeenDays: number;
    tracked: boolean; priceChange: number; possiblyCancelled: boolean;
  }[];
  merchants: { name: string; visits: number; total: number; averageTicket: number; lastDate: string; category: string | null; color: string | null; share: number }[];
  heatmap: { date: string; amount: number; count: number; dow: number }[];
  weekdays: { dow: number; average: number }[];
  anomalies: { id: string; date: string; description: string; amount: number; category: string; color: string | null; usual: number; multiple: number }[];
  smallPurchases: { threshold: number; count: number; total: number; previousCount: number; previousTotal: number };
  income: { sources: { name: string; total: number; count: number; months: number; share: number }[]; monthlyAverage: number; stability: number };
  budgets: { id: string; name: string; category: string | null; color: string | null; period: string; monthlyLimit: number; spent: number; projected: number; projectedPct: number }[];
  uncategorized: { count: number; total: number };
}

export interface CategorySpending {
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon?: string | null;
  categoryColor?: string | null;
  total: number;
  count: number;
  percentage: number;
}

export interface SpendingByCategoryResponse {
  data: CategorySpending[];
  total: number;
  currency: string;
}

export interface PaymentMethodSpending {
  paymentMethodId: string | null;
  paymentMethodName: string;
  paymentMethodColor: string;
  paymentMethodIcon: string;
  total: number;
  count: number;
  percentage: number;
}

export interface SpendingByPaymentMethodResponse {
  period: string;
  type: string;
  total: number;
  currency: string;
  data: PaymentMethodSpending[];
}

export interface TrendData {
  month: string;
  label: string;
  income: number;
  expenses: number;
  net: number;
  netSavings: number;
  savingsRate: number;
  currency: string;
}

export interface Insight {
  type: 'warning' | 'positive' | 'info';
  title: string;
  message: string;
  value?: number;
}

export interface SankeyNode {
  name: string;
  category?: string;
}

export interface SankeyLink {
  source: number;
  target: number;
  value: number;
}

export interface SankeyData {
  nodes: SankeyNode[];
  links: SankeyLink[];
  currency: string;
}

export interface DailyData {
  date: string;
  income: number;
  expenses: number;
  net: number;
}

export type TaxAnswers = Record<string, 'yes' | 'no'>;
export type TaxClaimStatus = 'qualifies' | 'needs_info' | 'does_not_qualify';
export interface ReceiptRef { id: string; name: string }

export interface TaxRelief {
  id: string;
  name: string;
  group: string;
  limit: number;
  parent?: string;
  fixed?: boolean;
  perClaim?: boolean;
  fromIncome?: 'epf' | 'socso';
  automatic?: boolean;
  summary: string;
  conditions: { id: string; text: string }[];
  documents: string;
  check?: string;
  claimed: number;
  allowed: number;
  remaining: number | null;
}

export interface TaxIncomeInput {
  year: number;
  month?: number | null;
  employer: string;
  source: 'payslip' | 'ea_form' | 'other';
  gross: number;
  epf: number;
  socso: number;
  pcb: number;
  zakat: number;
  notes?: string | null;
}
export interface TaxIncomeRow extends TaxIncomeInput { id: string; counted: boolean; receipts: ReceiptRef[] }

export interface TaxClaim {
  id: string;
  reliefId: string;
  reliefName: string;
  transactionId: string | null;
  description: string;
  amount: number;
  date: string | null;
  answers: TaxAnswers;
  status: TaxClaimStatus;
  unanswered: string[];
  receipts: ReceiptRef[];
}

export interface TaxClaimInput {
  year: number;
  reliefId: string;
  transactionId?: string | null;
  description?: string;
  amount?: number;
  date?: string | null;
  answers?: TaxAnswers;
  dismissed?: boolean;
}

export interface TaxSuggestion {
  transactionId: string;
  date: string;
  description: string;
  categoryName: string | null;
  /** RM, or null when no exchange rate was available */
  amount: number | null;
  originalAmount: number;
  originalCurrency: string;
  reliefId: string;
  reliefName: string;
}

export interface TaxSummary {
  year: number;
  status: 'current' | 'proposed';
  note: string;
  checkedOn: string;
  sources: { label: string; url: string }[];
  calculation: {
    gross: number; epf: number; socso: number; pcb: number; zakat: number;
    totalRelief: number; chargeable: number; taxBeforeRebate: number; rebate: number; zakatRebate: number;
    tax: number; balance: number; savedByClaims: number;
  };
  reliefs: TaxRelief[];
  income: TaxIncomeRow[];
  claims: TaxClaim[];
  suggestions: TaxSuggestion[];
  dismissed: { id: string; transactionId: string | null; description: string; date: string | null }[];
}

export interface AiChatResponse {
  conversationId: string;
  message: string;
  toolCalls?: any[];
  role: 'assistant';
}

export interface AiConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiConversationDetail {
  id: string;
  title: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string; toolCalls?: any[] }>;
  createdAt: string;
  updatedAt: string;
}

export interface Settings {
  id: string;
  userId: string;
  currency: string;
  locale: string;
  theme: 'dark' | 'light';
  aiProvider?: string | null;
  aiEndpoint?: string | null;
  aiModel?: string | null;
  aiApiKey?: string | null;
  timezone: string;
  firstDayOfWeek: number;
  notificationsEnabled: boolean;
  updatedAt: string;
}

export interface SettingsInput {
  currency?: string;
  locale?: string;
  theme?: 'dark' | 'light';
  aiProvider?: string;
  aiEndpoint?: string;
  aiModel?: string;
  aiApiKey?: string;
  timezone?: string;
  firstDayOfWeek?: number;
  notificationsEnabled?: boolean;
}

export interface ApiKey {
  id: string;
  name: string;
  lastUsedAt?: string | null;
  createdAt: string;
}

export interface ApiKeyCreated {
  id: string;
  name: string;
  key: string;
  createdAt: string;
}

export interface Webhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  secret?: string | null;
  isActive: boolean;
  lastTriggeredAt?: string | null;
  createdAt: string;
}

export interface WebhookInput {
  name: string;
  url: string;
  events: string[];
  secret?: string;
  isActive?: boolean;
}

export interface ImportRow {
  date: string;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  description: string;
  reference?: string | null;
  status?: string | null;
  notes?: string | null;
  tags?: string[];
  walletBalance?: number | null;
  categoryId?: string | null;
  paymentMethodId?: string | null;
}

export interface ParseImportResponse {
  format: 'json' | 'csv';
  source: string | null;
  currency: string;
  total: number;
  invalid: number;
  duplicates: number;
  totals: { income: number; expense: number };
  transactions: Array<ImportRow & { duplicate: boolean }>;
  errors: Array<{ index: number; message: string }>;
}

/** A transaction the AI read from a note, receipt or statement, waiting for review */
export interface DraftTransaction {
  date: string;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  description: string;
  notes: string | null;
  tags: string[];
  categoryId: string | null;
  categoryName: string | null;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
}

export interface AiImportResponse {
  currency: string;
  total: number;
  duplicates: number;
  totals: { income: number; expense: number };
  transactions: Array<DraftTransaction & { duplicate: boolean }>;
}

export interface ImportOptions {
  skipDuplicates?: boolean;
  paymentMethodId?: string | null;
  defaultTag?: string;
}

export interface ImportCommitResponse {
  ids?: string[];
  imported: number;
  skipped: number;
  invalid: number;
  totals: { income: number; expense: number };
}
