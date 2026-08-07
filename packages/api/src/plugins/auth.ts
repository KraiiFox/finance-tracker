import fp from 'fastify-plugin';
import { FastifyPluginAsync, FastifyRequest } from 'fastify';
import { db } from '../db/index.js';
import { apiKeys, users } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { hashToken } from '../utils/helpers.js';
import { now } from '../utils/helpers.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId: string;
    authMethod: 'jwt' | 'apikey';
  }
}

const authPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest('userId', '');
  fastify.decorateRequest('authMethod', 'jwt');

  fastify.addHook('preHandler', async (request: FastifyRequest, reply) => {
    const routeConfig = request.routeOptions?.config as { public?: boolean } | undefined;
    if (routeConfig?.public) return;

    // Try API Key auth first
    const apiKey = request.headers['x-api-key'] as string | undefined;
    if (apiKey) {
      const keyHash = hashToken(apiKey);
      const keyRecord = db.select({ id: apiKeys.id, userId: apiKeys.userId })
        .from(apiKeys)
        .where(eq(apiKeys.keyHash, keyHash))
        .get();

      if (!keyRecord) {
        return reply.code(401).send({ error: 'Invalid API key' });
      }

      // Update last used
      db.update(apiKeys).set({ lastUsedAt: now() }).where(eq(apiKeys.id, keyRecord.id)).run();

      request.userId = keyRecord.userId;
      request.authMethod = 'apikey';
      return;
    }

    // Try JWT auth
    try {
      await request.jwtVerify();
      const payload = request.user as { sub: string };
      request.userId = payload.sub;
      request.authMethod = 'jwt';
    } catch {
      return reply.code(401).send({ error: 'Unauthorized' });
    }
  });
};

export default fp(authPlugin, { name: 'auth' });
