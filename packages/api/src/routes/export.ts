import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { transactions, categories } from '../db/schema.js';
import { eq, and, gte, lte, desc } from 'drizzle-orm';
import { stringify } from 'csv-stringify/sync';
import { safeJsonParse } from '../utils/helpers.js';

const exportRoutes: FastifyPluginAsync = async (fastify) => {
  const getTransactions = (userId: string, from?: string, to?: string) => {
    const conditions = [eq(transactions.userId, userId)];
    if (from) conditions.push(gte(transactions.date, from));
    if (to) conditions.push(lte(transactions.date, to));

    return db.select({
      id: transactions.id,
      date: transactions.date,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      description: transactions.description,
      notes: transactions.notes,
      category: categories.name,
      locationName: transactions.locationName,
      locationAddress: transactions.locationAddress,
      latitude: transactions.latitude,
      longitude: transactions.longitude,
      tags: transactions.tags,
      createdAt: transactions.createdAt,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...conditions))
      .orderBy(desc(transactions.date))
      .all();
  };

  // GET /api/export/csv
  fastify.get('/csv', async (request, reply) => {
    const query = z.object({
      from: z.string().optional(),
      to: z.string().optional(),
    }).parse(request.query);

    const rows = getTransactions(request.userId, query.from, query.to);
    const data = rows.map(r => ({ ...r, tags: safeJsonParse<string[]>(r.tags, []).join(', ') }));

    const csv = stringify(data, { header: true });

    reply.header('Content-Type', 'text/csv');
    reply.header('Content-Disposition', `attachment; filename="transactions-${Date.now()}.csv"`);
    return reply.send(csv);
  });

  // GET /api/export/json
  fastify.get('/json', async (request, reply) => {
    const query = z.object({
      from: z.string().optional(),
      to: z.string().optional(),
    }).parse(request.query);

    const rows = getTransactions(request.userId, query.from, query.to);
    const data = rows.map(r => ({ ...r, tags: safeJsonParse<string[]>(r.tags, []) }));

    reply.header('Content-Type', 'application/json');
    reply.header('Content-Disposition', `attachment; filename="transactions-${Date.now()}.json"`);
    return reply.send({ exportedAt: new Date().toISOString(), count: data.length, data });
  });
};

export default exportRoutes;
