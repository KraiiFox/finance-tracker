import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import argon2 from 'argon2';
import { db } from '../db/index.js';
import { users, settings, refreshTokens } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';
import { deleteAllReceiptFiles } from '../services/receipts.js';
import { getSystemSetting, setSystemSetting } from '../services/systemSettings.js';

const CreateUserSchema = z.object({
  username: z.string().min(3).max(50).regex(/^[a-zA-Z0-9_-]+$/, 'Username can only contain letters, numbers, hyphens, and underscores'),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(100).optional(),
  email: z.string().email().optional(),
  role: z.enum(['admin', 'user']).default('user'),
});

const UpdateUserSchema = z.object({
  role: z.enum(['admin', 'user']).optional(),
  isActive: z.boolean().optional(),
  displayName: z.string().min(1).max(100).optional(),
  email: z.string().email().optional().nullable(),
});

const ResetPasswordSchema = z.object({
  password: z.string().min(8).max(128),
});

const RegistrationSchema = z.object({
  allowRegistration: z.boolean(),
});

function onlyAdminCount(): number {
  return db.select().from(users).where(eq(users.role, 'admin')).all().filter((u) => u.isActive === true).length;
}

function toPublicUser(u: typeof users.$inferSelect) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    email: u.email,
    role: u.role,
    isActive: u.isActive === false ? false : true,
    createdAt: u.createdAt,
  };
}

const userRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/users — list all users
  fastify.get('/', { config: { admin: true } }, async () => {
    const rows = db.select().from(users).orderBy(users.createdAt).all();
    return rows.map(toPublicUser);
  });

  // POST /api/users — admin creates a new user
  fastify.post('/', { config: { admin: true } }, async (request, reply) => {
    const body = CreateUserSchema.safeParse(request.body);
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
      role: body.data.role,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    }).run();

    db.insert(settings).values({
      id: generateId(),
      userId,
      updatedAt: ts,
    }).run();

    const created = db.select().from(users).where(eq(users.id, userId)).get()!;
    return reply.code(201).send(toPublicUser(created));
  });

  // PUT /api/users/:id — update role / status / profile
  fastify.put('/:id', { config: { admin: true } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = UpdateUserSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const target = db.select().from(users).where(eq(users.id, id)).get();
    if (!target) return reply.code(404).send({ error: 'User not found' });

    const self = id === request.userId;
    const demotingSelf = self && body.data.role === 'user' && target.role === 'admin';
    const disablingSelf = self && body.data.isActive === false;
    const demotingLastAdmin =
      target.role === 'admin' && body.data.role === 'user' && onlyAdminCount() <= 1;
    const disablingLastAdmin =
      target.role === 'admin' && body.data.isActive === false && onlyAdminCount() <= 1;

    if (demotingSelf) return reply.code(400).send({ error: "You can't remove your own admin role" });
    if (disablingSelf) return reply.code(400).send({ error: "You can't disable your own account" });
    if (demotingLastAdmin || disablingLastAdmin) {
      return reply.code(400).send({ error: 'At least one active admin must remain' });
    }

    const patch: Partial<typeof users.$inferSelect> = { updatedAt: now() };
    if (body.data.role !== undefined) patch.role = body.data.role;
    if (body.data.isActive !== undefined) patch.isActive = body.data.isActive;
    if (body.data.displayName !== undefined) patch.displayName = body.data.displayName;
    if (body.data.email !== undefined) patch.email = body.data.email;

    db.update(users).set(patch).where(eq(users.id, id)).run();

    if (body.data.isActive === false) {
      // Deactivate all refresh tokens so disabled accounts can't keep sessions
      db.delete(refreshTokens).where(eq(refreshTokens.userId, id)).run();
    }

    const updated = db.select().from(users).where(eq(users.id, id)).get()!;
    return reply.send(toPublicUser(updated));
  });

  // PUT /api/users/:id/password — admin resets a user's password
  fastify.put('/:id/password', { config: { admin: true } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = ResetPasswordSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Password must be at least 8 characters' });

    const target = db.select().from(users).where(eq(users.id, id)).get();
    if (!target) return reply.code(404).send({ error: 'User not found' });

    const passwordHash = await argon2.hash(body.data.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    db.update(users).set({ passwordHash, updatedAt: now() }).where(eq(users.id, id)).run();
    db.delete(refreshTokens).where(eq(refreshTokens.userId, id)).run();

    return reply.send({ success: true });
  });

  // DELETE /api/users/:id
  fastify.delete('/:id', { config: { admin: true } }, async (request, reply) => {
    const { id } = request.params as { id: string };
    if (id === request.userId) return reply.code(400).send({ error: "You can't delete your own account" });

    const target = db.select().from(users).where(eq(users.id, id)).get();
    if (!target) return reply.code(404).send({ error: 'User not found' });
    if (target.role === 'admin' && onlyAdminCount() <= 1) {
      return reply.code(400).send({ error: 'At least one active admin must remain' });
    }

    db.delete(refreshTokens).where(eq(refreshTokens.userId, id)).run();
    db.delete(users).where(eq(users.id, id)).run(); // FK ON DELETE CASCADE handles the rest
    deleteAllReceiptFiles(id);

    return reply.send({ success: true });
  });

  // GET /api/users/registration
  fastify.get('/registration', { config: { admin: true } }, async () => ({
    allowRegistration: getSystemSetting('allow_registration', 'true') === 'true',
  }));

  // PUT /api/users/registration
  fastify.put('/registration', { config: { admin: true } }, async (request, reply) => {
    const body = RegistrationSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    setSystemSetting('allow_registration', body.data.allowRegistration ? 'true' : 'false');
    return reply.send({ allowRegistration: body.data.allowRegistration });
  });
};

export default userRoutes;