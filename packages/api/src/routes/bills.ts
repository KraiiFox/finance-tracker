import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { recurringBills, transactions, categories, paymentMethods, settings } from '../db/schema.js';
import { eq, and, desc } from 'drizzle-orm';
import { generateId, now, addPeriod } from '../utils/helpers.js';
import { applyRulesForNewTransaction } from '../services/automation.js';
import { triggerWebhooks } from '../services/webhooks.js';

const BillSchema = z.object({
  name: z.string().min(1).max(200),
  amount: z.number().positive(),
  currency: z.string().min(1).max(10).optional(),
  frequency: z.enum(['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly']),
  nextDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  categoryId: z.string().optional().nullable(),
  paymentMethodId: z.string().optional().nullable(),
  notes: z.string().max(2000).optional(),
  isActive: z.boolean().default(true),
  autoLog: z.boolean().default(false),
});

const billRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/bills
  fastify.get('/', async (request, reply) => {
    const rows = db.select({
      id: recurringBills.id,
      name: recurringBills.name,
      amount: recurringBills.amount,
      currency: recurringBills.currency,
      frequency: recurringBills.frequency,
      nextDueDate: recurringBills.nextDueDate,
      lastPaidDate: recurringBills.lastPaidDate,
      notes: recurringBills.notes,
      isActive: recurringBills.isActive,
      autoLog: recurringBills.autoLog,
      categoryId: recurringBills.categoryId,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      paymentMethodId: recurringBills.paymentMethodId,
      paymentMethodName: paymentMethods.name,
      paymentMethodIcon: paymentMethods.icon,
      paymentMethodColor: paymentMethods.color,
      createdAt: recurringBills.createdAt,
      updatedAt: recurringBills.updatedAt,
    })
      .from(recurringBills)
      .leftJoin(categories, eq(recurringBills.categoryId, categories.id))
      .leftJoin(paymentMethods, eq(recurringBills.paymentMethodId, paymentMethods.id))
      .where(eq(recurringBills.userId, request.userId))
      .orderBy(recurringBills.nextDueDate)
      .all();

    return reply.send(rows);
  });

  // POST /api/bills
  fastify.post('/', async (request, reply) => {
    const body = BillSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const id = generateId();
    const ts = now();
    const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
    const defaultCurrency = userSetting?.currency || 'USD';
    const billCurrency = body.data.currency || defaultCurrency;

    db.insert(recurringBills).values({
      id,
      userId: request.userId,
      ...body.data,
      currency: billCurrency,
      createdAt: ts,
      updatedAt: ts,
    }).run();

    const created = db.select().from(recurringBills).where(eq(recurringBills.id, id)).get()!;
    await triggerWebhooks(request.userId, 'bill.created', created);
    return reply.code(201).send(created);
  });

  // GET /api/bills/:id
  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.select().from(recurringBills)
      .where(and(eq(recurringBills.id, id), eq(recurringBills.userId, request.userId)))
      .get();
    if (!row) return reply.code(404).send({ error: 'Not found' });
    return reply.send(row);
  });

  // PUT /api/bills/:id
  fastify.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = BillSchema.partial().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const existing = db.select().from(recurringBills)
      .where(and(eq(recurringBills.id, id), eq(recurringBills.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    db.update(recurringBills).set({
      ...body.data,
      updatedAt: now(),
    }).where(eq(recurringBills.id, id)).run();

    const updated = db.select().from(recurringBills).where(eq(recurringBills.id, id)).get()!;
    await triggerWebhooks(request.userId, 'bill.updated', updated);
    return reply.send(updated);
  });

  // DELETE /api/bills/:id
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.select().from(recurringBills)
      .where(and(eq(recurringBills.id, id), eq(recurringBills.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    db.delete(recurringBills).where(eq(recurringBills.id, id)).run();
    await triggerWebhooks(request.userId, 'bill.deleted', { id });
    return reply.code(204).send();
  });

  // POST /api/bills/:id/pay — Mark bill as paid
  fastify.post('/:id/pay', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = z.object({
      paidDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional(),
    }).safeParse(request.body ?? {});

    const bill = db.select().from(recurringBills)
      .where(and(eq(recurringBills.id, id), eq(recurringBills.userId, request.userId)))
      .get();
    if (!bill) return reply.code(404).send({ error: 'Not found' });

    const payDate = body.success && body.data.paidDate ? body.data.paidDate : new Date().toISOString().slice(0, 10);
    const nextDue = addPeriod(new Date(bill.nextDueDate), bill.frequency);

    db.update(recurringBills).set({
      lastPaidDate: payDate,
      nextDueDate: nextDue.toISOString().slice(0, 10),
      updatedAt: now(),
    }).where(eq(recurringBills.id, id)).run();

    const txId = generateId();
    const ts = now();
    const auto = applyRulesForNewTransaction(request.userId, {
      description: `${bill.name} (recurring)`, amount: bill.amount, type: 'expense', currency: bill.currency,
      categoryId: bill.categoryId, paymentMethodId: bill.paymentMethodId, tags: ['recurring', 'bill'], date: payDate,
    }, { category: !!bill.categoryId, paymentMethod: !!bill.paymentMethodId });
    db.insert(transactions).values({
      id: txId,
      userId: request.userId,
      categoryId: auto.draft.categoryId ?? null,
      paymentMethodId: auto.draft.paymentMethodId ?? null,
      type: auto.draft.type,
      amount: bill.amount,
      currency: bill.currency,
      description: auto.draft.description,
      notes: auto.draft.notes ?? null,
      date: payDate,
      tags: JSON.stringify(auto.draft.tags),
      createdAt: ts,
      updatedAt: ts,
    }).run();
    await auto.afterInsert(txId);

    await triggerWebhooks(request.userId, 'bill.paid', { billId: id, transactionId: txId, amount: bill.amount });
    const updatedBill = db.select().from(recurringBills).where(eq(recurringBills.id, id)).get()!;
    return reply.send({ bill: updatedBill, transactionId: txId });
  });
};

export default billRoutes;
