import fs from 'node:fs';
import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { receipts, taxClaims, taxIncome, transactions } from '../db/schema.js';
import { generateId, now } from '../utils/helpers.js';
import { claimForTransaction, deleteReceipt, receiptPath, saveReceipt, sniffMime } from '../services/receipts.js';

const MAX_BYTES = 10 * 1024 * 1024;
const UploadSchema = z.object({
  target: z.enum(['transaction', 'claim', 'income']),
  targetId: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(200),
  data: z.string().min(1),
});

const receiptRoutes: FastifyPluginAsync = async (fastify) => {
  const find = (userId: string, id: string) =>
    db.select().from(receipts).where(and(eq(receipts.id, id), eq(receipts.userId, userId))).get();

  // GET /api/receipts?transactionId=…
  fastify.get('/', async (request) => {
    const { transactionId } = z.object({ transactionId: z.string().max(64) }).parse(request.query);
    return db.select({ id: receipts.id, name: receipts.name }).from(receipts)
      .where(and(eq(receipts.userId, request.userId), eq(receipts.transactionId, transactionId))).all();
  });

  // POST /api/receipts — keep a photo or PDF as proof. The file never leaves this server.
  fastify.post('/', { bodyLimit: 15 * 1024 * 1024 }, async (request, reply) => {
    const body = UploadSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Choose a photo or PDF.' });
    const { target, targetId, name } = body.data;
    const userId = request.userId;

    const data = Buffer.from(body.data.data, 'base64');
    if (data.length > MAX_BYTES) return reply.code(413).send({ error: 'That file is over 10 MB.' });
    const mime = sniffMime(data);
    if (!mime) return reply.code(400).send({ error: 'Use a JPG, PNG, WebP or PDF file.' });

    let transactionId: string | null = null;
    let claimId: string | null = null;
    let incomeId: string | null = null;
    if (target === 'transaction') {
      if (!db.select({ id: transactions.id }).from(transactions).where(and(eq(transactions.id, targetId), eq(transactions.userId, userId))).get()) return reply.code(404).send({ error: 'Not found' });
      transactionId = targetId;
      claimId = claimForTransaction(targetId);
    } else if (target === 'claim') {
      const claim = db.select().from(taxClaims).where(and(eq(taxClaims.id, targetId), eq(taxClaims.userId, userId))).get();
      if (!claim) return reply.code(404).send({ error: 'Not found' });
      claimId = targetId;
      transactionId = claim.transactionId;
    } else {
      if (!db.select({ id: taxIncome.id }).from(taxIncome).where(and(eq(taxIncome.id, targetId), eq(taxIncome.userId, userId))).get()) return reply.code(404).send({ error: 'Not found' });
      incomeId = targetId;
    }

    const row = { id: generateId(), userId, transactionId, claimId, incomeId, name, mime, size: data.length, createdAt: now() };
    saveReceipt(row, data);
    return reply.code(201).send({ id: row.id, name });
  });

  // GET /api/receipts/:id/file
  fastify.get('/:id/file', async (request, reply) => {
    const r = find(request.userId, (request.params as { id: string }).id);
    if (!r) return reply.code(404).send({ error: 'Not found' });
    const file = receiptPath(r);
    if (!fs.existsSync(file)) return reply.code(404).send({ error: 'The file is missing from the data folder.' });
    return reply
      .header('Content-Type', r.mime)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store')
      .header('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(r.name)}`)
      .send(fs.readFileSync(file));
  });

  fastify.delete('/:id', async (request, reply) => {
    const r = find(request.userId, (request.params as { id: string }).id);
    if (!r) return reply.code(404).send({ error: 'Not found' });
    deleteReceipt(r);
    return reply.code(204).send();
  });
};

export default receiptRoutes;
