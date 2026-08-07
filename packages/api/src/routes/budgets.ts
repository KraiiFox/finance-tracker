import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { budgets, transactions, categories } from '../db/schema.js';
import { eq, and, gte, lte } from 'drizzle-orm';
import { generateId, now, startOfPeriod, endOfPeriod } from '../utils/helpers.js';
import { getUserCurrency, sumIntoCurrency } from '../services/currency.js';

const BudgetSchema = z.object({
  name: z.string().min(1).max(200),
  amount: z.number().positive(),
  period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
  categoryId: z.string().optional().nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  endDate: z.string().optional().nullable(),
  isActive: z.boolean().default(true),
});

const budgetRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/budgets
  fastify.get('/', async (request, reply) => {
    const rows = db.select({
      id: budgets.id,
      name: budgets.name,
      amount: budgets.amount,
      period: budgets.period,
      startDate: budgets.startDate,
      endDate: budgets.endDate,
      isActive: budgets.isActive,
      categoryId: budgets.categoryId,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      createdAt: budgets.createdAt,
    })
      .from(budgets)
      .leftJoin(categories, eq(budgets.categoryId, categories.id))
      .where(eq(budgets.userId, request.userId))
      .all();

    // Calculate spent for each active budget efficiently.
    // First gather the date ranges needed, then run ONE aggregated query
    // instead of one query per budget (avoids N+1).
    const activeBudgets = rows.filter(b => b.isActive);
    if (activeBudgets.length > 0) {
      // We need to group by categoryId per period — fetch all relevant spending at once.
      // Since budgets can have different periods, we still need one query per unique
      // period/category combo but that is bounded and much cheaper than one per budget.
      const periodMap = new Map<string, { start: string; end: string }>();
      for (const budget of activeBudgets) {
        if (!periodMap.has(budget.period)) {
          periodMap.set(budget.period, {
            start: startOfPeriod(budget.period).toISOString().slice(0, 10),
            end: endOfPeriod(budget.period).toISOString().slice(0, 10),
          });
        }
      }

      // Build a lookup: `${period}:${categoryId|'all'}` -> spent amount
      const spentMap = new Map<string, number>();
      const userCurrency = await getUserCurrency(request.userId);
      for (const [period, { start, end }] of periodMap.entries()) {
        const rows = db.select({
          categoryId: transactions.categoryId,
          amount: transactions.amount,
          currency: transactions.currency,
        })
          .from(transactions)
          .where(and(
            eq(transactions.userId, request.userId),
            eq(transactions.type, 'expense'),
            gte(transactions.date, start),
            lte(transactions.date, end),
          ))
          .all();

        const byCategory = new Map<string | null, typeof rows>();
        for (const r of rows) {
          const list = byCategory.get(r.categoryId);
          if (list) list.push(r);
          else byCategory.set(r.categoryId, [r]);
        }

        const totalForPeriod = await sumIntoCurrency(rows, userCurrency);
        spentMap.set(`${period}:all`, totalForPeriod);
        for (const [categoryId, list] of byCategory.entries()) {
          const total = await sumIntoCurrency(list, userCurrency);
          spentMap.set(`${period}:${categoryId ?? 'null'}`, total);
        }
      }

      const enriched = rows.map(budget => {
        if (!budget.isActive) return { ...budget, spent: 0, remaining: budget.amount, percentage: 0 };

        const key = budget.categoryId
          ? `${budget.period}:${budget.categoryId}`
          : `${budget.period}:all`;
        const spent = spentMap.get(key) ?? 0;
        const remaining = Math.max(0, budget.amount - spent);
        const percentage = Math.min(100, Math.round((spent / budget.amount) * 100));
        return { ...budget, spent, remaining, percentage };
      });

      return reply.send(enriched);
    }

    // No active budgets — just return with zeroed spending fields
    const enriched = rows.map(budget => ({ ...budget, spent: 0, remaining: budget.amount, percentage: 0 }));
    return reply.send(enriched);
  });

  // POST /api/budgets
  fastify.post('/', async (request, reply) => {
    const body = BudgetSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const id = generateId();
    const ts = now();
    db.insert(budgets).values({ id, userId: request.userId, ...body.data, createdAt: ts, updatedAt: ts }).run();
    const created = db.select().from(budgets).where(eq(budgets.id, id)).get()!;
    return reply.code(201).send(created);
  });

  // PUT /api/budgets/:id
  fastify.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = BudgetSchema.partial().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const existing = db.select().from(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    db.update(budgets).set({ ...body.data, updatedAt: now() }).where(eq(budgets.id, id)).run();
    const updated = db.select().from(budgets).where(eq(budgets.id, id)).get()!;
    return reply.send(updated);
  });

  // DELETE /api/budgets/:id
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.select().from(budgets)
      .where(and(eq(budgets.id, id), eq(budgets.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });
    db.delete(budgets).where(eq(budgets.id, id)).run();
    return reply.code(204).send();
  });
};

export default budgetRoutes;
