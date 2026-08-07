import { z } from 'zod';
import { db } from '../db/index.js';
import { apiKeys } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { generateId, generateApiKey, hashToken, now } from '../utils/helpers.js';
const apiKeyRoutes = async (fastify) => {
    // GET /api/api-keys
    fastify.get('/', async (request, reply) => {
        // Only allowed via JWT auth, not API key itself
        if (request.authMethod === 'apikey') {
            return reply.code(403).send({ error: 'Cannot manage API keys via API key auth' });
        }
        const rows = db.select({
            id: apiKeys.id,
            name: apiKeys.name,
            lastUsedAt: apiKeys.lastUsedAt,
            createdAt: apiKeys.createdAt,
        }).from(apiKeys).where(eq(apiKeys.userId, request.userId)).all();
        return reply.send(rows);
    });
    // POST /api/api-keys
    fastify.post('/', async (request, reply) => {
        if (request.authMethod === 'apikey') {
            return reply.code(403).send({ error: 'Cannot create API keys via API key auth' });
        }
        const body = z.object({ name: z.string().min(1).max(100) }).safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input' });
        const rawKey = generateApiKey();
        const keyHash = hashToken(rawKey);
        const id = generateId();
        db.insert(apiKeys).values({
            id,
            userId: request.userId,
            name: body.data.name,
            keyHash,
            createdAt: now(),
        }).run();
        // Return raw key only once
        return reply.code(201).send({
            id,
            name: body.data.name,
            key: rawKey,
            createdAt: now(),
            warning: 'Store this key securely. It will not be shown again.',
        });
    });
    // DELETE /api/api-keys/:id
    fastify.delete('/:id', async (request, reply) => {
        if (request.authMethod === 'apikey') {
            return reply.code(403).send({ error: 'Cannot delete API keys via API key auth' });
        }
        const { id } = request.params;
        const existing = db.select().from(apiKeys)
            .where(and(eq(apiKeys.id, id), eq(apiKeys.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        db.delete(apiKeys).where(eq(apiKeys.id, id)).run();
        return reply.code(204).send();
    });
};
export default apiKeyRoutes;
//# sourceMappingURL=apikeys.js.map