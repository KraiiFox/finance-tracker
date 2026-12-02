import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { settings } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import {
  parseImportContent,
  importTransactions,
  loadExistingKeys,
  isDuplicate,
  type ImportRow,
} from '../services/importer.js';
import { extractTransactions, pdfToText } from '../services/aiExtract.js';

const ImportRowSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  type: z.enum(['income', 'expense']),
  amount: z.number().positive(),
  currency: z.string().max(10),
  description: z.string().min(1).max(500),
  reference: z.string().max(500).nullish(),
  status: z.string().max(100).nullish(),
  notes: z.string().max(2000).nullish(),
  tags: z.array(z.string()).default([]),
  walletBalance: z.number().nullish(),
  categoryId: z.string().max(64).nullish(),
  paymentMethodId: z.string().max(64).nullish(),
});

const importRoutes: FastifyPluginAsync = async (fastify) => {
  const getDefaultCurrency = (userId: string): string => {
    const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, userId)).get();
    return userSetting?.currency || 'USD';
  };

  const validateRows = (rows: unknown[]): { valid: ImportRow[]; invalidCount: number } => {
    let invalidCount = 0;
    const valid: ImportRow[] = [];
    for (const row of rows) {
      const parsed = ImportRowSchema.safeParse(row);
      if (parsed.success) valid.push(parsed.data as ImportRow);
      else invalidCount++;
    }
    return { valid, invalidCount };
  };

  // GET /api/import/format — describe the accepted standardized format
  fastify.get('/format', async (_request, reply) => {
    return reply.send({
      format: 'finance-tracker@1',
      accepted: ['json', 'csv'],
      jsonExample: {
        format: 'finance-tracker@1',
        source: 'tng-ewallet',
        currency: 'MYR',
        transactions: [
          {
            date: '2025-01-15',
            type: 'expense',
            amount: 9.9,
            currency: 'MYR',
            description: '7-Eleven',
            reference: 'EXAMPLE-REF-0001',
            status: 'Success',
            notes: 'Payment',
            tags: ['tng-ewallet'],
          },
        ],
      },
      csvHeaders: ['date', 'type', 'amount', 'currency', 'description', 'reference', 'status', 'notes', 'tags'],
    });
  });

  // POST /api/import/parse — parse + validate + flag duplicates (no write)
  fastify.post('/parse', async (request, reply) => {
    const body = z.object({
      format: z.enum(['json', 'csv']),
      content: z.string().min(1),
      currency: z.string().max(10).optional(),
    }).safeParse(request.body);

    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
    }

    const defaultCurrency = (body.data.currency ?? getDefaultCurrency(request.userId)).toUpperCase();
    const result = parseImportContent(body.data.format, body.data.content, defaultCurrency);

    const keys = loadExistingKeys(request.userId);
    const transactions = result.transactions.map((tx) => ({
      ...tx,
      duplicate: isDuplicate(tx, keys),
    }));

    const totals = transactions.reduce(
      (acc, tx) => {
        if (tx.type === 'income') acc.income += tx.amount;
        else acc.expense += tx.amount;
        return acc;
      },
      { income: 0, expense: 0 },
    );

    return reply.send({
      format: body.data.format,
      source: result.source ?? null,
      currency: result.currency,
      total: transactions.length,
      invalid: result.errors.length,
      duplicates: transactions.filter((t) => t.duplicate).length,
      totals,
      transactions,
      errors: result.errors.slice(0, 100),
    });
  });

  // POST /api/import/ai — read a receipt photo, PDF or pasted text with the user's AI model.
  // Returns drafts for review (same shape as /parse); nothing is saved.
  fastify.post('/ai', { bodyLimit: 15 * 1024 * 1024 }, async (request, reply) => {
    const body = z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('text'), text: z.string().trim().min(1).max(200_000), name: z.string().max(200).optional() }),
      z.object({ kind: z.literal('image'), mime: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']), data: z.string().min(1) }),
      z.object({ kind: z.literal('pdf'), data: z.string().min(1), name: z.string().max(200).optional() }),
    ]).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Unsupported file. Use a photo (JPG, PNG, WebP), a PDF, or paste the text.' });

    let result;
    if (body.data.kind === 'image') {
      result = await extractTransactions(request.userId, { mode: 'image', mime: body.data.mime, base64: body.data.data });
    } else {
      let text = body.data.kind === 'text' ? body.data.text : '';
      if (body.data.kind === 'pdf') {
        try {
          text = await pdfToText(Buffer.from(body.data.data, 'base64'));
        } catch (err) {
          request.log.warn({ err }, 'import/ai: PDF read failed');
          return reply.code(422).send({ error: 'That PDF could not be read. It may be damaged or password-protected.' });
        }
        if (!text) return reply.code(422).send({ error: 'This PDF has no text in it (it may be a scan). Upload a photo or screenshot of it instead.' });
      }
      result = await extractTransactions(request.userId, { mode: 'document', text, sourceName: body.data.name });
    }
    if (!result.ok) return reply.code(result.code).send({ error: result.error });

    const keys = loadExistingKeys(request.userId);
    const transactions = result.transactions.map((tx) => ({ ...tx, duplicate: isDuplicate(tx, keys) }));
    const totals = transactions.reduce(
      (acc, tx) => { if (tx.type === 'income') acc.income += tx.amount; else acc.expense += tx.amount; return acc; },
      { income: 0, expense: 0 },
    );
    return reply.send({
      currency: result.currency,
      total: transactions.length,
      duplicates: transactions.filter((t) => t.duplicate).length,
      totals,
      transactions,
    });
  });

  // POST /api/import/commit — insert parsed standardized transactions
  fastify.post('/commit', async (request, reply) => {
    const body = z.object({
      transactions: z.array(z.record(z.string(), z.unknown())).max(10000),
      options: z.object({
        skipDuplicates: z.boolean().default(true),
        paymentMethodId: z.string().nullable().optional(),
        defaultTag: z.string().optional(),
      }).default({}),
    }).safeParse(request.body);

    if (!body.success) {
      return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });
    }

    const { valid, invalidCount } = validateRows(body.data.transactions);
    if (valid.length === 0) {
      return reply.code(400).send({ error: 'No valid transactions to import', invalid: invalidCount });
    }

    const result = await importTransactions(request.userId, valid, body.data.options);

    return reply.send({ ...result, invalid: invalidCount });
  });
};

export default importRoutes;