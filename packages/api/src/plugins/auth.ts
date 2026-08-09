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
    role: 'admin' | 'user';
  }
}

const authPlugin: FastifyPluginAsync = async (fastify) => {
  fastify.decorateRequest('userId', '');
  fastify.decorateRequest('authMethod', 'jwt');
  fastify.decorateRequest('role', 'user');

  fastify.addHook('preHandler', async (request: FastifyRequest, reply) => {
    const routeConfig = request.routeOptions?.config as { public?: boolean; admin?: boolean } | undefined;
    if (routeConfig?.public) return;

    // Swagger/OpenAPI docs (endpoint metadata only — no user data)
    if (request.routeOptions?.url?.startsWith('/api/docs')) return;

    let authenticated = false;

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
      authenticated = true;
    }

    // Try JWT auth
    if (!authenticated) {
      try {
        await request.jwtVerify();
        const payload = request.user as { sub: string };
        request.userId = payload.sub;
        request.authMethod = 'jwt';
        authenticated = true;
      } catch {
        return reply.code(401).send({ error: 'Unauthorized' });
      }
    }

    // Load role + active state from DB (authoritative, immediate effect)
    const user = db.select({ role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, request.userId)).get();
    if (!user) return reply.code(401).send({ error: 'Unauthorized' });
    if (user.isActive === false) return reply.code(401).send({ error: 'Account disabled' });

    request.role = user.role;

    if (routeConfig?.admin && request.role !== 'admin') {
      return reply.code(403).send({ error: 'Admin access required' });
    }
  });
};

export default fp(authPlugin, { name: 'auth' });