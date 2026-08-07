import { z } from 'zod';
import { db } from '../db/index.js';
import { webhooks } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { generateId, now, generateWebhookSecret } from '../utils/helpers.js';
import { sendWebhook } from '../services/webhooks.js';
const WebhookSchema = z.object({
    name: z.string().min(1).max(200),
    url: z.string().url(),
    events: z.array(z.enum(['transaction.created', 'transaction.updated', 'transaction.deleted', 'bill.created', 'bill.paid'])),
    isActive: z.boolean().default(true),
});
const webhookRoutes = async (fastify) => {
    fastify.get('/', async (request, reply) => {
        const rows = db.select({
            id: webhooks.id, name: webhooks.name, url: webhooks.url,
            events: webhooks.events, isActive: webhooks.isActive,
            lastTriggeredAt: webhooks.lastTriggeredAt, createdAt: webhooks.createdAt,
        }).from(webhooks).where(eq(webhooks.userId, request.userId)).all();
        return reply.send(rows.map(r => ({ ...r, events: JSON.parse(r.events) })));
    });
    fastify.post('/', async (request, reply) => {
        const body = WebhookSchema.safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const id = generateId();
        const secret = generateWebhookSecret();
        db.insert(webhooks).values({
            id, userId: request.userId, ...body.data,
            events: JSON.stringify(body.data.events),
            secret, createdAt: now(),
        }).run();
        const created = db.select().from(webhooks).where(eq(webhooks.id, id)).get();
        return reply.code(201).send({ ...created, events: body.data.events, secret });
    });
    fastify.put('/:id', async (request, reply) => {
        const { id } = request.params;
        const body = WebhookSchema.partial().safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input' });
        const existing = db.select().from(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.userId, request.userId))).get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        const { events: eventsArr, ...restData } = body.data;
        const updateData = { ...restData };
        if (eventsArr)
            updateData.events = JSON.stringify(eventsArr);
        db.update(webhooks).set(updateData).where(eq(webhooks.id, id)).run();
        const updated = db.select().from(webhooks).where(eq(webhooks.id, id)).get();
        return reply.send({ ...updated, events: JSON.parse(updated.events) });
    });
    fastify.delete('/:id', async (request, reply) => {
        const { id } = request.params;
        const existing = db.select().from(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.userId, request.userId))).get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        db.delete(webhooks).where(eq(webhooks.id, id)).run();
        return reply.code(204).send();
    });
    fastify.post('/:id/test', async (request, reply) => {
        const { id } = request.params;
        const hook = db.select().from(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.userId, request.userId))).get();
        if (!hook)
            return reply.code(404).send({ error: 'Not found' });
        const success = await sendWebhook(hook, 'webhook.test', { message: 'This is a test webhook from Finance Tracker', timestamp: new Date().toISOString() });
        return reply.send({ success });
    });
};
export default webhookRoutes;
//# sourceMappingURL=webhooks.js.map