import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { paymentMethods, transactions, recurringBills } from '../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';

const PaymentMethodSchema = z.object({
  name: z.string().min(1).max(100),
  icon: z.string().min(1).max(50).default('credit-card'),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#6366F1'),
  isDefault: z.boolean().default(false),
});

const paymentMethodRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/payment-methods
  fastify.get('/', async (request, reply) => {
    const rows = db.select().from(paymentMethods)
      .where(eq(paymentMethods.userId, request.userId))
      .orderBy(paymentMethods.name)
      .all();
    return reply.send(rows);
  });

  // POST /api/payment-methods
  fastify.post('/', async (request, reply) => {
    const body = PaymentMethodSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    if (body.data.isDefault) {
      db.update(paymentMethods)
        .set({ isDefault: false })
        .where(eq(paymentMethods.userId, request.userId))
        .run();
    }

    const id = generateId();
    db.insert(paymentMethods).values({
      id,
      userId: request.userId,
      ...body.data,
      createdAt: now(),
    }).run();

    const created = db.select().from(paymentMethods).where(eq(paymentMethods.id, id)).get()!;
    return reply.code(201).send(created);
  });

  // PUT /api/payment-methods/:id
  fastify.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = PaymentMethodSchema.partial().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const existing = db.select().from(paymentMethods)
      .where(and(eq(paymentMethods.id, id), eq(paymentMethods.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    if (body.data.isDefault) {
      db.update(paymentMethods)
        .set({ isDefault: false })
        .where(eq(paymentMethods.userId, request.userId))
        .run();
    }

    db.update(paymentMethods).set(body.data).where(eq(paymentMethods.id, id)).run();
    const updated = db.select().from(paymentMethods).where(eq(paymentMethods.id, id)).get()!;
    return reply.send(updated);
  });

  // DELETE /api/payment-methods/:id
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.select().from(paymentMethods)
      .where(and(eq(paymentMethods.id, id), eq(paymentMethods.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    db.delete(paymentMethods).where(eq(paymentMethods.id, id)).run();
    return reply.code(204).send();
  });
};

export default paymentMethodRoutes;
