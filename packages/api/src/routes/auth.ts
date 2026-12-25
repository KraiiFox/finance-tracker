import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import argon2 from 'argon2';
import { db } from '../db/index.js';
import { users, refreshTokens, settings, transactions, recurringBills, budgets, categories, webhooks, automationRules, aiConversations, taxIncome, taxClaims, receipts } from '../db/schema.js';
import { eq, and, gt } from 'drizzle-orm';
import { generateId, hashToken, now } from '../utils/helpers.js';
import { getSystemSetting } from '../services/systemSettings.js';
import { deleteAllReceiptFiles } from '../services/receipts.js';
import { nanoid } from 'nanoid';

const LoginSchema = z.object({
  username: z.string().min(1).max(50),
  password: z.string().min(1),
});

const RegisterSchema = z.object({
  username: z.string().min(3).max(50).regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain letters, numbers, hyphens, and underscores'),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(100).optional(),
  email: z.string().email().optional(),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

const authRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /api/auth/register — rate limit to prevent spam registration
  // (permissive enough for single-user/dev use)
  fastify.post('/register', { config: { public: true, rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    if (getSystemSetting('allow_registration', 'true') !== 'true') {
      return reply.code(403).send({ error: 'Registration is disabled by the administrator' });
    }

    const body = RegisterSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const existing = db.select().from(users).where(eq(users.username, body.data.username)).get();
    if (existing) return reply.code(409).send({ error: 'Username is already taken' });

    const passwordHash = await argon2.hash(body.data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const userId = generateId();
    const ts = now();

    db.insert(users).values({
      id: userId,
      username: body.data.username,
      passwordHash,
      displayName: body.data.displayName || body.data.username,
      email: body.data.email || null,
      role: 'user',
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    }).run();

    // Create default user settings
    db.insert(settings).values({
      id: generateId(),
      userId,
      currency: 'USD',
      locale: 'en-US',
      theme: 'dark',
      timezone: 'UTC',
      firstDayOfWeek: 1,
      notificationsEnabled: true,
      updatedAt: ts,
    }).run();

    // Issue JWT and Refresh Token
    const accessToken = fastify.jwt.sign(
      { sub: userId, username: body.data.username, role: 'user' },
      { expiresIn: '15m' }
    );

    const refreshToken = nanoid(64);
    const tokenHash = hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    db.insert(refreshTokens).values({
      id: generateId(),
      userId,
      tokenHash,
      expiresAt,
      createdAt: ts,
    }).run();

    reply.setCookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return reply.code(201).send({
      accessToken,
      user: {
        id: userId,
        username: body.data.username,
        displayName: body.data.displayName || body.data.username,
        email: body.data.email || null,
        role: 'user',
        isActive: true,
      },
    });
  });
  // POST /api/auth/login — rate limit to prevent brute-force
  // (permissive enough for single-user/dev use)
  fastify.post('/login', { config: { public: true, rateLimit: { max: 60, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = LoginSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const user = db.select().from(users).where(eq(users.username, body.data.username)).get();
    if (!user) {
      // Timing-safe: still hash to prevent username enumeration
      await argon2.hash('dummy');
      return reply.code(401).send({ error: 'Incorrect username or password.' });
    }

    const valid = await argon2.verify(user.passwordHash, body.data.password);
    if (!valid) return reply.code(401).send({ error: 'Incorrect username or password.' });

    if (user.isActive === false) {
      return reply.code(401).send({ error: 'This account has been turned off. Ask the person who runs this app to turn it back on.' });
    }

    const accessToken = fastify.jwt.sign(
      { sub: user.id, username: user.username, role: user.role },
      { expiresIn: '15m' }
    );

    const refreshToken = nanoid(64);
    const tokenHash = hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    db.insert(refreshTokens).values({
      id: generateId(),
      userId: user.id,
      tokenHash,
      expiresAt,
      createdAt: now(),
    }).run();

    reply.setCookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return reply.send({
      accessToken,
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        email: user.email,
        role: user.role,
        isActive: true,
      },
    });
  });

  // GET /api/auth/config — public; tells the client whether sign-ups are open
  fastify.get('/config', { config: { public: true } }, async () => ({
    allowRegistration: getSystemSetting('allow_registration', 'true') === 'true',
  }));

  // POST /api/auth/refresh
  fastify.post('/refresh', { config: { public: true } }, async (request, reply) => {
    const refreshToken = request.cookies['refresh_token'];
    if (!refreshToken) return reply.code(401).send({ error: 'No refresh token' });

    const tokenHash = hashToken(refreshToken);
    const record = db.select().from(refreshTokens)
      .where(and(eq(refreshTokens.tokenHash, tokenHash), gt(refreshTokens.expiresAt, now())))
      .get();

    if (!record) return reply.code(401).send({ error: 'Invalid or expired refresh token' });

    const user = db.select().from(users).where(eq(users.id, record.userId)).get();
    if (!user) return reply.code(401).send({ error: 'User not found' });
    if (user.isActive === false) return reply.code(401).send({ error: 'Account disabled' });

    const accessToken = fastify.jwt.sign(
      { sub: user.id, username: user.username, role: user.role },
      { expiresIn: '15m' }
    );

    return reply.send({ accessToken });
  });

  // POST /api/auth/logout
  fastify.post('/logout', async (request, reply) => {
    const refreshToken = request.cookies['refresh_token'];
    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      db.delete(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash)).run();
    }
    reply.clearCookie('refresh_token', { path: '/' });
    return reply.send({ success: true });
  });

  // PUT /api/auth/change-password
  fastify.put('/change-password', async (request, reply) => {
    const body = ChangePasswordSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const user = db.select().from(users).where(eq(users.id, request.userId)).get();
    if (!user) return reply.code(404).send({ error: 'User not found' });

    const valid = await argon2.verify(user.passwordHash, body.data.currentPassword);
    if (!valid) return reply.code(401).send({ error: 'Current password is incorrect' });

    const newHash = await argon2.hash(body.data.newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    db.update(users).set({ passwordHash: newHash, updatedAt: now() }).where(eq(users.id, request.userId)).run();

    // Invalidate all refresh tokens
    db.delete(refreshTokens).where(eq(refreshTokens.userId, request.userId)).run();
    reply.clearCookie('refresh_token', { path: '/' });

    return reply.send({ success: true, message: 'Password changed. Please log in again.' });
  });

  // GET /api/auth/me
  fastify.get('/me', async (request, reply) => {
    const user = db.select({
      id: users.id,
      username: users.username,
      displayName: users.displayName,
      email: users.email,
      role: users.role,
      isActive: users.isActive,
      createdAt: users.createdAt,
    }).from(users).where(eq(users.id, request.userId)).get();

    if (!user) return reply.code(404).send({ error: 'User not found' });
    return reply.send(user);
  });

  // PUT /api/auth/profile
  fastify.put('/profile', async (request, reply) => {
    const body = z.object({
      displayName: z.string().min(1).max(100).optional(),
      email: z.string().email().optional().nullable(),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    db.update(users).set({ ...body.data, updatedAt: now() }).where(eq(users.id, request.userId)).run();
    return reply.send({ success: true });
  });

  // POST /api/auth/reset-data — wipe ALL of the current user's data (empty state, no seed)
  fastify.post('/reset-data', async (request, reply) => {
    const uid = request.userId;

    db.delete(receipts).where(eq(receipts.userId, uid)).run();
    db.delete(taxClaims).where(eq(taxClaims.userId, uid)).run();
    db.delete(taxIncome).where(eq(taxIncome.userId, uid)).run();
    deleteAllReceiptFiles(uid);
    db.delete(transactions).where(eq(transactions.userId, uid)).run();
    db.delete(recurringBills).where(eq(recurringBills.userId, uid)).run();
    db.delete(budgets).where(eq(budgets.userId, uid)).run();
    db.delete(automationRules).where(eq(automationRules.userId, uid)).run();
    db.delete(aiConversations).where(eq(aiConversations.userId, uid)).run();
    db.delete(webhooks).where(eq(webhooks.userId, uid)).run();
    db.delete(categories).where(eq(categories.userId, uid)).run();

    return reply.send({ success: true, message: 'All data has been cleared' });
  });

  // POST /api/auth/delete-account — permanently remove the current account and all its data
  fastify.post('/delete-account', async (request, reply) => {
    const uid = request.userId;

    // Never allow removing the last active admin
    const self = db.select().from(users).where(eq(users.id, uid)).get();
    if (!self) return reply.code(404).send({ error: 'User not found' });
    if (self.role === 'admin') {
      const adminCount = db.select().from(users).where(eq(users.role, 'admin')).all().filter((u) => u.isActive === true && u.id !== uid).length;
      if (adminCount === 0) {
        return reply.code(400).send({ error: 'You are the only admin — promote another user to admin before deleting your account' });
      }
    }

    db.delete(refreshTokens).where(eq(refreshTokens.userId, uid)).run();
    db.delete(users).where(eq(users.id, uid)).run(); // FK ON DELETE CASCADE handles the rest
    deleteAllReceiptFiles(uid);

    reply.clearCookie('refresh_token', { path: '/' });
    return reply.send({ success: true });
  });
};

export default authRoutes;
