import { z } from 'zod';
import { db } from '../db/index.js';
import { transactions, categories, settings } from '../db/schema.js';
import { eq, and, desc, gte, lte, like, sql } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';
import { triggerWebhooks } from '../services/webhooks.js';
const TransactionSchema = z.object({
    type: z.enum(['income', 'expense']),
    amount: z.number().positive(),
    currency: z.string().min(1).max(10).optional(),
    description: z.string().min(1).max(500),
    notes: z.string().max(2000).optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
    categoryId: z.string().optional().nullable(),
    tags: z.array(z.string()).default([]),
});
const transactionRoutes = async (fastify) => {
    // GET /api/transactions
    fastify.get('/', async (request, reply) => {
        const query = z.object({
            page: z.coerce.number().min(1).default(1),
            limit: z.coerce.number().min(1).max(200).default(50),
            type: z.enum(['income', 'expense']).optional(),
            categoryId: z.string().optional(),
            from: z.string().optional(),
            to: z.string().optional(),
            search: z.string().optional(),
            minAmount: z.coerce.number().optional(),
            maxAmount: z.coerce.number().optional(),
            tag: z.string().optional(),
            sortBy: z.enum(['date_desc', 'date_asc', 'amount_desc', 'amount_asc']).default('date_desc'),
        }).parse(request.query);
        const conditions = [eq(transactions.userId, request.userId)];
        if (query.type)
            conditions.push(eq(transactions.type, query.type));
        if (query.categoryId)
            conditions.push(eq(transactions.categoryId, query.categoryId));
        if (query.from)
            conditions.push(gte(transactions.date, query.from));
        if (query.to)
            conditions.push(lte(transactions.date, query.to));
        if (query.search)
            conditions.push(like(transactions.description, `%${query.search}%`));
        if (query.minAmount !== undefined)
            conditions.push(gte(transactions.amount, query.minAmount));
        if (query.maxAmount !== undefined)
            conditions.push(lte(transactions.amount, query.maxAmount));
        if (query.tag)
            conditions.push(like(transactions.tags, `%${query.tag}%`));
        const offset = (query.page - 1) * query.limit;
        let orderByClause = [desc(transactions.date), desc(transactions.createdAt)];
        if (query.sortBy === 'date_asc')
            orderByClause = [sql `${transactions.date} ASC`, sql `${transactions.createdAt} ASC`];
        else if (query.sortBy === 'amount_desc')
            orderByClause = [desc(transactions.amount)];
        else if (query.sortBy === 'amount_asc')
            orderByClause = [sql `${transactions.amount} ASC`];
        const [rows, countResult] = await Promise.all([
            db.select({
                id: transactions.id,
                type: transactions.type,
                amount: transactions.amount,
                currency: transactions.currency,
                description: transactions.description,
                notes: transactions.notes,
                date: transactions.date,
                tags: transactions.tags,
                categoryId: transactions.categoryId,
                categoryName: categories.name,
                categoryIcon: categories.icon,
                categoryColor: categories.color,
                createdAt: transactions.createdAt,
                updatedAt: transactions.updatedAt,
            })
                .from(transactions)
                .leftJoin(categories, eq(transactions.categoryId, categories.id))
                .where(and(...conditions))
                .orderBy(...orderByClause)
                .limit(query.limit)
                .offset(offset),
            db.select({ count: sql `count(*)` })
                .from(transactions)
                .where(and(...conditions)),
        ]);
        const total = countResult[0]?.count ?? 0;
        return reply.send({
            data: rows.map(r => ({ ...r, tags: JSON.parse(r.tags) })),
            pagination: {
                page: query.page,
                limit: query.limit,
                total,
                totalPages: Math.ceil(total / query.limit),
            },
        });
    });
    // POST /api/transactions
    fastify.post('/', async (request, reply) => {
        const body = TransactionSchema.safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const id = generateId();
        const ts = now();
        const { tags, ...rest } = body.data;
        const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
        const defaultCurrency = userSetting?.currency || 'USD';
        const txCurrency = body.data.currency || defaultCurrency;
        db.insert(transactions).values({
            id,
            userId: request.userId,
            ...rest,
            currency: txCurrency,
            tags: JSON.stringify(tags),
            createdAt: ts,
            updatedAt: ts,
        }).run();
        const created = db.select().from(transactions).where(eq(transactions.id, id)).get();
        await triggerWebhooks(request.userId, 'transaction.created', { ...created, tags });
        return reply.code(201).send({ ...created, tags });
    });
    // GET /api/transactions/:id
    fastify.get('/:id', async (request, reply) => {
        const { id } = request.params;
        const row = db.select().from(transactions)
            .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
            .get();
        if (!row)
            return reply.code(404).send({ error: 'Not found' });
        return reply.send({ ...row, tags: JSON.parse(row.tags) });
    });
    // PUT /api/transactions/:id
    fastify.put('/:id', async (request, reply) => {
        const { id } = request.params;
        const body = TransactionSchema.partial().safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const existing = db.select().from(transactions)
            .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        const { tags, ...rest } = body.data;
        db.update(transactions).set({
            ...rest,
            ...(tags !== undefined ? { tags: JSON.stringify(tags) } : {}),
            updatedAt: now(),
        }).where(eq(transactions.id, id)).run();
        const updated = db.select().from(transactions).where(eq(transactions.id, id)).get();
        await triggerWebhooks(request.userId, 'transaction.updated', updated);
        return reply.send({ ...updated, tags: JSON.parse(updated.tags) });
    });
    // DELETE /api/transactions/:id
    fastify.delete('/:id', async (request, reply) => {
        const { id } = request.params;
        const existing = db.select().from(transactions)
            .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        db.delete(transactions).where(eq(transactions.id, id)).run();
        await triggerWebhooks(request.userId, 'transaction.deleted', { id });
        return reply.code(204).send();
    });
};
export default transactionRoutes;
//# sourceMappingURL=transactions.js.map