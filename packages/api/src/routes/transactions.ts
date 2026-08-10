import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { transactions, categories, paymentMethods, settings } from '../db/schema.js';
import { eq, and, desc, gte, lte, like, sql } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';
import { triggerWebhooks } from '../services/webhooks.js';
import { evaluateAutomationRules } from '../services/automation.js';

const TransactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.number().positive(),
  currency: z.string().min(1).max(10).optional(),
  description: z.string().min(1).max(500),
  notes: z.string().max(2000).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  categoryId: z.string().optional().nullable(),
  paymentMethodId: z.string().optional().nullable(),
  tags: z.array(z.string()).default([]),
});

const transactionRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/transactions
  fastify.get('/', async (request, reply) => {
    const query = z.object({
      page: z.coerce.number().min(1).default(1),
      limit: z.coerce.number().min(1).max(200).default(50),
      type: z.enum(['income', 'expense']).optional(),
      categoryId: z.string().optional(),
      paymentMethodId: z.string().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      search: z.string().optional(),
      minAmount: z.coerce.number().optional(),
      maxAmount: z.coerce.number().optional(),
      tag: z.string().optional(),
      sortBy: z.enum(['date_desc', 'date_asc', 'amount_desc', 'amount_asc']).default('date_desc'),
    }).parse(request.query);

    const conditions = [eq(transactions.userId, request.userId)];
    if (query.type) conditions.push(eq(transactions.type, query.type));
    if (query.categoryId) conditions.push(eq(transactions.categoryId, query.categoryId));
    if (query.paymentMethodId) conditions.push(eq(transactions.paymentMethodId, query.paymentMethodId));
    if (query.from) conditions.push(gte(transactions.date, query.from));
    if (query.to) conditions.push(lte(transactions.date, query.to));
    if (query.search) conditions.push(like(transactions.description, `%${query.search}%`));
    if (query.minAmount !== undefined) conditions.push(gte(transactions.amount, query.minAmount));
    if (query.maxAmount !== undefined) conditions.push(lte(transactions.amount, query.maxAmount));
    if (query.tag) conditions.push(like(transactions.tags, `%${query.tag}%`));

    const offset = (query.page - 1) * query.limit;

    let orderByClause = [desc(transactions.date), desc(transactions.createdAt)];
    if (query.sortBy === 'date_asc') orderByClause = [sql`${transactions.date} ASC`, sql`${transactions.createdAt} ASC` as any];
    else if (query.sortBy === 'amount_desc') orderByClause = [desc(transactions.amount)];
    else if (query.sortBy === 'amount_asc') orderByClause = [sql`${transactions.amount} ASC` as any];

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
        paymentMethodId: transactions.paymentMethodId,
        paymentMethodName: paymentMethods.name,
        paymentMethodIcon: paymentMethods.icon,
        paymentMethodColor: paymentMethods.color,
        createdAt: transactions.createdAt,
        updatedAt: transactions.updatedAt,
      })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
        .where(and(...conditions))
        .orderBy(...orderByClause)
        .limit(query.limit)
        .offset(offset),
      db.select({ count: sql<number>`count(*)` })
        .from(transactions)
        .where(and(...conditions)),
    ]);

    const total = countResult[0]?.count ?? 0;

    return reply.send({
      data: rows.map(r => ({ ...r, tags: JSON.parse(r.tags as string) })),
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
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const id = generateId();
    const ts = now();
    const { tags: initialTags, categoryId: initialCatId, description, notes, ...rest } = body.data;

    // Evaluate automation rules for keyword matches
    const autoRes = evaluateAutomationRules(request.userId, description, notes, initialCatId, initialTags);
    const finalCatId = autoRes.categoryId || null;
    const finalTags = autoRes.tags;

    const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
    const defaultCurrency = userSetting?.currency || 'USD';
    const txCurrency = body.data.currency || defaultCurrency;

    db.insert(transactions).values({
      id,
      userId: request.userId,
      description,
      notes,
      categoryId: finalCatId,
      ...rest,
      currency: txCurrency,
      tags: JSON.stringify(finalTags),
      createdAt: ts,
      updatedAt: ts,
    }).run();

    const created = db.select().from(transactions).where(eq(transactions.id, id)).get()!;
    await triggerWebhooks(request.userId, 'transaction.created', { ...created, tags: finalTags });

    return reply.code(201).send({ ...created, tags: finalTags });
  });

  // GET /api/transactions/:id
  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.select({
      id: transactions.id,
      userId: transactions.userId,
      categoryId: transactions.categoryId,
      paymentMethodId: transactions.paymentMethodId,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      description: transactions.description,
      notes: transactions.notes,
      date: transactions.date,
      tags: transactions.tags,
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
      paymentMethodName: paymentMethods.name,
      paymentMethodIcon: paymentMethods.icon,
      paymentMethodColor: paymentMethods.color,
    })
      .from(transactions)
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
      .get();

    if (!row) return reply.code(404).send({ error: 'Not found' });
    return reply.send({ ...row, tags: JSON.parse(row.tags as string) });
  });

  // PUT /api/transactions/:id
  fastify.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = TransactionSchema.partial().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const existing = db.select().from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    const description = body.data.description ?? existing.description;
    const notes = body.data.notes !== undefined ? body.data.notes : existing.notes;
    const categoryId = body.data.categoryId !== undefined ? body.data.categoryId : existing.categoryId;
    let currentTags: string[] = [];
    try {
      currentTags = body.data.tags !== undefined ? body.data.tags : JSON.parse(existing.tags as string || '[]');
    } catch {}

    const autoRes = evaluateAutomationRules(request.userId, description, notes, categoryId, currentTags);

    const { tags, ...rest } = body.data;
    db.update(transactions).set({
      ...rest,
      categoryId: autoRes.categoryId || null,
      tags: JSON.stringify(autoRes.tags),
      updatedAt: now(),
    }).where(eq(transactions.id, id)).run();

    const updated = db.select().from(transactions).where(eq(transactions.id, id)).get()!;
    await triggerWebhooks(request.userId, 'transaction.updated', updated);
    return reply.send({ ...updated, tags: JSON.parse(updated.tags as string) });
  });

  // DELETE /api/transactions/:id
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.select().from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    db.delete(transactions).where(eq(transactions.id, id)).run();
    await triggerWebhooks(request.userId, 'transaction.deleted', { id });
    return reply.code(204).send();
  });
};

export default transactionRoutes;
