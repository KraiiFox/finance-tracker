import { z } from 'zod';
import { db } from '../db/index.js';
import { automationRules, categories } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { generateId, now } from '../utils/helpers.js';
const RuleSchema = z.object({
    name: z.string().min(1).max(100),
    matchKeyword: z.string().min(1).max(100),
    categoryId: z.string().optional().nullable(),
    autoTags: z.array(z.string()).default([]),
    isActive: z.boolean().default(true),
});
const ruleRoutes = async (fastify) => {
    // GET /api/rules
    fastify.get('/', async (request, reply) => {
        const rows = db.select({
            id: automationRules.id,
            name: automationRules.name,
            matchKeyword: automationRules.matchKeyword,
            categoryId: automationRules.categoryId,
            categoryName: categories.name,
            autoTags: automationRules.autoTags,
            isActive: automationRules.isActive,
            createdAt: automationRules.createdAt,
        })
            .from(automationRules)
            .leftJoin(categories, eq(automationRules.categoryId, categories.id))
            .where(eq(automationRules.userId, request.userId))
            .all();
        return reply.send(rows.map(r => ({ ...r, autoTags: JSON.parse(r.autoTags) })));
    });
    // POST /api/rules
    fastify.post('/', async (request, reply) => {
        const body = RuleSchema.safeParse(request.body);
        if (!body.success)
            return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
        const id = generateId();
        const { autoTags, ...rest } = body.data;
        db.insert(automationRules).values({
            id,
            userId: request.userId,
            ...rest,
            autoTags: JSON.stringify(autoTags),
            createdAt: now(),
        }).run();
        const created = db.select().from(automationRules).where(eq(automationRules.id, id)).get();
        return reply.code(201).send({ ...created, autoTags });
    });
    // DELETE /api/rules/:id
    fastify.delete('/:id', async (request, reply) => {
        const { id } = request.params;
        const existing = db.select().from(automationRules)
            .where(and(eq(automationRules.id, id), eq(automationRules.userId, request.userId)))
            .get();
        if (!existing)
            return reply.code(404).send({ error: 'Not found' });
        db.delete(automationRules).where(eq(automationRules.id, id)).run();
        return reply.code(204).send();
    });
};
export default ruleRoutes;
//# sourceMappingURL=rules.js.map