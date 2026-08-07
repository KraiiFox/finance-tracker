import { z } from 'zod';
import argon2 from 'argon2';
import { db } from '../db/index.js';
import { users, refreshTokens, settings } from '../db/schema.js';
import { eq, and, gt } from 'drizzle-orm';
import { generateId, hashToken, now } from '../utils/helpers.js';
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
const authRoutes = async (fastify) => {
    // POST /api/auth/register
    fastify.post('/register', { config: { public: true } }, async (request, reply) => {
        const body = RegisterSchema.safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const existing = db.select().from(users).where(eq(users.username, body.data.username)).get();
        if (existing)
            return reply.code(409).send({ error: 'Username is already taken' });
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
        const accessToken = fastify.jwt.sign({ sub: userId, username: body.data.username }, { expiresIn: '15m' });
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
            },
        });
    });
    // POST /api/auth/login
    fastify.post('/login', { config: { public: true } }, async (request, reply) => {
        const body = LoginSchema.safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const user = db.select().from(users).where(eq(users.username, body.data.username)).get();
        if (!user) {
            // Timing-safe: still hash to prevent username enumeration
            await argon2.hash('dummy');
            return reply.code(401).send({ error: 'Invalid credentials' });
        }
        const valid = await argon2.verify(user.passwordHash, body.data.password);
        if (!valid)
            return reply.code(401).send({ error: 'Invalid credentials' });
        const accessToken = fastify.jwt.sign({ sub: user.id, username: user.username }, { expiresIn: '15m' });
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
            },
        });
    });
    // POST /api/auth/refresh
    fastify.post('/refresh', { config: { public: true } }, async (request, reply) => {
        const refreshToken = request.cookies['refresh_token'];
        if (!refreshToken)
            return reply.code(401).send({ error: 'No refresh token' });
        const tokenHash = hashToken(refreshToken);
        const record = db.select().from(refreshTokens)
            .where(and(eq(refreshTokens.tokenHash, tokenHash), gt(refreshTokens.expiresAt, now())))
            .get();
        if (!record)
            return reply.code(401).send({ error: 'Invalid or expired refresh token' });
        const user = db.select().from(users).where(eq(users.id, record.userId)).get();
        if (!user)
            return reply.code(401).send({ error: 'User not found' });
        const accessToken = fastify.jwt.sign({ sub: user.id, username: user.username }, { expiresIn: '15m' });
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
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const user = db.select().from(users).where(eq(users.id, request.userId)).get();
        if (!user)
            return reply.code(404).send({ error: 'User not found' });
        const valid = await argon2.verify(user.passwordHash, body.data.currentPassword);
        if (!valid)
            return reply.code(401).send({ error: 'Current password is incorrect' });
        const newHash = await argon2.hash(body.data.newPassword, {
            type: argon2.argon2id,
            memoryCost: 65536,
            timeCost: 3,
            parallelism: 4,
        });
        db.update(users).set({ passwordHash: newHash, updatedAt: now() }).where(eq(users.id, request.userId)).run();
        // Invalidate all refresh tokens
        db.delete(refreshTokens).where(eq(refreshTokens.userId, request.userId)).run();
        reply.clearCookie('refresh_token', { path: '/api/auth/refresh' });
        return reply.send({ success: true, message: 'Password changed. Please log in again.' });
    });
    // GET /api/auth/me
    fastify.get('/me', async (request, reply) => {
        const user = db.select({
            id: users.id,
            username: users.username,
            displayName: users.displayName,
            email: users.email,
            createdAt: users.createdAt,
        }).from(users).where(eq(users.id, request.userId)).get();
        if (!user)
            return reply.code(404).send({ error: 'User not found' });
        return reply.send(user);
    });
    // PUT /api/auth/profile
    fastify.put('/profile', async (request, reply) => {
        const body = z.object({
            displayName: z.string().min(1).max(100).optional(),
            email: z.string().email().optional().nullable(),
        }).safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input' });
        db.update(users).set({ ...body.data, updatedAt: now() }).where(eq(users.id, request.userId)).run();
        return reply.send({ success: true });
    });
};
export default authRoutes;
//# sourceMappingURL=auth.js.map