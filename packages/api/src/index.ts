import 'dotenv/config';
import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyHelmet from '@fastify/helmet';
import fastifyJwt from '@fastify/jwt';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifySwagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import fp from 'fastify-plugin';

import { runMigrations } from './db/migrate.js';
import { seedDefaultUser } from './db/seed.js';
import authPlugin from './plugins/auth.js';
import monitorPlugin from './plugins/monitor.js';
import { startScheduler } from './services/scheduler.js';

import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import transactionRoutes from './routes/transactions.js';
import billRoutes from './routes/bills.js';
import categoryRoutes from './routes/categories.js';
import budgetRoutes from './routes/budgets.js';
import analyticsRoutes from './routes/analytics.js';
import apiKeyRoutes from './routes/apikeys.js';
import settingsRoutes from './routes/settings.js';
import webhookRoutes from './routes/webhooks.js';
import exportRoutes from './routes/export.js';
import aiRoutes from './routes/ai.js';
import ruleRoutes from './routes/rules.js';
import paymentMethodRoutes from './routes/paymentMethods.js';

const PORT = parseInt(process.env.PORT ?? '3001', 10);
const HOST = process.env.HOST ?? '0.0.0.0';
const JWT_SECRET = process.env.JWT_SECRET ?? 'CHANGE_THIS_SECRET_IN_PRODUCTION_USE_ENV_VAR';
const COOKIE_SECRET = process.env.COOKIE_SECRET ?? 'CHANGE_THIS_COOKIE_SECRET_IN_PRODUCTION';

async function buildApp() {
  const fastify = Fastify({
    logger: {
      level: process.env.LOG_LEVEL ?? 'info',
      transport: process.env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined,
    },
  });

  // Security headers
  await fastify.register(fastifyHelmet, {
    contentSecurityPolicy: false, // handled by frontend
    crossOriginEmbedderPolicy: false,
  });

  // CORS — allow requests from any host/IP on local network
  await fastify.register(fastifyCors, {
    origin: process.env.FRONTEND_URL ?? true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // Rate limiting — global limit (generous for single-user/local use)
  await fastify.register(fastifyRateLimit, {
    max: 1000,
    timeWindow: '1 minute',
    onExceeding: (request) =>
      request.log.warn({ url: request.url, ip: request.ip }, 'rate limit 80% reached'),
    onExceeded: (request) =>
      request.log.error({ url: request.url, ip: request.ip }, 'rate limit exceeded'),
  });

  // Cookies
  await fastify.register(fastifyCookie, {
    secret: COOKIE_SECRET,
  });

  // JWT
  await fastify.register(fastifyJwt, {
    secret: JWT_SECRET,
    sign: { algorithm: 'HS256' },
  });

  // OpenAPI docs
  await fastify.register(fastifySwagger, {
    openapi: {
      info: {
        title: 'Finance Tracker API',
        description: 'Personal Finance Tracker REST API',
        version: '1.0.0',
      },
      components: {
        securitySchemes: {
          bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
          apiKey: { type: 'apiKey', in: 'header', name: 'x-api-key' },
        },
      },
      security: [{ bearerAuth: [] }, { apiKey: [] }],
    },
  });

  await fastify.register(fastifySwaggerUi, {
    routePrefix: '/api/docs',
    uiConfig: { docExpansion: 'list', deepLinking: true },
  });

  // Auth plugin (guards all routes unless marked public)
  await fastify.register(fp(authPlugin));

  // Request monitor/tracer (GET /api/requests + per-minute stats log)
  await fastify.register(monitorPlugin);

  // Routes — auth has a tighter rate limit applied inside the plugin (10 req/min per IP)
  await fastify.register(authRoutes, { prefix: '/api/auth' });
  await fastify.register(userRoutes, { prefix: '/api/users' });
  await fastify.register(transactionRoutes, { prefix: '/api/transactions' });
  await fastify.register(billRoutes, { prefix: '/api/bills' });
  await fastify.register(categoryRoutes, { prefix: '/api/categories' });
  await fastify.register(budgetRoutes, { prefix: '/api/budgets' });
  await fastify.register(analyticsRoutes, { prefix: '/api/analytics' });
  await fastify.register(apiKeyRoutes, { prefix: '/api/api-keys' });
  await fastify.register(settingsRoutes, { prefix: '/api/settings' });
  await fastify.register(webhookRoutes, { prefix: '/api/webhooks' });
  await fastify.register(exportRoutes, { prefix: '/api/export' });
  await fastify.register(aiRoutes, { prefix: '/api/ai' });
  await fastify.register(ruleRoutes, { prefix: '/api/rules' });
  await fastify.register(paymentMethodRoutes, { prefix: '/api/payment-methods' });

  // Health check (public)
  fastify.get('/api/health', { config: { public: true } }, async () => ({
    status: 'ok',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  }));

  return fastify;
}

async function main() {
  try {
    // Run migrations before anything else so the schema is ready
    await runMigrations();

    // Seed initial user if not exists
    const initUsername = process.env.INIT_USERNAME ?? 'admin';
    const initPassword = process.env.INIT_PASSWORD ?? 'changeme123';
    await seedDefaultUser(initUsername, initPassword);

    const app = await buildApp();
    await app.listen({ port: PORT, host: HOST });
    console.log(`Finance Tracker API running on http://${HOST}:${PORT}`);
    console.log(`API Docs: http://${HOST}:${PORT}/api/docs`);

    startScheduler();
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

main();
