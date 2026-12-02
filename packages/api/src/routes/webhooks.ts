import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { webhooks } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { generateId, now, generateWebhookSecret, safeJsonParse } from '../utils/helpers.js';
import { sendWebhook } from '../services/webhooks.js';
import { validateOutboundUrl } from '../services/outbound.js';
import { encryptField, webhookSecretContext } from '../services/fieldCrypto.js';

const WebhookSchema = z.object({
  name: z.string().min(1).max(200),
  url: z.string().url(),
  events: z.array(z.enum(['transaction.created', 'transaction.updated', 'transaction.deleted', 'bill.created', 'bill.paid', 'rule.matched'])),
  isActive: z.boolean().default(true),
});

const webhookRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/', async (request, reply) => {
    const rows = db.select({
      id: webhooks.id, name: webhooks.name, url: webhooks.url,
      events: webhooks.events, isActive: webhooks.isActive,
      lastTriggeredAt: webhooks.lastTriggeredAt, createdAt: webhooks.createdAt,
    }).from(webhooks).where(eq(webhooks.userId, request.userId)).all();
    return reply.send(rows.map(r => ({ ...r, events: safeJsonParse<string[]>(r.events, []) })));
  });

  fastify.post('/', async (request, reply) => {
    const body = WebhookSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const urlError = await validateOutboundUrl(body.data.url, request.role === 'admin' || process.env.ALLOW_PRIVATE_OUTBOUND === 'true');
    if (urlError) return reply.code(400).send({ error: `Webhook URL rejected: ${urlError}` });

    const id = generateId();
    const secret = generateWebhookSecret();
    db.insert(webhooks).values({
      id, userId: request.userId, ...body.data,
      events: JSON.stringify(body.data.events),
      // Stored encrypted; the plaintext is returned once below
      secret: encryptField(secret, webhookSecretContext(id)), createdAt: now(),
    }).run();

    const created = db.select().from(webhooks).where(eq(webhooks.id, id)).get()!;
    return reply.code(201).send({ ...created, events: body.data.events, secret });
  });

  fastify.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = WebhookSchema.partial().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    if (body.data.url) {
      const urlError = await validateOutboundUrl(body.data.url, request.role === 'admin' || process.env.ALLOW_PRIVATE_OUTBOUND === 'true');
      if (urlError) return reply.code(400).send({ error: `Webhook URL rejected: ${urlError}` });
    }

    const existing = db.select().from(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.userId, request.userId))).get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    const { events: eventsArr, ...restData } = body.data;
    const updateData: Record<string, unknown> = { ...restData };
    if (eventsArr) updateData.events = JSON.stringify(eventsArr);
    db.update(webhooks).set(updateData as Parameters<typeof db.update>[0] extends never ? never : any).where(eq(webhooks.id, id)).run();
    const updated = db.select().from(webhooks).where(eq(webhooks.id, id)).get()!;
    const { secret: _secret, ...publicHook } = updated; // never return the signing secret after creation
    return reply.send({ ...publicHook, events: safeJsonParse<string[]>(updated.events, []) });
  });

  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.select().from(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.userId, request.userId))).get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });
    db.delete(webhooks).where(eq(webhooks.id, id)).run();
    return reply.code(204).send();
  });

  fastify.post('/:id/test', async (request, reply) => {
    const { id } = request.params as { id: string };
    const hook = db.select().from(webhooks).where(and(eq(webhooks.id, id), eq(webhooks.userId, request.userId))).get();
    if (!hook) return reply.code(404).send({ error: 'Not found' });
    const success = await sendWebhook(hook, 'webhook.test', { message: 'This is a test webhook from Finance Tracker', timestamp: new Date().toISOString() });
    return reply.send({ success });
  });
};

export default webhookRoutes;
