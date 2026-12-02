import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { settings, transactions, recurringBills } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { now } from '../utils/helpers.js';
import { validateOutboundUrl } from '../services/outbound.js';
import { encryptField, aiKeyContext } from '../services/fieldCrypto.js';

const SettingsSchema = z.object({
  currency: z.string().min(1).max(10).optional(),
  locale: z.string().optional(),
  theme: z.enum(['dark', 'light']).optional(),
  aiProvider: z.string().optional().nullable(),
  aiEndpoint: z.string().url().optional().nullable(),
  aiModel: z.string().optional().nullable(),
  aiApiKey: z.string().optional().nullable(),
  timezone: z.string().optional(),
  firstDayOfWeek: z.number().min(0).max(6).optional(),
  notificationsEnabled: z.boolean().optional(),
});

const settingsRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/settings
  fastify.get('/', async (request, reply) => {
    const row = db.select().from(settings).where(eq(settings.userId, request.userId)).get();
    if (!row) return reply.code(404).send({ error: 'Settings not found' });
    // Mask AI API key
    const masked = { ...row, aiApiKey: row.aiApiKey ? '***masked***' : null };
    return reply.send(masked);
  });

  // PUT /api/settings
  fastify.put('/', async (request, reply) => {
    const body = SettingsSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const existing = db.select().from(settings).where(eq(settings.userId, request.userId)).get();
    if (!existing) return reply.code(404).send({ error: 'Settings not found' });

    // If aiApiKey is '***masked***', don't update it
    const updateData = { ...body.data };
    if (updateData.aiApiKey === '***masked***') delete updateData.aiApiKey;
    // Encrypt the AI provider key at rest
    else if (typeof updateData.aiApiKey === 'string') {
      updateData.aiApiKey = updateData.aiApiKey.trim()
        ? encryptField(updateData.aiApiKey.trim(), aiKeyContext(request.userId))
        : null;
    }

    if (updateData.aiEndpoint) {
      const urlError = await validateOutboundUrl(updateData.aiEndpoint, request.role === 'admin' || process.env.ALLOW_PRIVATE_OUTBOUND === 'true');
      if (urlError) return reply.code(400).send({ error: `AI endpoint rejected: ${urlError}` });
    }

    db.update(settings).set({ ...updateData, updatedAt: now() }).where(eq(settings.userId, request.userId)).run();

    const updated = db.select().from(settings).where(eq(settings.userId, request.userId)).get()!;
    return reply.send({ ...updated, aiApiKey: updated.aiApiKey ? '***masked***' : null });
  });
};

export default settingsRoutes;
