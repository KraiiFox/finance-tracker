import { z } from 'zod';
import { db } from '../db/index.js';
import { categories, transactions } from '../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';
const CategorySchema = z.object({
    name: z.string().min(1).max(100),
    icon: z.string().min(1).max(50).default('circle'),
    color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#6366F1'),
    type: z.enum(['expense', 'income', 'both']).default('expense'),
});
const categoryRoutes = async (fastify) => {
    // GET /api/categories
    fastify.get('/', async (request, reply) => {
        const rows = db.select().from(categories)
            .where(eq(categories.userId, request.userId))
            .orderBy(categories.name)
            .all();
        return reply.send(rows);
    });
    // POST /api/categories
    fastify.post('/', async (request, reply) => {
        const body = CategorySchema.safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const id = generateId();
        db.insert(categories).values({
            id,
            userId: request.userId,
            ...body.data,
            createdAt: now(),
        }).run();
        const created = db.select().from(categories).where(eq(categories.id, id)).get();
        return reply.code(201).send(created);
    });
    // PUT /api/categories/:id
    fastify.put('/:id', async (request, reply) => {
        const { id } = request.params;
        const body = CategorySchema.partial().safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const existing = db.select().from(categories)
            .where(and(eq(categories.id, id), eq(categories.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        db.update(categories).set(body.data).where(eq(categories.id, id)).run();
        const updated = db.select().from(categories).where(eq(categories.id, id)).get();
        return reply.send(updated);
    });
    // DELETE /api/categories/:id
    fastify.delete('/:id', async (request, reply) => {
        const { id } = request.params;
        const existing = db.select().from(categories)
            .where(and(eq(categories.id, id), eq(categories.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        // Check if used
        const usage = db.select({ count: sql `count(*)` })
            .from(transactions)
            .where(eq(transactions.categoryId, id))
            .get();
        if (usage && usage.count > 0) {
            return reply.code(409).send({ error: 'Category is in use. Remove or reassign transactions first.' });
        }
        db.delete(categories).where(eq(categories.id, id)).run();
        return reply.code(204).send();
    });
};
export default categoryRoutes;
//# sourceMappingURL=categories.js.map