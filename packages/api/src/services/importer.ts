import { db } from '../db/index.js';
import { transactions, categories, paymentMethods } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';
import { loadActiveRules, runRules, recordMatches } from './automation.js';
import { triggerWebhooks } from './webhooks.js';
import { getUserCurrency } from './currency.js';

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
  /** Chosen during review; ignored unless it belongs to the user */
  categoryId?: string | null;
  paymentMethodId?: string | null;
}

export interface ParseError {
  index: number;
  message: string;
}

export interface ParseResult {
  source?: string;
  currency: string;
  transactions: ImportRow[];
  errors: ParseError[];
}

const DATE_PATTERNS: Array<{ re: RegExp; dd?: number; mm?: number; yyyy?: number }> = [
  { re: /^(\d{4})-(\d{2})-(\d{2})/, yyyy: 1, mm: 2, dd: 3 },
  { re: /^(\d{1,2})\/(\d{1,2})\/(\d{4})/, dd: 1, mm: 2, yyyy: 3 },
];

function normalizeDate(value: unknown): string | null {
  if (typeof value === 'number') {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    return null;
  }
  const s = String(value ?? '').trim();
  if (!s) return null;
  for (const p of DATE_PATTERNS) {
    const m = s.match(p.re);
    if (!m) continue;
    const y = parseInt(m[p.yyyy!], 10);
    const mo = parseInt(m[p.mm!], 10);
    const d = parseInt(m[p.dd!], 10);
    if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return null;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return null;
}

function normalizeAmount(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const s = String(value)
    .replace(/[^\d.\-+]/g, '')
    .trim();
  if (!s) return null;
  let negative = false;
  if (s.startsWith('-')) negative = true;
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -Math.abs(n) : Math.abs(n);
}

const TYPE_MAP: Record<string, 'income' | 'expense'> = {
  income: 'income',
  expense: 'expense',
  credit: 'income',
  deposit: 'income',
  in: 'income',
  received: 'income',
  debit: 'expense',
  withdrawal: 'expense',
  out: 'expense',
  payment: 'expense',
};

function normalizeType(value: unknown, amount: number | null): 'income' | 'expense' | null {
  if (value != null && String(value).trim() !== '') {
    const t = TYPE_MAP[String(value).trim().toLowerCase()];
    if (t) return t;
    return null;
  }
  if (amount != null && amount < 0) return 'expense';
  return null;
}

function normalizeTags(value: unknown): string[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim());
  }
  const s = String(value).trim();
  if (!s) return [];
  try {
    const parsed = JSON.parse(s);
    if (Array.isArray(parsed)) return parsed.filter((t) => typeof t === 'string' && t.trim());
  } catch {}
  return s.split(/[,|;]/).map((t) => t.trim()).filter((t) => t);
}

function cleanText(value: unknown): string | null {
  const s = typeof value === 'string' ? value : value == null ? '' : String(value);
  const t = s.trim();
  return t || null;
}

function normalizeRow(raw: Record<string, unknown>, defaults: { currency: string; tags?: string[] }): ImportRow | null {
  const amount = normalizeAmount(raw['amount']);
  const date = normalizeDate(raw['date']);
  const type = normalizeType(raw['type'], amount);

  const problems: string[] = [];
  if (!date) problems.push('invalid or missing date');
  if (amount == null || amount === 0) problems.push('invalid or missing amount');
  if (!type) problems.push('invalid or missing type');
  if (!cleanText(raw['description'])) problems.push('missing description');
  if (problems.length) {
    const err = new Error(problems.join(', ')) as Error & { problems?: string[] };
    err.problems = problems;
    throw err;
  }

  const baseTags = defaults.tags ?? [];
  return {
    date: date!,
    type: type!,
    amount: Math.abs(amount!),
    currency: (cleanText(raw['currency']) ?? defaults.currency).toUpperCase(),
    description: cleanText(raw['description'])!,
    reference: cleanText(raw['reference']),
    status: cleanText(raw['status']),
    notes: cleanText(raw['notes']),
    tags: [...new Set([...baseTags, ...normalizeTags(raw['tags'])])],
    walletBalance: raw['walletBalance'] != null || raw['wallet_balance'] != null
      ? normalizeAmount(raw['walletBalance'] ?? raw['wallet_balance'])
      : undefined,
  };
}

export function parseImportContent(format: 'json' | 'csv', content: string, defaultCurrency: string): ParseResult {
  if (format === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch (e) {
      throw new Error('Invalid JSON: ' + (e instanceof Error ? e.message : String(e)));
    }
    const errors: ParseError[] = [];
    const transactions: ImportRow[] = [];
    let source: string | undefined;
    let fileCurrency: string | undefined;

    let list: unknown[] = [];
    if (Array.isArray(parsed)) {
      list = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj['transactions'])) list = obj['transactions'];
      else if (Array.isArray(obj['data'])) list = obj['data'];
      else throw new Error('JSON must be an array or an object with a "transactions" array');
      if (typeof obj['source'] === 'string') source = obj['source'];
      if (typeof obj['currency'] === 'string') fileCurrency = obj['currency'];
    } else {
      throw new Error('JSON must be an array or an object with a "transactions" array');
    }

    const currency = (fileCurrency ?? defaultCurrency).toUpperCase();
    list.forEach((row, i) => {
      if (!row || typeof row !== 'object') {
        errors.push({ index: i, message: 'row is not an object' });
        return;
      }
      try {
        const tx = normalizeRow(row as Record<string, unknown>, { currency, tags: [] });
        transactions.push(tx!);
      } catch (e) {
        errors.push({ index: i, message: (e as Error).message });
      }
    });
    return { source, currency, transactions, errors };
  }

  // CSV
  const rows = parseDelimited(content);
  if (!rows.length) {
    return { currency: defaultCurrency.toUpperCase(), transactions: [], errors: [{ index: 0, message: 'CSV is empty' }] };
  }

  const headerKeys = rows[0].map((h) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, ''));
  const colIndex = new Map<string, number>();
  headerKeys.forEach((k, i) => {
    if (!colIndex.has(k)) colIndex.set(k, i);
  });

  const FIELD_KEYS: Array<[keyof ImportRow | 'walletBalance', string[]]> = [
    ['date', ['date']],
    ['type', ['type']],
    ['amount', ['amount']],
    ['currency', ['currency']],
    ['description', ['description', 'description_1', 'merchant', 'name']],
    ['reference', ['reference', 'ref', 'transaction_id', 'transaction_ref']],
    ['status', ['status']],
    ['notes', ['notes', 'note', 'comment', 'comments']],
    ['tags', ['tags', 'tag']],
    ['walletBalance', ['walletbalance', 'wallet_balance', 'balance']],
  ];

  const errors: ParseError[] = [];
  const transactions: ImportRow[] = [];
  const currency = defaultCurrency.toUpperCase();

  for (let i = 1; i < rows.length; i++) {
    if (!rows[i].some((c) => c.trim() !== '')) continue;
    const raw: Record<string, unknown> = {};
    for (const [field, keys] of FIELD_KEYS) {
      const idx = keys.map((k) => colIndex.get(k)).find((v) => v != null);
      if (idx != null) raw[field] = rows[i][idx as number];
    }
    try {
      const tx = normalizeRow(raw, { currency, tags: [] });
      transactions.push(tx!);
    } catch (e) {
      errors.push({ index: i, message: (e as Error).message });
    }
  }

  return { transactions, errors, currency };
}

/**
 * Minimal RFC-4180-ish delimited parser. Handles quoted fields, escaped quotes
 * and embedded newlines/commas.
 */
function parseDelimited(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 0 && r.some((c) => c.trim() !== ''));
}

export interface ExistingKeys {
  refs: Set<string>;
  fingerprints: Set<string>;
}

function fingerprint(tx: ImportRow): string {
  return `${tx.date}|${tx.type}|${tx.amount.toFixed(2)}|${tx.description.toLowerCase()}`;
}

export function loadExistingKeys(userId: string): ExistingKeys {
  const rows = db.select({ importRef: transactions.importRef, date: transactions.date, type: transactions.type, amount: transactions.amount, description: transactions.description })
    .from(transactions)
    .where(eq(transactions.userId, userId))
    .all();

  const refs = new Set<string>();
  const fingerprints = new Set<string>();
  for (const r of rows) {
    if (r.importRef) refs.add(r.importRef);
    fingerprints.add(`${r.date}|${r.type}|${r.amount.toFixed(2)}|${r.description.toLowerCase()}`);
  }
  return { refs, fingerprints };
}

export function isDuplicate(tx: ImportRow, keys: ExistingKeys): boolean {
  if (tx.reference && keys.refs.has(tx.reference)) return true;
  return keys.fingerprints.has(fingerprint(tx));
}

export interface ImportOptions {
  skipDuplicates?: boolean;
  paymentMethodId?: string | null;
  defaultTag?: string;
}

export interface ImportResult {
  /** Ids of the new transactions, in order */
  ids: string[];
  imported: number;
  skipped: number;
  totals: { income: number; expense: number };
}

export async function importTransactions(userId: string, rows: ImportRow[], options: ImportOptions = {}): Promise<ImportResult> {
  const skipDuplicates = options.skipDuplicates ?? true;
  const keys = loadExistingKeys(userId);
  const defaultCurrency = await getUserCurrency(userId);

  let imported = 0;
  const ids: string[] = [];
  let skipped = 0;
  let income = 0;
  let expense = 0;

  const rules = loadActiveRules(userId);
  const firedRules: string[] = [];
  const ownCategories = new Set(db.select({ id: categories.id }).from(categories).where(eq(categories.userId, userId)).all().map((c) => c.id));
  const ownPaymentMethods = new Set(db.select({ id: paymentMethods.id }).from(paymentMethods).where(eq(paymentMethods.userId, userId)).all().map((p) => p.id));
  for (const row of rows) {
    const rowCategoryId = row.categoryId && ownCategories.has(row.categoryId) ? row.categoryId : null;
    const rowPaymentMethodId = row.paymentMethodId && ownPaymentMethods.has(row.paymentMethodId) ? row.paymentMethodId : null;
    const normalized = {
      ...row,
      currency: (row.currency || defaultCurrency).toUpperCase(),
    };

    if (skipDuplicates && isDuplicate(normalized, keys)) {
      skipped++;
      continue;
    }

    const id = generateId();
    const ts = now();
    const tags = options.defaultTag && !normalized.tags?.includes(options.defaultTag)
      ? [...(normalized.tags ?? []), options.defaultTag]
      : (normalized.tags ?? []);

    const autoRes = runRules(rules, {
      description: normalized.description, notes: normalized.notes ?? null, amount: normalized.amount,
      type: normalized.type, currency: normalized.currency, categoryId: rowCategoryId,
      paymentMethodId: rowPaymentMethodId ?? options.paymentMethodId ?? null, tags, date: normalized.date,
    }, { category: !!rowCategoryId, paymentMethod: !!(rowPaymentMethodId ?? options.paymentMethodId) });
    firedRules.push(...autoRes.matched.map((m) => m.id));
    const ad = autoRes.draft;

    db.insert(transactions).values({
      id,
      userId,
      categoryId: ad.categoryId ?? null,
      paymentMethodId: ad.paymentMethodId ?? null,
      type: ad.type,
      amount: normalized.amount,
      currency: normalized.currency,
      description: ad.description,
      notes: ad.notes ?? null,
      importRef: normalized.reference || null,
      date: normalized.date,
      tags: JSON.stringify(ad.tags),
      createdAt: ts,
      updatedAt: ts,
    }).run();

    if (normalized.reference) keys.refs.add(normalized.reference);
    keys.fingerprints.add(fingerprint(normalized));

    if (normalized.type === 'income') income += normalized.amount;
    else expense += normalized.amount;

    imported++;
    ids.push(id);

    const created = db.select().from(transactions).where(eq(transactions.id, id)).get();
    if (created) {
      await triggerWebhooks(userId, 'transaction.created', { ...created, tags: ad.tags });
      for (const r of autoRes.webhookRules) await triggerWebhooks(userId, 'rule.matched', { rule: r, transactionId: id, transaction: ad }).catch(() => {});
    }
  }

  recordMatches(firedRules);
  return { imported, ids, skipped, totals: { income, expense } };
}

export function summaryTotals(rows: ImportRow[]): { income: number; expense: number } {
  let income = 0;
  let expense = 0;
  for (const r of rows) {
    if (r.type === 'income') income += r.amount;
    else expense += r.amount;
  }
  return { income, expense };
}