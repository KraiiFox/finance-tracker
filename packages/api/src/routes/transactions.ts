import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { transactions, categories, paymentMethods, settings } from '../db/schema.js';
import { eq, and, desc, gte, lte, like, sql, isNotNull } from 'drizzle-orm';
import { generateId, now, safeJsonParse } from '../utils/helpers.js';
import { triggerWebhooks } from '../services/webhooks.js';
import { applyRulesForNewTransaction, loadActiveRules, runRules, recordMatches } from '../services/automation.js';

// Empty strings (common from iOS Shortcuts when a value is missing) count as "not provided".
const blankToNull = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? null : v);
const coord = (min: number, max: number) =>
  z.preprocess((v) => {
    v = blankToNull(v);
    return typeof v === 'string' ? Number(v.trim().replace(',', '.')) : v;
  }, z.number().min(min).max(max).nullish());
const optText = (max: number) => z.preprocess(blankToNull, z.string().trim().max(max).nullish());

// `location` may be a nested object or a plain string (e.g. the multi-line address
// iOS Shortcuts produces when a Location variable is inserted as text).
const LocationObjectSchema = z.object({
  name: optText(200),
  address: optText(500),
  latitude: coord(-90, 90),
  lat: coord(-90, 90),
  longitude: coord(-180, 180),
  lng: coord(-180, 180),
  lon: coord(-180, 180),
}).passthrough();

const LocationFields = {
  locationName: optText(200),
  locationAddress: optText(500),
  latitude: coord(-90, 90),
  longitude: coord(-180, 180),
  location: z.preprocess(blankToNull, z.union([z.string().max(1000), LocationObjectSchema]).nullish()),
};

type LocationInput = {
  locationName?: string | null; locationAddress?: string | null;
  latitude?: number | null; longitude?: number | null;
  location?: string | z.infer<typeof LocationObjectSchema> | null;
};
type LocationColumns = { locationName?: string | null; locationAddress?: string | null; latitude?: number | null; longitude?: number | null };

/** Collapse the accepted location inputs into DB columns. Only keys the client sent are returned (PUT-safe). */
function resolveLocation(input: LocationInput): LocationColumns {
  const out: LocationColumns = {};
  const loc = input.location;
  if (loc === null) {
    Object.assign(out, { locationName: null, locationAddress: null, latitude: null, longitude: null });
  } else if (typeof loc === 'string') {
    const lines = loc.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // Shortcuts' text form is "Place name\nStreet\nCity…": first line is a usable name.
    if (lines.length) {
      out.locationName = lines[0].slice(0, 200);
      out.locationAddress = lines.join(', ').slice(0, 500);
    }
  } else if (loc) {
    if (loc.name !== undefined) out.locationName = loc.name;
    if (loc.address !== undefined) out.locationAddress = loc.address;
    const lat = loc.latitude ?? loc.lat;
    const lng = loc.longitude ?? loc.lng ?? loc.lon;
    if (lat !== undefined) out.latitude = lat;
    if (lng !== undefined) out.longitude = lng;
  }
  // Flat fields win over the nested object.
  if (input.locationName !== undefined) out.locationName = input.locationName;
  if (input.locationAddress !== undefined) out.locationAddress = input.locationAddress;
  if (input.latitude !== undefined) out.latitude = input.latitude;
  if (input.longitude !== undefined) out.longitude = input.longitude;
  return out;
}

const TransactionSchema = z.object({
  type: z.enum(['income', 'expense']),
  amount: z.number().positive(),
  currency: z.string().min(1).max(10).optional(),
  description: z.string().min(1).max(500),
  notes: z.string().max(2000).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  categoryId: z.string().optional().nullable(),
  paymentMethodId: z.string().optional().nullable(),
  tags: z.array(z.string()).default([]),
  ...LocationFields,
});

const transactionRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/transactions
  fastify.get('/', async (request, reply) => {
    const query = z.object({
      page: z.coerce.number().min(1).default(1),
      limit: z.coerce.number().min(1).max(200).default(50),
      type: z.enum(['income', 'expense']).optional(),
      categoryId: z.string().optional(),
      paymentMethodId: z.string().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      search: z.string().optional(),
      minAmount: z.coerce.number().optional(),
      maxAmount: z.coerce.number().optional(),
      tag: z.string().optional(),
      sortBy: z.enum(['date_desc', 'date_asc', 'amount_desc', 'amount_asc']).default('date_desc'),
    }).parse(request.query);

    const conditions = [eq(transactions.userId, request.userId)];
    if (query.type) conditions.push(eq(transactions.type, query.type));
    if (query.categoryId) conditions.push(eq(transactions.categoryId, query.categoryId));
    if (query.paymentMethodId) conditions.push(eq(transactions.paymentMethodId, query.paymentMethodId));
    if (query.from) conditions.push(gte(transactions.date, query.from));
    if (query.to) conditions.push(lte(transactions.date, query.to));
    if (query.search) {
      const term = `%${query.search}%`;
      conditions.push(sql`(${transactions.description} LIKE ${term} OR ${transactions.locationName} LIKE ${term} OR ${transactions.locationAddress} LIKE ${term})`);
    }
    if (query.minAmount !== undefined) conditions.push(gte(transactions.amount, query.minAmount));
    if (query.maxAmount !== undefined) conditions.push(lte(transactions.amount, query.maxAmount));
    if (query.tag) conditions.push(like(transactions.tags, `%${query.tag}%`));

    const offset = (query.page - 1) * query.limit;

    let orderByClause = [desc(transactions.date), desc(transactions.createdAt)];
    if (query.sortBy === 'date_asc') orderByClause = [sql`${transactions.date} ASC`, sql`${transactions.createdAt} ASC` as any];
    else if (query.sortBy === 'amount_desc') orderByClause = [desc(transactions.amount)];
    else if (query.sortBy === 'amount_asc') orderByClause = [sql`${transactions.amount} ASC` as any];

    const [rows, countResult] = await Promise.all([
      db.select({
        id: transactions.id,
        type: transactions.type,
        amount: transactions.amount,
        currency: transactions.currency,
        description: transactions.description,
        notes: transactions.notes,
        date: transactions.date,
        tags: transactions.tags,
        locationName: transactions.locationName,
        locationAddress: transactions.locationAddress,
        latitude: transactions.latitude,
        longitude: transactions.longitude,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        categoryIcon: categories.icon,
        categoryColor: categories.color,
        paymentMethodId: transactions.paymentMethodId,
        paymentMethodName: paymentMethods.name,
        paymentMethodIcon: paymentMethods.icon,
        paymentMethodColor: paymentMethods.color,
        createdAt: transactions.createdAt,
        updatedAt: transactions.updatedAt,
      })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
        .where(and(...conditions))
        .orderBy(...orderByClause)
        .limit(query.limit)
        .offset(offset),
      db.select({ count: sql<number>`count(*)` })
        .from(transactions)
        .where(and(...conditions)),
    ]);

    const total = countResult[0]?.count ?? 0;

    return reply.send({
      data: rows.map(r => ({ ...r, tags: safeJsonParse<string[]>(r.tags, []) })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    });
  });

  // GET /api/transactions/locations — every transaction with coordinates (for the map view)
  fastify.get('/locations', async (request, reply) => {
    const query = z.object({
      type: z.enum(['income', 'expense']).optional(),
      categoryId: z.string().optional(),
      paymentMethodId: z.string().optional(),
      from: z.string().optional(),
      to: z.string().optional(),
      search: z.string().optional(),
    }).parse(request.query);

    const base = [eq(transactions.userId, request.userId)];
    if (query.type) base.push(eq(transactions.type, query.type));
    if (query.categoryId) base.push(eq(transactions.categoryId, query.categoryId));
    if (query.paymentMethodId) base.push(eq(transactions.paymentMethodId, query.paymentMethodId));
    if (query.from) base.push(gte(transactions.date, query.from));
    if (query.to) base.push(lte(transactions.date, query.to));
    if (query.search) {
      const term = `%${query.search}%`;
      base.push(sql`(${transactions.description} LIKE ${term} OR ${transactions.locationName} LIKE ${term} OR ${transactions.locationAddress} LIKE ${term})`);
    }
    const located = and(...base, isNotNull(transactions.latitude), isNotNull(transactions.longitude));

    const rows = db.select({
      id: transactions.id,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      description: transactions.description,
      date: transactions.date,
      locationName: transactions.locationName,
      locationAddress: transactions.locationAddress,
      latitude: transactions.latitude,
      longitude: transactions.longitude,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
      categoryIcon: categories.icon,
      paymentMethodName: paymentMethods.name,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(located)
      .orderBy(desc(transactions.date), desc(transactions.createdAt))
      .limit(10000)
      .all();

    const total = db.select({ count: sql<number>`count(*)` }).from(transactions).where(and(...base)).get()?.count ?? 0;

    return reply.send({ data: rows, totalInRange: total, unlocatedCount: Math.max(0, total - rows.length) });
  });

  // POST /api/transactions
  fastify.post('/', async (request, reply) => {
    const body = TransactionSchema.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const id = generateId();
    const ts = now();
    const { tags: initialTags, categoryId: initialCatId, description, notes,
      location, locationName, locationAddress, latitude, longitude, ...rest } = body.data;
    const loc = resolveLocation({ location, locationName, locationAddress, latitude, longitude });

    const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
    const defaultCurrency = userSetting?.currency || 'USD';
    const txCurrency = body.data.currency || defaultCurrency;

    // Run automation rules. Fields the user picked are respected unless a rule says to override.
    const auto = applyRulesForNewTransaction(request.userId, {
      description, notes: notes ?? null, amount: rest.amount, type: rest.type, currency: txCurrency,
      categoryId: initialCatId ?? null, paymentMethodId: rest.paymentMethodId ?? null,
      tags: initialTags ?? [], date: rest.date,
    }, { category: !!initialCatId, paymentMethod: !!rest.paymentMethodId });
    const d = auto.draft;

    db.insert(transactions).values({
      id,
      userId: request.userId,
      ...rest,
      ...loc,
      description: d.description,
      notes: d.notes ?? null,
      type: d.type,
      categoryId: d.categoryId ?? null,
      paymentMethodId: d.paymentMethodId ?? null,
      currency: txCurrency,
      tags: JSON.stringify(d.tags),
      createdAt: ts,
      updatedAt: ts,
    }).run();

    const created = db.select().from(transactions).where(eq(transactions.id, id)).get()!;
    await triggerWebhooks(request.userId, 'transaction.created', { ...created, tags: d.tags });
    await auto.afterInsert(id);

    return reply.code(201).send({ ...created, tags: d.tags, appliedRules: auto.matched });
  });

  // GET /api/transactions/:id
  fastify.get('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const row = db.select({
      id: transactions.id,
      userId: transactions.userId,
      categoryId: transactions.categoryId,
      paymentMethodId: transactions.paymentMethodId,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      description: transactions.description,
      notes: transactions.notes,
      date: transactions.date,
      tags: transactions.tags,
      locationName: transactions.locationName,
      locationAddress: transactions.locationAddress,
      latitude: transactions.latitude,
      longitude: transactions.longitude,
      createdAt: transactions.createdAt,
      updatedAt: transactions.updatedAt,
      paymentMethodName: paymentMethods.name,
      paymentMethodIcon: paymentMethods.icon,
      paymentMethodColor: paymentMethods.color,
    })
      .from(transactions)
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
      .get();

    if (!row) return reply.code(404).send({ error: 'Not found' });
    return reply.send({ ...row, tags: safeJsonParse<string[]>(row.tags, []) });
  });

  // PUT /api/transactions/:id
  fastify.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = TransactionSchema.partial().safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input', details: body.error.flatten() });

    const existing = db.select().from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    const description = body.data.description ?? existing.description;
    const notes = body.data.notes !== undefined ? body.data.notes : existing.notes;
    const categoryId = body.data.categoryId !== undefined ? body.data.categoryId : existing.categoryId;
    const currentTags = body.data.tags !== undefined ? body.data.tags : safeJsonParse<string[]>(existing.tags, []);

    // Re-run rules only when what rules look at changed — so manual edits
    // to category/tags aren't silently undone.
    const contentChanged =
      (body.data.description !== undefined && body.data.description !== existing.description) ||
      (body.data.notes !== undefined && body.data.notes !== existing.notes) ||
      (body.data.amount !== undefined && body.data.amount !== existing.amount) ||
      (body.data.type !== undefined && body.data.type !== existing.type);

    const { tags, location, locationName, locationAddress, latitude, longitude, ...rest } = body.data;
    const loc = resolveLocation({ location, locationName, locationAddress, latitude, longitude });
    let next = {
      description, notes: notes ?? null,
      type: (body.data.type ?? existing.type) as 'income' | 'expense',
      categoryId: categoryId ?? null,
      paymentMethodId: (body.data.paymentMethodId !== undefined ? body.data.paymentMethodId : existing.paymentMethodId) ?? null,
      tags: currentTags,
    };
    if (contentChanged) {
      const res = runRules(loadActiveRules(request.userId), {
        ...next, amount: body.data.amount ?? existing.amount, currency: body.data.currency ?? existing.currency,
        date: body.data.date ?? existing.date,
      }, { category: !!next.categoryId, paymentMethod: !!next.paymentMethodId });
      recordMatches(res.matched.map((m) => m.id));
      next = { ...next, ...res.draft, notes: res.draft.notes ?? null, categoryId: res.draft.categoryId ?? null, paymentMethodId: res.draft.paymentMethodId ?? null };
    }

    db.update(transactions).set({
      ...rest,
      ...loc,
      description: next.description,
      notes: next.notes,
      type: next.type,
      categoryId: next.categoryId,
      paymentMethodId: next.paymentMethodId,
      tags: JSON.stringify(next.tags),
      updatedAt: now(),
    }).where(eq(transactions.id, id)).run();

    const updated = db.select().from(transactions).where(eq(transactions.id, id)).get()!;
    await triggerWebhooks(request.userId, 'transaction.updated', updated);
    return reply.send({ ...updated, tags: safeJsonParse<string[]>(updated.tags, []) });
  });

  // DELETE /api/transactions/:id
  fastify.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const existing = db.select().from(transactions)
      .where(and(eq(transactions.id, id), eq(transactions.userId, request.userId)))
      .get();
    if (!existing) return reply.code(404).send({ error: 'Not found' });

    db.delete(transactions).where(eq(transactions.id, id)).run();
    await triggerWebhooks(request.userId, 'transaction.deleted', { id });
    return reply.code(204).send();
  });
};

export default transactionRoutes;
