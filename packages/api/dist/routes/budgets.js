import { z } from 'zod';
import { db } from '../db/index.js';
import { budgets, transactions, categories } from '../db/schema.js';
import { eq, and, gte, lte, sql } from 'drizzle-orm';
import { generateId, now, startOfPeriod, endOfPeriod } from '../utils/helpers.js';
const BudgetSchema = z.object({
    name: z.string().min(1).max(200),
    amount: z.number().positive(),
    period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
    categoryId: z.string().optional().nullable(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
    endDate: z.string().optional().nullable(),
    isActive: z.boolean().default(true),
});
const budgetRoutes = async (fastify) => {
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
        // Calculate spent for each active budget
        const enriched = rows.map(budget => {
            if (!budget.isActive)
                return { ...budget, spent: 0, remaining: budget.amount, percentage: 0 };
            const start = startOfPeriod(budget.period).toISOString().slice(0, 10);
            const end = endOfPeriod(budget.period).toISOString().slice(0, 10);
            const conditions = [
                eq(transactions.userId, request.userId),
                eq(transactions.type, 'expense'),
                gte(transactions.date, start),
                lte(transactions.date, end),
            ];
            if (budget.categoryId)
                conditions.push(eq(transactions.categoryId, budget.categoryId));
            const result = db.select({ total: sql `COALESCE(SUM(amount), 0)` })
                .from(transactions)
                .where(and(...conditions))
                .get();
            const spent = result?.total ?? 0;
            const remaining = Math.max(0, budget.amount - spent);
            const percentage = Math.min(100, Math.round((spent / budget.amount) * 100));
            return { ...budget, spent, remaining, percentage };
        });
        return reply.send(enriched);
    });
    // POST /api/budgets
    fastify.post('/', async (request, reply) => {
        const body = BudgetSchema.safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const id = generateId();
        const ts = now();
        db.insert(budgets).values({ id, userId: request.userId, ...body.data, createdAt: ts, updatedAt: ts }).run();
        const created = db.select().from(budgets).where(eq(budgets.id, id)).get();
        return reply.code(201).send(created);
    });
    // PUT /api/budgets/:id
    fastify.put('/:id', async (request, reply) => {
        const { id } = request.params;
        const body = BudgetSchema.partial().safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const existing = db.select().from(budgets)
            .where(and(eq(budgets.id, id), eq(budgets.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        db.update(budgets).set({ ...body.data, updatedAt: now() }).where(eq(budgets.id, id)).run();
        const updated = db.select().from(budgets).where(eq(budgets.id, id)).get();
        return reply.send(updated);
    });
    // DELETE /api/budgets/:id
    fastify.delete('/:id', async (request, reply) => {
        const { id } = request.params;
        const existing = db.select().from(budgets)
            .where(and(eq(budgets.id, id), eq(budgets.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        db.delete(budgets).where(eq(budgets.id, id)).run();
        return reply.code(204).send();
    });
};
export default budgetRoutes;
//# sourceMappingURL=budgets.js.map