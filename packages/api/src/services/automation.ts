/**
 * Automation engine — "if this, then that" rules for transactions.
 *
 * A rule has:
 *   matchMode   'all' | 'any'            how conditions combine
 *   conditions  Condition[]              what to look for
 *   actions     Action[]                 what to do when it matches
 *   priority    lower runs first          rules see earlier rules' changes
 *   overwrite   may replace a category/account the user already set
 *   stopProcessing  later rules are skipped after this one matches
 *
 * Rules run on every new transaction (manual, import, bill payments,
 * scheduled auto-logs, AI assistant) and on demand over history.
 */
import { db, sqlite } from '../db/index.js';
import { automationRules, transactions } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { now, safeJsonParse } from '../utils/helpers.js';
import { triggerWebhooks } from './webhooks.js';

// ── Types ─────────────────────────────────────────────────────────
export type ConditionField =
  | 'description' | 'notes' | 'amount' | 'type' | 'category' | 'paymentMethod'
  | 'tags' | 'weekday' | 'dayOfMonth' | 'currency';

export type Operator =
  | 'contains' | 'not_contains' | 'equals' | 'not_equals' | 'starts_with' | 'ends_with' | 'matches_regex' | 'contains_any'
  | 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between'
  | 'is' | 'is_not' | 'is_empty' | 'is_not_empty' | 'is_any'
  | 'has' | 'not_has';

export interface Condition {
  field: ConditionField;
  operator: Operator;
  value?: string | number | boolean | null;
  value2?: number | null;          // upper bound for 'between'
  values?: (string | number)[];    // for is_any / contains_any
}

export type ActionType =
  | 'set_category' | 'set_payment_method' | 'set_type' | 'add_tags' | 'remove_tags'
  | 'rename' | 'append_note' | 'notify_webhook';

export interface Action {
  type: ActionType;
  value?: string | null;
  values?: string[];
}

export interface RuleDef {
  id: string;
  name: string;
  matchMode: 'all' | 'any';
  conditions: Condition[];
  actions: Action[];
  priority: number;
  overwrite: boolean;
  stopProcessing: boolean;
  isActive: boolean;
}

export interface TxDraft {
  description: string;
  notes?: string | null;
  amount: number;
  type: 'income' | 'expense';
  currency?: string | null;
  categoryId?: string | null;
  paymentMethodId?: string | null;
  tags: string[];
  date: string; // YYYY-MM-DD
}

export interface RuleRunResult {
  draft: TxDraft;
  matched: { id: string; name: string }[];
  changed: boolean;
  webhookRules: { id: string; name: string }[];
}

// ── Loading & normalising stored rules ────────────────────────────
type RuleRow = typeof automationRules.$inferSelect;

export function rowToRule(r: RuleRow): RuleDef {
  let conditions = safeJsonParse<Condition[]>(r.conditions ?? '[]', []);
  let actions = safeJsonParse<Action[]>(r.actions ?? '[]', []);
  // Legacy keyword rules: keyword → description/notes contains, category + tags actions
  if (conditions.length === 0 && r.matchKeyword) {
    conditions = [{ field: 'description', operator: 'contains', value: r.matchKeyword }];
  }
  if (actions.length === 0) {
    if (r.categoryId) actions.push({ type: 'set_category', value: r.categoryId });
    const tags = safeJsonParse<string[]>(r.autoTags, []);
    if (tags.length) actions.push({ type: 'add_tags', values: tags });
  }
  return {
    id: r.id,
    name: r.name,
    matchMode: (r.matchMode as 'all' | 'any') ?? 'all',
    conditions,
    actions,
    priority: r.priority ?? 100,
    overwrite: !!r.overwrite,
    stopProcessing: !!r.stopProcessing,
    isActive: !!r.isActive,
  };
}

export function loadActiveRules(userId: string): RuleDef[] {
  return db.select().from(automationRules)
    .where(and(eq(automationRules.userId, userId), eq(automationRules.isActive, true)))
    .all()
    .map(rowToRule)
    .sort((a, b) => a.priority - b.priority);
}

// ── Matching ──────────────────────────────────────────────────────
/** Lowercase, strip accents and punctuation so "McDonald's #123" ≈ "mcdonalds". */
export function normText(s: string | null | undefined): string {
  return (s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
const compact = (s: string) => s.replace(/ /g, '');

function textContains(hay: string, needle: string): boolean {
  const h = normText(hay); const n = normText(needle);
  if (!n) return false;
  return h.includes(n) || compact(h).includes(compact(n));
}

const regexCache = new Map<string, RegExp | null>();
function safeRegex(pattern: string): RegExp | null {
  if (regexCache.has(pattern)) return regexCache.get(pattern)!;
  let re: RegExp | null = null;
  if (pattern.length <= 200) { try { re = new RegExp(pattern, 'i'); } catch { re = null; } }
  regexCache.set(pattern, re);
  return re;
}

function testText(raw: string, c: Condition): boolean {
  const v = String(c.value ?? '');
  const h = normText(raw); const n = normText(v);
  switch (c.operator) {
    case 'contains': return textContains(raw, v);
    case 'not_contains': return !textContains(raw, v);
    case 'equals': return h === n || compact(h) === compact(n);
    case 'not_equals': return !(h === n || compact(h) === compact(n));
    case 'starts_with': return !!n && (h.startsWith(n) || compact(h).startsWith(compact(n)));
    case 'ends_with': return !!n && (h.endsWith(n) || compact(h).endsWith(compact(n)));
    case 'matches_regex': { const re = safeRegex(v); return re ? re.test(raw ?? '') : false; }
    case 'contains_any': {
      const list = (c.values?.length ? c.values.map(String) : v.split(','));
      return list.some((x) => x.trim() && textContains(raw, x.trim()));
    }
    case 'is_empty': return !h;
    case 'is_not_empty': return !!h;
    default: return false;
  }
}

function testNumber(x: number, c: Condition): boolean {
  const v = Number(c.value);
  switch (c.operator) {
    case 'eq': return Math.abs(x - v) < 0.005;
    case 'neq': return Math.abs(x - v) >= 0.005;
    case 'gt': return x > v;
    case 'gte': return x >= v;
    case 'lt': return x < v;
    case 'lte': return x <= v;
    case 'between': { const hi = Number(c.value2); return x >= Math.min(v, hi) && x <= Math.max(v, hi); }
    case 'is_any': return (c.values ?? []).map(Number).includes(x);
    default: return false;
  }
}

function testId(id: string | null | undefined, c: Condition): boolean {
  switch (c.operator) {
    case 'is': return !!id && id === c.value;
    case 'is_not': return id !== c.value;
    case 'is_any': return !!id && (c.values ?? []).map(String).includes(id);
    case 'is_empty': return !id;
    case 'is_not_empty': return !!id;
    default: return false;
  }
}

export function evalCondition(d: TxDraft, c: Condition): boolean {
  switch (c.field) {
    case 'description': return testText(d.description, c);
    case 'notes': return testText(d.notes ?? '', c);
    case 'amount': return testNumber(Math.abs(d.amount), c);
    case 'type': return c.operator === 'is_not' ? d.type !== c.value : d.type === c.value;
    case 'currency': {
      const cur = (d.currency ?? '').toUpperCase(); const v = String(c.value ?? '').toUpperCase();
      return c.operator === 'is_not' ? cur !== v : cur === v;
    }
    case 'category': return testId(d.categoryId, c);
    case 'paymentMethod': return testId(d.paymentMethodId, c);
    case 'tags': {
      const tags = d.tags.map((t) => t.toLowerCase());
      const want = String(c.value ?? '').toLowerCase().replace(/^#/, '');
      if (c.operator === 'has') return tags.includes(want);
      if (c.operator === 'not_has') return !tags.includes(want);
      if (c.operator === 'is_empty') return tags.length === 0;
      return false;
    }
    case 'weekday': {
      const dow = new Date(d.date + 'T00:00:00').getDay();
      return testNumber(dow, c.operator === 'is' ? { ...c, operator: 'eq' } : c);
    }
    case 'dayOfMonth': {
      const dom = Number(d.date.slice(8, 10));
      return testNumber(dom, c);
    }
    default: return false;
  }
}

export function ruleMatches(rule: Pick<RuleDef, 'conditions' | 'matchMode'>, d: TxDraft): boolean {
  const conds = rule.conditions.filter(Boolean);
  if (conds.length === 0) return false;
  return rule.matchMode === 'any' ? conds.some((c) => evalCondition(d, c)) : conds.every((c) => evalCondition(d, c));
}

// ── Actions ───────────────────────────────────────────────────────
function applyActions(rule: RuleDef, d: TxDraft, locked: { category: boolean; paymentMethod: boolean }): { draft: TxDraft; webhook: boolean } {
  const out: TxDraft = { ...d, tags: [...d.tags] };
  let webhook = false;
  for (const a of rule.actions) {
    switch (a.type) {
      case 'set_category':
        if (a.value && (rule.overwrite || !locked.category || !out.categoryId)) out.categoryId = a.value;
        break;
      case 'set_payment_method':
        if (a.value && (rule.overwrite || !locked.paymentMethod || !out.paymentMethodId)) out.paymentMethodId = a.value;
        break;
      case 'set_type':
        if (a.value === 'income' || a.value === 'expense') out.type = a.value;
        break;
      case 'add_tags':
        for (const t of a.values ?? []) {
          const tag = t.trim().replace(/^#/, '');
          if (tag && !out.tags.some((x) => x.toLowerCase() === tag.toLowerCase())) out.tags.push(tag);
        }
        break;
      case 'remove_tags': {
        const rm = (a.values ?? []).map((t) => t.trim().replace(/^#/, '').toLowerCase());
        out.tags = out.tags.filter((t) => !rm.includes(t.toLowerCase()));
        break;
      }
      case 'rename': {
        const tpl = (a.value ?? '').trim();
        if (!tpl) break;
        // Idempotent: don't wrap a description that already carries the template's own text
        const fixed = tpl.replace(/\{original\}/gi, '').trim();
        if (/\{original\}/i.test(tpl) && fixed && out.description.includes(fixed)) break;
        out.description = tpl.replace(/\{original\}/gi, out.description);
        break;
      }
      case 'append_note':
        if (a.value && a.value.trim() && !(out.notes ?? '').includes(a.value.trim())) {
          out.notes = out.notes ? `${out.notes}\n${a.value.trim()}` : a.value.trim();
        }
        break;
      case 'notify_webhook':
        webhook = true;
        break;
    }
  }
  return { draft: out, webhook };
}

const sameDraft = (a: TxDraft, b: TxDraft) =>
  a.description === b.description && (a.notes ?? null) === (b.notes ?? null) && a.type === b.type &&
  (a.categoryId ?? null) === (b.categoryId ?? null) && (a.paymentMethodId ?? null) === (b.paymentMethodId ?? null) &&
  JSON.stringify(a.tags) === JSON.stringify(b.tags);

/**
 * Run a set of rules over one transaction. `locked` marks fields the user
 * chose explicitly; rules only replace them when the rule has `overwrite`.
 */
export function runRules(
  rules: RuleDef[],
  input: TxDraft,
  locked: { category: boolean; paymentMethod: boolean } = { category: false, paymentMethod: false },
): RuleRunResult {
  let draft: TxDraft = { ...input, tags: [...(input.tags ?? [])] };
  const matched: { id: string; name: string }[] = [];
  const webhookRules: { id: string; name: string }[] = [];
  for (const rule of rules) {
    if (!rule.isActive || !ruleMatches(rule, draft)) continue;
    const res = applyActions(rule, draft, locked);
    draft = res.draft;
    matched.push({ id: rule.id, name: rule.name });
    if (res.webhook) webhookRules.push({ id: rule.id, name: rule.name });
    if (rule.stopProcessing) break;
  }
  return { draft, matched, changed: !sameDraft(input, draft), webhookRules };
}

/** Bump match counters for rules that fired. */
export function recordMatches(ruleIds: string[]) {
  if (ruleIds.length === 0) return;
  const counts = new Map<string, number>();
  for (const id of ruleIds) counts.set(id, (counts.get(id) ?? 0) + 1);
  const stmt = sqlite.prepare(`UPDATE automation_rules SET match_count = coalesce(match_count, 0) + ?, last_matched_at = ? WHERE id = ?`);
  const ts = now();
  const tx = sqlite.transaction(() => { for (const [id, n] of counts) stmt.run(n, ts, id); });
  tx();
}

/**
 * Convenience for insert paths: apply the user's active rules to a new
 * transaction draft, record stats, and return what to insert plus a callback
 * that fires any webhook actions once the row exists.
 */
export function applyRulesForNewTransaction(
  userId: string,
  draft: TxDraft,
  locked: { category: boolean; paymentMethod: boolean } = { category: false, paymentMethod: false },
): RuleRunResult & { afterInsert: (txId: string) => Promise<void> } {
  const rules = loadActiveRules(userId);
  const res = runRules(rules, draft, locked);
  recordMatches(res.matched.map((m) => m.id));
  return {
    ...res,
    afterInsert: async (txId: string) => {
      for (const r of res.webhookRules) {
        await triggerWebhooks(userId, 'rule.matched', { rule: r, transactionId: txId, transaction: res.draft }).catch(() => {});
      }
    },
  };
}

// ── History: preview & apply ──────────────────────────────────────
type TxRow = typeof transactions.$inferSelect;
export const rowToDraft = (t: TxRow): TxDraft => ({
  description: t.description, notes: t.notes, amount: t.amount, type: t.type as 'income' | 'expense',
  currency: t.currency, categoryId: t.categoryId, paymentMethodId: t.paymentMethodId,
  tags: safeJsonParse<string[]>(t.tags, []), date: t.date,
});

export interface PreviewRow {
  id: string; date: string; description: string; amount: number; type: string;
  before: { categoryId: string | null; tags: string[]; description: string };
  after: { categoryId: string | null; tags: string[]; description: string };
  changes: boolean;
}

/** Which existing transactions a (possibly unsaved) rule would match, and what would change. */
export function previewRule(userId: string, rule: RuleDef, limit = 25) {
  const all = db.select().from(transactions).where(eq(transactions.userId, userId)).all()
    .sort((a, b) => b.date.localeCompare(a.date));
  let matches = 0; let changes = 0;
  const sample: PreviewRow[] = [];
  for (const t of all) {
    const d = rowToDraft(t);
    if (!ruleMatches(rule, d)) continue;
    matches++;
    // Existing categories count as user-set: only `overwrite` replaces them.
    const { draft } = applyActions(rule, d, { category: true, paymentMethod: true });
    const changed = !sameDraft(d, draft);
    if (changed) changes++;
    if (sample.length < limit) {
      sample.push({
        id: t.id, date: t.date, description: t.description, amount: t.amount, type: t.type,
        before: { categoryId: d.categoryId ?? null, tags: d.tags, description: d.description },
        after: { categoryId: draft.categoryId ?? null, tags: draft.tags, description: draft.description },
        changes: changed,
      });
    }
  }
  return { total: all.length, matches, changes, sample };
}

/**
 * Apply rules to existing transactions. With `ruleIds` only those rules run;
 * otherwise every active rule runs in priority order.
 */
export function applyRulesRetroactively(userId: string, ruleIds?: string[]): { updatedCount: number; matchedRulesCount: number; scanned: number } {
  let rules = loadActiveRules(userId);
  if (ruleIds?.length) {
    const wanted = new Set(ruleIds);
    rules = db.select().from(automationRules).where(eq(automationRules.userId, userId)).all()
      .map(rowToRule).filter((r) => wanted.has(r.id)).sort((a, b) => a.priority - b.priority)
      .map((r) => ({ ...r, isActive: true }));
  }
  if (rules.length === 0) return { updatedCount: 0, matchedRulesCount: 0, scanned: 0 };

  const all = db.select().from(transactions).where(eq(transactions.userId, userId)).all();
  let updatedCount = 0; const fired: string[] = [];
  const ts = now();
  sqlite.transaction(() => {
    for (const t of all) {
      const before = rowToDraft(t);
      const res = runRules(rules, before, { category: true, paymentMethod: true });
      fired.push(...res.matched.map((m) => m.id));
      if (!res.changed) continue;
      const d = res.draft;
      db.update(transactions).set({
        description: d.description, notes: d.notes ?? null, type: d.type,
        categoryId: d.categoryId ?? null, paymentMethodId: d.paymentMethodId ?? null,
        tags: JSON.stringify(d.tags), updatedAt: ts,
      }).where(eq(transactions.id, t.id)).run();
      updatedCount++;
    }
  })();
  recordMatches(fired);
  return { updatedCount, matchedRulesCount: fired.length, scanned: all.length };
}

/** Back-compat wrapper used by older call sites. */
export function evaluateAutomationRules(
  userId: string, description: string, notes?: string | null, currentCategoryId?: string | null, currentTags: string[] = [],
) {
  const res = runRules(loadActiveRules(userId), {
    description, notes, amount: 0, type: 'expense', categoryId: currentCategoryId ?? null, tags: currentTags,
    date: new Date().toISOString().slice(0, 10),
  }, { category: !!currentCategoryId, paymentMethod: false });
  return { categoryId: res.draft.categoryId, tags: res.draft.tags, matchedRuleNames: res.matched.map((m) => m.name) };
}
