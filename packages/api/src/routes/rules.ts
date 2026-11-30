import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db, sqlite } from '../db/index.js';
import { automationRules, categories, paymentMethods } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';
import {
  applyRulesRetroactively, previewRule, rowToRule, loadActiveRules, ruleMatches, normText,
  type RuleDef,
} from '../services/automation.js';

const ConditionSchema = z.object({
  field: z.enum(['description', 'notes', 'amount', 'type', 'category', 'paymentMethod', 'tags', 'weekday', 'dayOfMonth', 'currency']),
  operator: z.enum([
    'contains', 'not_contains', 'equals', 'not_equals', 'starts_with', 'ends_with', 'matches_regex', 'contains_any',
    'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between',
    'is', 'is_not', 'is_empty', 'is_not_empty', 'is_any',
    'has', 'not_has',
  ]),
  value: z.union([z.string().max(300), z.number(), z.boolean()]).nullable().optional(),
  value2: z.number().nullable().optional(),
  values: z.array(z.union([z.string().max(100), z.number()])).max(50).optional(),
});

const ActionSchema = z.object({
  type: z.enum(['set_category', 'set_payment_method', 'set_type', 'add_tags', 'remove_tags', 'rename', 'append_note', 'notify_webhook']),
  value: z.string().max(300).nullable().optional(),
  values: z.array(z.string().max(60)).max(30).optional(),
});

const RuleSchema = z.object({
  name: z.string().min(1).max(100),
  matchMode: z.enum(['all', 'any']).default('all'),
  conditions: z.array(ConditionSchema).max(20).default([]),
  actions: z.array(ActionSchema).max(20).default([]),
  priority: z.number().int().min(0).max(100000).optional(),
  overwrite: z.boolean().default(false),
  stopProcessing: z.boolean().default(false),
  isActive: z.boolean().default(true),
  // Legacy shape (still accepted from older clients / the AI tool)
  matchKeyword: z.string().max(100).optional(),
  categoryId: z.string().optional().nullable(),
  autoTags: z.array(z.string()).optional(),
});

type RuleInput = z.infer<typeof RuleSchema>;

/** Fold the legacy keyword/category/tags shape into conditions/actions. */
function normalizeInput(b: RuleInput) {
  const conditions = [...b.conditions];
  const actions = [...b.actions];
  if (conditions.length === 0 && b.matchKeyword?.trim()) {
    conditions.push({ field: 'description', operator: 'contains', value: b.matchKeyword.trim() });
  }
  if (actions.length === 0) {
    if (b.categoryId) actions.push({ type: 'set_category', value: b.categoryId });
    if (b.autoTags?.length) actions.push({ type: 'add_tags', values: b.autoTags });
  }
  const firstText = conditions.find((c) => (c.field === 'description' || c.field === 'notes') && typeof c.value === 'string');
  const firstCat = actions.find((a) => a.type === 'set_category')?.value ?? null;
  const tagAction = actions.find((a) => a.type === 'add_tags');
  return {
    conditions, actions,
    // keep legacy columns meaningful for older readers
    matchKeyword: (firstText?.value as string | undefined) ?? b.matchKeyword ?? '',
    categoryId: firstCat,
    autoTags: JSON.stringify(tagAction?.values ?? []),
  };
}

function validateRule(conditions: unknown[], actions: unknown[]) {
  if (conditions.length === 0) return 'Add at least one condition';
  if (actions.length === 0) return 'Add at least one action';
  return null;
}

const ruleRoutes: FastifyPluginAsync = async (fastify) => {
  const owned = (userId: string, id: string) =>
    db.select().from(automationRules).where(and(eq(automationRules.id, id), eq(automationRules.userId, userId))).get();

  const present = (r: typeof automationRules.$inferSelect) => {
    const def = rowToRule(r);
    const cat = r.categoryId ? db.select({ name: categories.name }).from(categories).where(eq(categories.id, r.categoryId)).get() : null;
    return {
      ...def,
      matchKeyword: r.matchKeyword,
      categoryId: r.categoryId,
      categoryName: cat?.name ?? null,
      autoTags: def.actions.find((a) => a.type === 'add_tags')?.values ?? [],
      matchCount: r.matchCount ?? 0,
      lastMatchedAt: r.lastMatchedAt ?? null,
      createdAt: r.createdAt,
    };
  };

  // GET /api/rules
  fastify.get('/', async (request, reply) => {
    const rows = db.select().from(automationRules).where(eq(automationRules.userId, request.userId)).all();
    const out = rows.map(present).sort((a, b) => a.priority - b.priority || a.createdAt.localeCompare(b.createdAt));
    return reply.send(out);
  });

  // POST /api/rules
  fastify.post('/', async (request, reply) => {
    const body = RuleSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
    const n = normalizeInput(body.data);
    const err = validateRule(n.conditions, n.actions);
    if (err) return reply.code(400).send({ error: err });

    const maxPri = sqlite.prepare('SELECT max(priority) AS p FROM automation_rules WHERE user_id = ?').get(request.userId) as { p: number | null };
    const id = generateId();
    db.insert(automationRules).values({
      id,
      userId: request.userId,
      name: body.data.name,
      matchMode: body.data.matchMode,
      conditions: JSON.stringify(n.conditions),
      actions: JSON.stringify(n.actions),
      priority: body.data.priority ?? (maxPri?.p ?? 0) + 10,
      overwrite: body.data.overwrite,
      stopProcessing: body.data.stopProcessing,
      isActive: body.data.isActive,
      matchKeyword: n.matchKeyword,
      categoryId: n.categoryId,
      autoTags: n.autoTags,
      createdAt: now(),
    }).run();
    return reply.code(201).send(present(owned(request.userId, id)!));
  });

  // PUT /api/rules/:id
  fastify.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = owned(request.userId, id);
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    const raw = (request.body ?? {}) as Record<string, unknown>;
    // A toggle-only update ({ isActive }) shouldn't need the whole rule
    const isPartial = !('conditions' in raw) && !('actions' in raw) && !('matchKeyword' in raw);
    if (isPartial) {
      const p = RuleSchema.pick({ name: true, isActive: true, overwrite: true, stopProcessing: true, priority: true, matchMode: true })
        .partial().safeParse(raw);
      if (!p.success) return reply.code(400).send({ error: 'Invalid input', details: p.error.flatten() });
      const set = Object.fromEntries(Object.entries(p.data).filter(([, v]) => v !== undefined));
      if (Object.keys(set).length) db.update(automationRules).set(set).where(eq(automationRules.id, id)).run();
      return reply.send(present(owned(request.userId, id)!));
    }

    const body = RuleSchema.safeParse({ name: existing.name, ...raw });
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
    const n = normalizeInput(body.data);
    const err = validateRule(n.conditions, n.actions);
    if (err) return reply.code(400).send({ error: err });
    db.update(automationRules).set({
      name: body.data.name,
      matchMode: body.data.matchMode,
      conditions: JSON.stringify(n.conditions),
      actions: JSON.stringify(n.actions),
      ...(body.data.priority !== undefined ? { priority: body.data.priority } : {}),
      overwrite: body.data.overwrite,
      stopProcessing: body.data.stopProcessing,
      isActive: body.data.isActive,
      matchKeyword: n.matchKeyword,
      categoryId: n.categoryId,
      autoTags: n.autoTags,
    }).where(eq(automationRules.id, id)).run();
    return reply.send(present(owned(request.userId, id)!));
  });

  // POST /api/rules/preview — test an unsaved rule against history
  fastify.post('/preview', async (request, reply) => {
    const body = RuleSchema.partial({ name: true }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
    const n = normalizeInput({ name: 'preview', ...body.data } as RuleInput);
    const rule: RuleDef = {
      id: 'preview', name: 'preview', matchMode: body.data.matchMode ?? 'all',
      conditions: n.conditions as RuleDef['conditions'], actions: n.actions as RuleDef['actions'],
      priority: 0, overwrite: body.data.overwrite ?? false, stopProcessing: false, isActive: true,
    };
    return reply.send(previewRule(request.userId, rule, 12));
  });

  // POST /api/rules/reorder — { ids: string[] } in desired order
  fastify.post('/reorder', async (request, reply) => {
    const body = z.object({ ids: z.array(z.string()).max(500) }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });
    const stmt = sqlite.prepare('UPDATE automation_rules SET priority = ? WHERE id = ? AND user_id = ?');
    sqlite.transaction(() => body.data.ids.forEach((id, i) => stmt.run((i + 1) * 10, id, request.userId)))();
    return reply.send({ ok: true });
  });

  // POST /api/rules/apply-all — run every active rule over existing transactions
  fastify.post('/apply-all', async (request, reply) => {
    const result = applyRulesRetroactively(request.userId);
    return reply.send({ message: 'Rules applied to existing transactions', ...result });
  });

  // POST /api/rules/:id/apply — run one rule over existing transactions
  fastify.post('/:id/apply', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!owned(request.userId, id)) return reply.code(404).send({ error: 'Not found' });
    const result = applyRulesRetroactively(request.userId, [id]);
    return reply.send({ message: 'Rule applied to existing transactions', ...result });
  });

  // GET /api/rules/suggestions — payees you always file the same way, with no rule yet
  fastify.get('/suggestions', async (request, reply) => {
    const rows = sqlite.prepare(`
      WITH t AS (
        SELECT lower(trim(description)) AS pk, description, category_id, payment_method_id
        FROM transactions WHERE user_id = ?
      )
      SELECT t.pk, max(t.description) AS label, t.category_id AS cid, c.name AS cat, c.color,
             count(*) AS n,
             sum(count(*)) OVER (PARTITION BY t.pk) AS total,
             sum(CASE WHEN t.category_id IS NULL THEN 0 ELSE count(*) END) OVER (PARTITION BY t.pk) AS categorized
      FROM t LEFT JOIN categories c ON c.id = t.category_id
      GROUP BY t.pk, t.category_id
    `).all(request.userId) as { pk: string; label: string; cid: string | null; cat: string | null; color: string | null; n: number; total: number; categorized: number }[];

    const rules = loadActiveRules(request.userId);
    const best = new Map<string, (typeof rows)[number]>();
    for (const r of rows) {
      if (!r.cid) continue;
      const cur = best.get(r.pk);
      if (!cur || r.n > cur.n) best.set(r.pk, r);
    }
    const suggestions = [...best.values()]
      .filter((r) => r.total >= 3 && r.n / Math.max(1, r.categorized) >= 0.8)
      .map((r) => {
        const keyword = normText(r.label).split(' ').filter((w) => w.length > 1 && !/\d/.test(w)).slice(0, 3).join(' ');
        const covered = rules.some((rule) => ruleMatches(rule, {
          description: r.label, amount: 0, type: 'expense', tags: [], date: '2000-01-01',
        }));
        return {
          keyword, label: r.label, categoryId: r.cid, categoryName: r.cat, color: r.color,
          occurrences: r.total, consistent: r.n, uncategorized: r.total - r.categorized, covered,
        };
      })
      .filter((s) => s.keyword && !s.covered)
      .sort((a, b) => b.uncategorized - a.uncategorized || b.occurrences - a.occurrences)
      .slice(0, 6);

    // Uncategorized repeats with no category signal at all
    const loose = sqlite.prepare(`
      SELECT max(description) AS label, count(*) AS n FROM transactions
      WHERE user_id = ? AND category_id IS NULL
      GROUP BY lower(trim(description)) HAVING count(*) >= 3
      ORDER BY n DESC LIMIT 4
    `).all(request.userId) as { label: string; n: number }[];

    return reply.send({ suggestions, uncategorizedRepeats: loose.filter((l) => !suggestions.some((s) => s.label === l.label)) });
  });

  // DELETE /api/rules/:id
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    if (!owned(request.userId, id)) return reply.code(404).send({ error: 'Not found' });
    db.delete(automationRules).where(eq(automationRules.id, id)).run();
    return reply.code(204).send();
  });

  // Small lookup so the builder can show names for ids it doesn't know
  fastify.get('/lookups', async (request, reply) => {
    const cats = db.select({ id: categories.id, name: categories.name, color: categories.color, type: categories.type })
      .from(categories).where(eq(categories.userId, request.userId)).all();
    const pms = db.select({ id: paymentMethods.id, name: paymentMethods.name, color: paymentMethods.color })
      .from(paymentMethods).where(eq(paymentMethods.userId, request.userId)).all();
    return reply.send({ categories: cats, paymentMethods: pms });
  });
};

export default ruleRoutes;
