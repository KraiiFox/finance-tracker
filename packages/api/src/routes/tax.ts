import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { taxClaims, taxIncome, transactions } from '../db/schema.js';
import { generateId, now } from '../utils/helpers.js';
import { deleteOrphanedReceipts } from '../services/receipts.js';
import { getRelief, getTaxYear, TAX_YEARS } from '../services/taxRules.js';
import { buildTaxSummary, createClaim, unsupportedYear } from '../services/taxService.js';

const money = z.number().finite().min(0).max(100_000_000);
const IncomeSchema = z.object({
  year: z.number().int(),
  month: z.number().int().min(1).max(12).nullish(),
  employer: z.string().trim().min(1).max(200),
  source: z.enum(['payslip', 'ea_form', 'other']),
  gross: money,
  epf: money.default(0),
  socso: money.default(0),
  pcb: money.default(0),
  zakat: money.default(0),
  notes: z.string().max(1000).nullish(),
});
const answers = z.record(z.string().max(40), z.enum(['yes', 'no']));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ClaimSchema = z.object({
  year: z.number().int(),
  reliefId: z.string().max(60),
  transactionId: z.string().max(64).nullish(),
  description: z.string().trim().max(300).optional(),
  amount: money.positive().optional(),
  date: date.nullish(),
  answers: answers.default({}),
  dismissed: z.boolean().default(false),
});
const ClaimUpdateSchema = z.object({
  reliefId: z.string().max(60),
  description: z.string().trim().min(1).max(300),
  amount: money.positive(),
  date: date.nullish(),
  answers,
}).partial();

const taxRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/tax/years
  fastify.get('/years', async () => TAX_YEARS.map(({ year, status }) => ({ year, status })));

  // GET /api/tax/:year — everything the Tax page shows
  fastify.get('/:year', async (request, reply) => {
    const summary = await buildTaxSummary(request.userId, Number((request.params as { year: string }).year));
    if ('error' in summary) return reply.code(404).send(summary);
    return summary;
  });

  const checkIncome = (body: unknown) => {
    const parsed = IncomeSchema.safeParse(body);
    if (!parsed.success) return { error: 'Check the employer and amounts.' };
    const d = parsed.data;
    if (!getTaxYear(d.year)) return { error: unsupportedYear(d.year) };
    if (d.source === 'payslip' && !d.month) return { error: 'Choose the month for this payslip.' };
    if (d.epf + d.socso + d.pcb > d.gross) return { error: 'The deductions add up to more than the gross pay.' };
    return { data: { ...d, month: d.source === 'payslip' ? d.month! : null, notes: d.notes ?? null } };
  };

  fastify.post('/income', async (request, reply) => {
    const r = checkIncome(request.body);
    if (!r.data) return reply.code(400).send({ error: r.error });
    const row = { id: generateId(), userId: request.userId, ...r.data, createdAt: now(), updatedAt: now() };
    db.insert(taxIncome).values(row).run();
    return reply.code(201).send({ id: row.id });
  });

  fastify.put('/income/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const r = checkIncome(request.body);
    if (!r.data) return reply.code(400).send({ error: r.error });
    const res = db.update(taxIncome).set({ ...r.data, updatedAt: now() }).where(and(eq(taxIncome.id, id), eq(taxIncome.userId, request.userId))).run();
    if (!res.changes) return reply.code(404).send({ error: 'Not found' });
    return { id };
  });

  fastify.delete('/income/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = db.delete(taxIncome).where(and(eq(taxIncome.id, id), eq(taxIncome.userId, request.userId))).run();
    if (!res.changes) return reply.code(404).send({ error: 'Not found' });
    deleteOrphanedReceipts(request.userId);
    return reply.code(204).send();
  });

  fastify.post('/claims', async (request, reply) => {
    const parsed = ClaimSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Check the amount and date.' });
    const res = await createClaim(request.userId, parsed.data);
    if ('error' in res) return reply.code(res.code).send({ error: res.error });
    return reply.code(201).send(res);
  });

  fastify.put('/claims/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const own = and(eq(taxClaims.id, id), eq(taxClaims.userId, request.userId));
    const existing = db.select().from(taxClaims).where(own).get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });
    const parsed = ClaimUpdateSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Check the amount and date.' });
    const d = parsed.data;
    const relief = getRelief(existing.year, d.reliefId ?? existing.reliefId);
    if (!relief || relief.automatic) return reply.code(400).send({ error: 'Unknown tax relief.' });
    if (d.date && Number(d.date.slice(0, 4)) !== existing.year) return reply.code(400).send({ error: `The date must be in ${existing.year}.` });
    if (existing.transactionId && d.amount !== undefined && !relief.fixed) {
      const tx = db.select().from(transactions).where(eq(transactions.id, existing.transactionId)).get();
      if (tx?.currency.toUpperCase() === 'MYR' && d.amount > tx.amount + 0.005) return reply.code(400).send({ error: 'The claim is more than the expense itself.' });
    }
    // Answers belong to one relief's conditions, so changing relief clears them
    const newAnswers = d.answers ?? (relief.id !== existing.reliefId ? {} : undefined);
    db.update(taxClaims).set({
      reliefId: relief.id,
      description: d.description ?? existing.description,
      amount: relief.fixed ? relief.limit : d.amount ?? existing.amount,
      date: d.date === undefined ? existing.date : d.date,
      ...(newAnswers ? { answers: JSON.stringify(newAnswers) } : {}),
      updatedAt: now(),
    }).where(own).run();
    return { id };
  });

  fastify.delete('/claims/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const res = db.delete(taxClaims).where(and(eq(taxClaims.id, id), eq(taxClaims.userId, request.userId))).run();
    if (!res.changes) return reply.code(404).send({ error: 'Not found' });
    deleteOrphanedReceipts(request.userId);
    return reply.code(204).send();
  });
};

export default taxRoutes;
