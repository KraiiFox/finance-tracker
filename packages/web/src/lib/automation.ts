// Shared model + vocabulary for automation rules (mirrors the API engine).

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
  value?: string | number | null;
  value2?: number | null;
  values?: (string | number)[];
}

export type ActionType =
  | 'set_category' | 'set_payment_method' | 'set_type' | 'add_tags' | 'remove_tags'
  | 'rename' | 'append_note' | 'notify_webhook';

export interface Action {
  type: ActionType;
  value?: string | null;
  values?: string[];
}

export interface Rule {
  id: string;
  name: string;
  matchMode: 'all' | 'any';
  conditions: Condition[];
  actions: Action[];
  priority: number;
  overwrite: boolean;
  stopProcessing: boolean;
  isActive: boolean;
  matchCount: number;
  lastMatchedAt: string | null;
  createdAt: string;
}

export type RuleDraft = Omit<Rule, 'id' | 'priority' | 'matchCount' | 'lastMatchedAt' | 'createdAt'> & { id?: string };

export interface Lookups {
  categories: { id: string; name: string; color?: string }[];
  paymentMethods: { id: string; name: string; color?: string }[];
}

type Kind = 'text' | 'number' | 'type' | 'category' | 'paymentMethod' | 'tags' | 'weekday' | 'dayOfMonth' | 'currency';

export const FIELDS: { key: ConditionField; label: string; kind: Kind; ops: Operator[] }[] = [
  { key: 'description', label: 'Description', kind: 'text', ops: ['contains', 'contains_any', 'not_contains', 'equals', 'starts_with', 'ends_with', 'matches_regex'] },
  { key: 'amount', label: 'Amount', kind: 'number', ops: ['gt', 'gte', 'lt', 'lte', 'eq', 'neq', 'between'] },
  { key: 'type', label: 'Type', kind: 'type', ops: ['is', 'is_not'] },
  { key: 'category', label: 'Category', kind: 'category', ops: ['is', 'is_not', 'is_any', 'is_empty', 'is_not_empty'] },
  { key: 'paymentMethod', label: 'Payment method', kind: 'paymentMethod', ops: ['is', 'is_not', 'is_any', 'is_empty', 'is_not_empty'] },
  { key: 'notes', label: 'Notes', kind: 'text', ops: ['contains', 'not_contains', 'is_empty', 'is_not_empty', 'matches_regex'] },
  { key: 'tags', label: 'Tags', kind: 'tags', ops: ['has', 'not_has', 'is_empty'] },
  { key: 'weekday', label: 'Day of week', kind: 'weekday', ops: ['is_any'] },
  { key: 'dayOfMonth', label: 'Day of month', kind: 'dayOfMonth', ops: ['eq', 'between', 'gte', 'lte'] },
  { key: 'currency', label: 'Currency', kind: 'currency', ops: ['is', 'is_not'] },
];

export const OP_LABELS: Record<Operator, string> = {
  contains: 'contains', not_contains: "doesn't contain", equals: 'is exactly', not_equals: 'is not',
  starts_with: 'starts with', ends_with: 'ends with', matches_regex: 'matches pattern', contains_any: 'contains any of',
  eq: 'is', neq: 'is not', gt: 'is more than', gte: 'is at least', lt: 'is less than', lte: 'is at most', between: 'is between',
  is: 'is', is_not: 'is not', is_empty: 'is empty', is_not_empty: 'is set', is_any: 'is any of',
  has: 'include', not_has: "don't include",
};

export const NO_VALUE_OPS: Operator[] = ['is_empty', 'is_not_empty'];

export const ACTIONS: { key: ActionType; label: string; verb: string }[] = [
  { key: 'set_category', label: 'Set category', verb: 'file under' },
  { key: 'set_payment_method', label: 'Set payment method', verb: 'set payment method to' },
  { key: 'add_tags', label: 'Add tags', verb: 'tag' },
  { key: 'remove_tags', label: 'Remove tags', verb: 'remove tags' },
  { key: 'rename', label: 'Rename', verb: 'rename to' },
  { key: 'set_type', label: 'Set type', verb: 'mark as' },
  { key: 'append_note', label: 'Add a note', verb: 'note' },
  { key: 'notify_webhook', label: 'Send webhook', verb: 'send a webhook' },
];

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const fieldDef = (k: ConditionField) => FIELDS.find((f) => f.key === k)!;

export function defaultCondition(field: ConditionField = 'description'): Condition {
  const f = fieldDef(field);
  const operator = f.ops[0];
  if (f.kind === 'type') return { field, operator, value: 'expense' };
  if (f.kind === 'weekday') return { field, operator, values: [0, 6] };
  if (f.kind === 'number' || f.kind === 'dayOfMonth') return { field, operator, value: null };
  return { field, operator, value: '' };
}

export function defaultAction(type: ActionType = 'set_category'): Action {
  if (type === 'add_tags' || type === 'remove_tags') return { type, values: [] };
  if (type === 'set_type') return { type, value: 'expense' };
  return { type, value: '' };
}

export function emptyRule(): RuleDraft {
  return {
    name: '', matchMode: 'all', conditions: [defaultCondition()], actions: [defaultAction()],
    overwrite: false, stopProcessing: false, isActive: true,
  };
}

const nameOf = (list: { id: string; name: string }[], id: unknown) => list.find((x) => x.id === id)?.name ?? 'unknown';

// ── Plain-English rendering ─────────────────────────────────────
export interface Seg { t: string; strong?: boolean; code?: boolean; tag?: boolean }

export function describeCondition(c: Condition, L: Lookups, money: (n: number) => string = (n) => String(n)): Seg[] {
  const f = fieldDef(c.field);
  const op = OP_LABELS[c.operator];
  const s: Seg[] = [];
  switch (f.kind) {
    case 'text':
      s.push({ t: `${f.label.toLowerCase()} ${op} ` });
      if (c.operator === 'contains_any') (c.values ?? []).forEach((v, i) => { if (i) s.push({ t: i === (c.values!.length - 1) ? ' or ' : ', ' }); s.push({ t: String(v), code: true }); });
      else if (!NO_VALUE_OPS.includes(c.operator)) s.push({ t: String(c.value ?? ''), code: true });
      break;
    case 'number':
      s.push({ t: `amount ${op} ` });
      s.push({ t: c.value == null || c.value === '' ? '…' : money(Number(c.value)), strong: true });
      if (c.operator === 'between') { s.push({ t: ' and ' }); s.push({ t: c.value2 == null ? '…' : money(Number(c.value2)), strong: true }); }
      break;
    case 'type':
      s.push({ t: `it ${c.operator === 'is_not' ? "isn't" : 'is'} ` }); s.push({ t: c.value === 'income' ? 'income' : 'an expense', strong: true });
      break;
    case 'category':
    case 'paymentMethod': {
      const list = f.kind === 'category' ? L.categories : L.paymentMethods;
      s.push({ t: `${f.label.toLowerCase()} ${op}` });
      if (c.operator === 'is_any') { s.push({ t: ' ' }); s.push({ t: (c.values ?? []).map((v) => nameOf(list, v)).join(', ') || '…', strong: true }); }
      else if (!NO_VALUE_OPS.includes(c.operator)) { s.push({ t: ' ' }); s.push({ t: c.value ? nameOf(list, c.value) : '…', strong: true }); }
      break;
    }
    case 'tags':
      s.push({ t: c.operator === 'is_empty' ? 'it has no tags' : `tags ${op} ` });
      if (c.operator !== 'is_empty') s.push({ t: `#${String(c.value ?? '').replace(/^#/, '')}`, tag: true });
      break;
    case 'weekday':
      s.push({ t: "it's on a " }); s.push({ t: (c.values ?? []).map((d) => WEEKDAYS[Number(d)]).join(' or ') || '…', strong: true });
      break;
    case 'dayOfMonth':
      s.push({ t: `day of month ${op} ` }); s.push({ t: String(c.value ?? '…'), strong: true });
      if (c.operator === 'between') { s.push({ t: ' and ' }); s.push({ t: String(c.value2 ?? '…'), strong: true }); }
      break;
    case 'currency':
      s.push({ t: `currency ${op} ` }); s.push({ t: String(c.value ?? '').toUpperCase() || '…', code: true });
      break;
  }
  return s;
}

export function describeAction(a: Action, L: Lookups): Seg[] {
  switch (a.type) {
    case 'set_category': return [{ t: 'file under ' }, { t: a.value ? nameOf(L.categories, a.value) : '…', strong: true }];
    case 'set_payment_method': return [{ t: 'set payment method to ' }, { t: a.value ? nameOf(L.paymentMethods, a.value) : '…', strong: true }];
    case 'set_type': return [{ t: 'mark as ' }, { t: a.value === 'income' ? 'income' : 'an expense', strong: true }];
    case 'add_tags': return [{ t: 'tag ' }, ...(a.values?.length ? a.values.map((v, i) => ({ t: `${i ? ' ' : ''}#${v}`, tag: true })) : [{ t: '…' }])];
    case 'remove_tags': return [{ t: 'remove ' }, ...(a.values?.length ? a.values.map((v, i) => ({ t: `${i ? ' ' : ''}#${v}`, tag: true })) : [{ t: '…' }])];
    case 'rename': return [{ t: 'rename to ' }, { t: a.value || '…', strong: true }];
    case 'append_note': return [{ t: 'add the note ' }, { t: `“${a.value || '…'}”`, strong: true }];
    case 'notify_webhook': return [{ t: 'send a ' }, { t: 'rule.matched', code: true }, { t: ' webhook' }];
  }
}

/** Whole rule as segments: "When … and …, file under …, tag …" */
export function describeRule(r: Pick<Rule, 'conditions' | 'actions' | 'matchMode'>, L: Lookups, money?: (n: number) => string): Seg[] {
  const out: Seg[] = [{ t: 'When ' }];
  r.conditions.forEach((c, i) => {
    if (i) out.push({ t: r.matchMode === 'any' ? ', or ' : ', and ' });
    out.push(...describeCondition(c, L, money));
  });
  out.push({ t: ' → ' });
  r.actions.forEach((a, i) => {
    if (i) out.push({ t: i === r.actions.length - 1 ? ' and ' : ', ' });
    out.push(...describeAction(a, L));
  });
  return out;
}

// ── Starter templates ───────────────────────────────────────────
export interface Template { id: string; title: string; blurb: string; icon: string; build: (L: Lookups) => RuleDraft }

const findCat = (L: Lookups, ...names: string[]) =>
  L.categories.find((c) => names.some((n) => c.name.toLowerCase().includes(n)))?.id ?? '';

export const TEMPLATES: Template[] = [
  {
    id: 'coffee', title: 'Coffee habit', blurb: 'Tag every café visit so you can see what it adds up to', icon: '☕',
    build: (L) => ({ ...emptyRule(), name: 'Coffee habit',
      conditions: [{ field: 'description', operator: 'contains_any', values: ['starbucks', 'coffee', 'cafe'] }],
      actions: [{ type: 'set_category', value: findCat(L, 'food', 'dining') }, { type: 'add_tags', values: ['coffee'] }] }),
  },
  {
    id: 'big', title: 'Flag big purchases', blurb: 'Anything over a threshold gets a #review tag', icon: '🔎',
    build: () => ({ ...emptyRule(), name: 'Big purchases',
      conditions: [{ field: 'type', operator: 'is', value: 'expense' }, { field: 'amount', operator: 'gte', value: 500 }],
      actions: [{ type: 'add_tags', values: ['review'] }] }),
  },
  {
    id: 'rides', title: 'Ride-hailing', blurb: 'Uber, Grab, Lyft and taxis go to transport', icon: '🚕',
    build: (L) => ({ ...emptyRule(), name: 'Rides',
      conditions: [{ field: 'description', operator: 'contains_any', values: ['uber', 'grab', 'lyft', 'taxi'] }],
      actions: [{ type: 'set_category', value: findCat(L, 'transport') }, { type: 'add_tags', values: ['ride'] }] }),
  },
  {
    id: 'subs', title: 'Subscriptions', blurb: 'Streaming and software become Subscriptions', icon: '🔁',
    build: (L) => ({ ...emptyRule(), name: 'Subscriptions',
      conditions: [{ field: 'description', operator: 'contains_any', values: ['netflix', 'spotify', 'icloud', 'adobe', 'youtube premium', 'disney'] }],
      actions: [{ type: 'set_category', value: findCat(L, 'subscription') }, { type: 'add_tags', values: ['subscription'] }] }),
  },
  {
    id: 'salary', title: 'Salary', blurb: 'Income mentioning payroll or salary is filed as Salary', icon: '💼',
    build: (L) => ({ ...emptyRule(), name: 'Salary',
      conditions: [{ field: 'type', operator: 'is', value: 'income' }, { field: 'description', operator: 'contains_any', values: ['salary', 'payroll', 'paycheck'] }],
      actions: [{ type: 'set_category', value: findCat(L, 'salary') }] }),
  },
  {
    id: 'weekend', title: 'Weekend spending', blurb: 'Tag Saturday and Sunday expenses #weekend', icon: '🎉',
    build: () => ({ ...emptyRule(), name: 'Weekend spending',
      conditions: [{ field: 'type', operator: 'is', value: 'expense' }, { field: 'weekday', operator: 'is_any', values: [0, 6] }],
      actions: [{ type: 'add_tags', values: ['weekend'] }] }),
  },
];

/** Strip ids/stats so a rule can be posted. */
export function toPayload(r: RuleDraft) {
  return {
    name: r.name.trim(), matchMode: r.matchMode, overwrite: r.overwrite, stopProcessing: r.stopProcessing, isActive: r.isActive,
    conditions: r.conditions.map((c) => ({ ...c, value: c.value === '' ? null : c.value })),
    actions: r.actions,
  };
}

/** Is the draft complete enough to preview / save? */
export function ruleProblems(r: RuleDraft): string[] {
  const p: string[] = [];
  if (r.conditions.length === 0) p.push('Add a condition');
  for (const c of r.conditions) {
    const k = fieldDef(c.field).kind;
    if (NO_VALUE_OPS.includes(c.operator)) continue;
    if (c.operator === 'contains_any' || c.operator === 'is_any') { if (!c.values?.length) p.push(`Choose values for ${fieldDef(c.field).label.toLowerCase()}`); continue; }
    if (c.value === '' || c.value == null) p.push(`Fill in ${fieldDef(c.field).label.toLowerCase()}`);
    if (c.operator === 'between' && c.value2 == null) p.push('Fill in both ends of the range');
    if (k === 'text' && c.operator === 'matches_regex') { try { new RegExp(String(c.value)); } catch { p.push('The pattern is not valid'); } }
  }
  if (r.actions.length === 0) p.push('Add an action');
  for (const a of r.actions) {
    if (a.type === 'notify_webhook') continue;
    if ((a.type === 'add_tags' || a.type === 'remove_tags') ? !a.values?.length : !a.value) p.push(`Complete “${ACTIONS.find((x) => x.key === a.type)!.label}”`);
  }
  return [...new Set(p)];
}
