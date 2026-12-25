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
import { initFieldCrypto, encryptLegacyPlaintext } from './services/fieldCrypto.js';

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
import importRoutes from './routes/import.js';
import aiRoutes from './routes/ai.js';
import ruleRoutes from './routes/rules.js';
import paymentMethodRoutes from './routes/paymentMethods.js';
import taxRoutes from './routes/tax.js';
import receiptRoutes from './routes/receipts.js';

const PORT = parseInt(process.env.PORT ?? '3001', 10);
const HOST = process.env.HOST ?? '0.0.0.0';

const isProduction = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET ?? (isProduction ? '' : 'CHANGE_THIS_SECRET_IN_PRODUCTION_USE_ENV_VAR');
const COOKIE_SECRET = process.env.COOKIE_SECRET ?? (isProduction ? '' : 'CHANGE_THIS_COOKIE_SECRET_IN_PRODUCTION');

// Reject missing, short, or well-known placeholder secrets (including the
// values shipped in .env.example and docker-compose.yml) in production.
const KNOWN_PLACEHOLDER_SECRETS = new Set([
  'CHANGE_THIS_SECRET_IN_PRODUCTION_USE_ENV_VAR',
  'CHANGE_THIS_COOKIE_SECRET_IN_PRODUCTION',
  'your-super-secret-jwt-key-change-in-production-minimum-32-chars',
  'your-cookie-secret-change-in-production-minimum-32-chars',
  'changeme',
]);

function secretProblem(value: string): string | null {
  if (!value) return 'is missing';
  if (KNOWN_PLACEHOLDER_SECRETS.has(value) || /change[-_ ]?(me|this|in[-_ ]production)/i.test(value)) {
    return 'is a placeholder value';
  }
  if (value.length < 32) return 'is shorter than 32 characters';
  return null;
}

for (const [name, value] of [['JWT_SECRET', JWT_SECRET], ['COOKIE_SECRET', COOKIE_SECRET]] as const) {
  const problem = secretProblem(value);
  if (!problem) continue;
  if (isProduction) {
    console.error(`FATAL ERROR: ${name} ${problem}. Generate one with: openssl rand -base64 48`);
    process.exit(1);
  }
  console.warn(`WARNING: ${name} ${problem}. Anyone who knows it can forge login sessions — set a random value before exposing this server.`);
}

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

  // CORS — allow frontend origins safely
  await fastify.register(fastifyCors, {
    origin: (origin, cb) => {
      // Allow requests with no origin header (e.g. mobile apps, curl, postman, same-origin)
      if (!origin) return cb(null, true);

      if (process.env.FRONTEND_URL && origin === process.env.FRONTEND_URL) {
        return cb(null, true);
      }

      // Allow local development origins
      if (
        !isProduction ||
        /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)
      ) {
        return cb(null, true);
      }

      return cb(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // Rate limiting — global limit (generous for single-user/local use)
  await fastify.register(fastifyRateLimit, {
    max: 5000,
    timeWindow: '1 minute',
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
  await fastify.register(importRoutes, { prefix: '/api/import' });
  await fastify.register(taxRoutes, { prefix: '/api/tax' });
  await fastify.register(receiptRoutes, { prefix: '/api/receipts' });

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

    // Field-level encryption for secrets at rest; encrypt any legacy plaintext
    initFieldCrypto();
    encryptLegacyPlaintext();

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
