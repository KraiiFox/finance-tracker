const API_BASE = "/api";
let accessToken = null;
let refreshPromise = null;
async function refreshAccessToken() {
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include"
    });
    if (!res.ok) {
      accessToken = null;
      return null;
    }
    const data = await res.json();
    accessToken = data.accessToken;
    return accessToken;
  } catch {
    accessToken = null;
    return null;
  }
}
async function request(method, path, body, opts) {
  const headers = {};
  if (!opts?.isFormData && body !== void 0) headers["Content-Type"] = "application/json";
  if (!opts?.skipAuth && accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
  let res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    credentials: "include",
    body: body ? JSON.stringify(body) : void 0
  });
  if (res.status === 401 && !opts?.skipAuth) {
    if (!refreshPromise) {
      refreshPromise = refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
    }
    const newToken = await refreshPromise;
    if (newToken) {
      headers["Authorization"] = `Bearer ${newToken}`;
      res = await fetch(`${API_BASE}${path}`, {
        method,
        headers,
        credentials: "include",
        body: body ? JSON.stringify(body) : void 0
      });
    } else {
      if (typeof window !== "undefined") window.location.href = "/login";
      throw new Error("Session expired");
    }
  }
  if (res.status === 204) return void 0;
  const data = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) {
    throw new Error(data.error ?? data.message ?? `HTTP ${res.status}`);
  }
  return data;
}
const api = {
  get: (path) => request("GET", path),
  post: (path, body) => request("POST", path, body),
  put: (path, body) => request("PUT", path, body),
  delete: (path) => request("DELETE", path),
  // Auth
  auth: {
    login: (username, password) => request("POST", "/auth/login", { username, password }, { skipAuth: true }),
    register: (data) => request("POST", "/auth/register", data, { skipAuth: true }),
    logout: () => request("POST", "/auth/logout"),
    refresh: () => request("POST", "/auth/refresh", void 0, { skipAuth: true }),
    me: () => request("GET", "/auth/me"),
    changePassword: (currentPassword, newPassword) => request("PUT", "/auth/change-password", { currentPassword, newPassword }),
    updateProfile: (data) => request("PUT", "/auth/profile", data)
  },
  // Transactions
  transactions: {
    list: (params) => request("GET", `/transactions?${new URLSearchParams(params)}`),
    get: (id) => request("GET", `/transactions/${id}`),
    create: (data) => request("POST", "/transactions", data),
    update: (id, data) => request("PUT", `/transactions/${id}`, data),
    delete: (id) => request("DELETE", `/transactions/${id}`)
  },
  // Bills
  bills: {
    list: () => request("GET", "/bills"),
    get: (id) => request("GET", `/bills/${id}`),
    create: (data) => request("POST", "/bills", data),
    update: (id, data) => request("PUT", `/bills/${id}`, data),
    delete: (id) => request("DELETE", `/bills/${id}`),
    markPaid: (id, date) => request("POST", `/bills/${id}/mark-paid`, { date })
  },
  // Categories
  categories: {
    list: () => request("GET", "/categories"),
    create: (data) => request("POST", "/categories", data),
    update: (id, data) => request("PUT", `/categories/${id}`, data),
    delete: (id) => request("DELETE", `/categories/${id}`)
  },
  // Budgets
  budgets: {
    list: () => request("GET", "/budgets"),
    create: (data) => request("POST", "/budgets", data),
    update: (id, data) => request("PUT", `/budgets/${id}`, data),
    delete: (id) => request("DELETE", `/budgets/${id}`)
  },
  // Analytics
  analytics: {
    summary: (period) => request("GET", `/analytics/summary${period ? `?period=${period}` : ""}`),
    spendingByCategory: (params) => request("GET", `/analytics/spending-by-category${params ? `?${new URLSearchParams(params)}` : ""}`),
    trends: (months) => request("GET", `/analytics/trends${months ? `?months=${months}` : ""}`),
    insights: () => request("GET", "/analytics/insights"),
    sankey: (period) => request("GET", `/analytics/cashflow-sankey${period ? `?period=${period}` : ""}`),
    daily: (from, to) => request("GET", `/analytics/daily${from ? `?from=${from}&to=${to}` : ""}`)
  },
  // AI
  ai: {
    chat: (message, conversationId) => request("POST", "/ai/chat", { message, conversationId }),
    conversations: () => request("GET", "/ai/conversations"),
    getConversation: (id) => request("GET", `/ai/conversations/${id}`),
    deleteConversation: (id) => request("DELETE", `/ai/conversations/${id}`)
  },
  // Settings
  settings: {
    get: () => request("GET", "/settings"),
    update: (data) => request("PUT", "/settings", data)
  },
  // API Keys
  apiKeys: {
    list: () => request("GET", "/api-keys"),
    create: (name) => request("POST", "/api-keys", { name }),
    delete: (id) => request("DELETE", `/api-keys/${id}`)
  },
  // Webhooks
  webhooks: {
    list: () => request("GET", "/webhooks"),
    create: (data) => request("POST", "/webhooks", data),
    update: (id, data) => request("PUT", `/webhooks/${id}`, data),
    delete: (id) => request("DELETE", `/webhooks/${id}`),
    test: (id) => request("POST", `/webhooks/${id}/test`)
  },
  // Export
  export: {
    csv: (params) => {
      const url = `/api/export/csv${params ? `?${new URLSearchParams(params)}` : ""}`;
      const a = document.createElement("a");
      a.href = url;
      a.download = "";
      return fetch(url, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} }).then((r) => r.blob()).then((blob) => {
        const url2 = URL.createObjectURL(blob);
        a.href = url2;
        a.click();
        URL.revokeObjectURL(url2);
      });
    },
    json: (params) => {
      const url = `/api/export/json${params ? `?${new URLSearchParams(params)}` : ""}`;
      return fetch(url, { headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {} }).then((r) => r.blob()).then((blob) => {
        const url2 = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url2;
        a.download = "transactions.json";
        a.click();
        URL.revokeObjectURL(url2);
      });
    }
  }
};
export {
  api as a
};
