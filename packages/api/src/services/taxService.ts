/** Puts the stored tax rules, income records, claims and transactions together for one year. */
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { db } from '../db/index.js';
import { categories, receipts, taxClaims, taxIncome, transactions } from '../db/schema.js';
import { generateId, now, safeJsonParse } from '../utils/helpers.js';
import { getServerRate } from './currency.js';
import { linkReceiptsToClaim } from './receipts.js';
import { calculateTax, claimStatus, countedIncome, suggestRelief, type Answers } from './taxCalc.js';
import { getRelief, getTaxYear, TAX_YEARS } from './taxRules.js';

export const unsupportedYear = (year: number) =>
  `There are no tax rules for ${year} in the app yet. Available: ${TAX_YEARS.map((y) => y.year).join(', ')}.`;

/** Amount in RM, or null when no exchange rate is available (never a guess). */
export async function toMyr(amount: number, currency: string): Promise<number | null> {
  if (currency.toUpperCase() === 'MYR') return amount;
  try {
    return Math.round(amount * (await getServerRate(currency, 'MYR')) * 100) / 100;
  } catch {
    return null;
  }
}

export async function buildTaxSummary(userId: string, year: number) {
  const rules = getTaxYear(year);
  if (!rules) return { error: unsupportedYear(year) };

  const income = db.select().from(taxIncome)
    .where(and(eq(taxIncome.userId, userId), eq(taxIncome.year, year))).orderBy(taxIncome.month, taxIncome.createdAt).all();
  const claimRows = db.select().from(taxClaims)
    .where(and(eq(taxClaims.userId, userId), eq(taxClaims.year, year))).orderBy(desc(taxClaims.date), desc(taxClaims.createdAt)).all();
  const files = db.select({ id: receipts.id, name: receipts.name, claimId: receipts.claimId, incomeId: receipts.incomeId })
    .from(receipts).where(eq(receipts.userId, userId)).all();

  const claims = claimRows.filter((c) => !c.dismissed).flatMap((row) => {
    const relief = getRelief(year, row.reliefId);
    if (!relief) return [];
    const answers = safeJsonParse<Answers>(row.answers, {});
    return [{
      id: row.id, reliefId: row.reliefId, reliefName: relief.name, transactionId: row.transactionId,
      description: row.description, amount: relief.fixed ? relief.limit : row.amount, date: row.date, answers,
      status: claimStatus(relief, answers),
      unanswered: relief.conditions.filter((c) => !answers[c.id]).map((c) => c.text),
      receipts: files.filter((f) => f.claimId === row.id).map(({ id, name }) => ({ id, name })),
    }];
  });

  const calculation = calculateTax(rules, income, claims);
  const usage = new Map(calculation.reliefs.map((u) => [u.id, u]));

  // Purchases worth asking about: not yet claimed and not marked "not for tax"
  const handled = new Set(claimRows.map((c) => c.transactionId));
  const spending = db.select({
    id: transactions.id, date: transactions.date, description: transactions.description, notes: transactions.notes,
    amount: transactions.amount, currency: transactions.currency, categoryName: categories.name,
  }).from(transactions).leftJoin(categories, eq(transactions.categoryId, categories.id))
    .where(and(eq(transactions.userId, userId), eq(transactions.type, 'expense'), gte(transactions.date, `${year}-01-01`), lte(transactions.date, `${year}-12-31`)))
    .orderBy(desc(transactions.date)).all();
  const suggestions = [];
  for (const t of spending) {
    if (handled.has(t.id)) continue;
    const relief = suggestRelief(rules, `${t.description} ${t.notes ?? ''}`);
    if (!relief) continue;
    suggestions.push({
      transactionId: t.id, date: t.date, description: t.description, categoryName: t.categoryName,
      amount: await toMyr(t.amount, t.currency), originalAmount: t.amount, originalCurrency: t.currency,
      reliefId: relief.id, reliefName: relief.name,
    });
  }

  const counted = new Set(countedIncome(income).map((r) => r.id));
  return {
    year, status: rules.status, note: rules.note, checkedOn: rules.checkedOn, sources: rules.sources,
    calculation,
    reliefs: rules.reliefs.map((r) => ({ ...r, keywords: undefined, ...usage.get(r.id)! })),
    income: income.map((r) => ({
      ...r, userId: undefined,
      /** False for payslips already covered by the employer's EA form */
      counted: counted.has(r.id),
      receipts: files.filter((f) => f.incomeId === r.id).map(({ id, name }) => ({ id, name })),
    })),
    claims,
    suggestions,
    /** Marked "not for tax"; deleting one brings its suggestion back */
    dismissed: claimRows.filter((c) => c.dismissed).map((c) => ({ id: c.id, transactionId: c.transactionId, description: c.description, date: c.date })),
  };
}

export async function lookUpReliefs(userId: string, year: number, query: string) {
  const summary = await buildTaxSummary(userId, year);
  if ('error' in summary) return summary;
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const guess = query ? suggestRelief(getTaxYear(year)!, query) : null;
  const matches = summary.reliefs.filter((r) => {
    if (!words.length || r.id === guess?.id) return true;
    const text = `${r.name} ${r.summary} ${r.conditions.map((c) => c.text).join(' ')}`.toLowerCase();
    return words.some((w) => text.includes(w));
  });
  // Nothing matched: give the full list so the model can judge, rather than implying "no"
  const list = matches.length ? matches : summary.reliefs;
  const detailed = list.length <= 8;
  return {
    year, rulesStatus: summary.status, note: summary.note, sources: summary.sources, matched: matches.length > 0,
    reliefs: list.map((r) => ({
      id: r.id, name: r.name, limit: r.limit, remaining: r.remaining, summary: r.summary,
      ...(detailed ? { conditions: r.conditions.map((c) => c.text), documents: r.documents } : {}),
      ...(r.check ? { check: r.check } : {}),
    })),
  };
}

export async function proposeClaim(userId: string, transactionId: string, reliefId: string) {
  const tx = db.select().from(transactions).where(and(eq(transactions.id, transactionId), eq(transactions.userId, userId))).get();
  if (!tx) return { error: 'Transaction not found. Look it up with search_transactions first.' };
  const created = await createClaim(userId, { year: Number(tx.date.slice(0, 4)), reliefId, transactionId, answers: {} });
  if ('error' in created) return created;
  return { success: true, id: created.id, message: `Added "${tx.description}" to the Tax page. It counts once the user answers its conditions there.` };
}

export interface NewClaim {
  year: number;
  reliefId: string;
  transactionId?: string | null;
  description?: string;
  amount?: number;
  date?: string | null;
  answers: Answers;
  dismissed?: boolean;
}

/** Shared by the Tax page and the assistant, so both follow the same checks. */
export async function createClaim(userId: string, input: NewClaim): Promise<{ id: string } | { error: string; code: number }> {
  const relief = getRelief(input.year, input.reliefId);
  if (!relief) return { error: getTaxYear(input.year) ? 'Unknown tax relief.' : unsupportedYear(input.year), code: 400 };
  if (relief.automatic) return { error: `${relief.name} is given automatically.`, code: 400 };

  let { description, amount, date } = input;
  if (input.transactionId) {
    const tx = db.select().from(transactions).where(and(eq(transactions.id, input.transactionId), eq(transactions.userId, userId))).get();
    if (!tx) return { error: 'Transaction not found.', code: 404 };
    if (tx.type !== 'expense') return { error: 'Only expenses can be claimed.', code: 400 };
    if (Number(tx.date.slice(0, 4)) !== input.year) return { error: `That expense is dated ${tx.date}, so it belongs to YA ${tx.date.slice(0, 4)}.`, code: 400 };
    if (db.select({ id: taxClaims.id }).from(taxClaims).where(eq(taxClaims.transactionId, tx.id)).get()) return { error: 'That expense is already on the Tax page.', code: 409 };
    const myr = await toMyr(tx.amount, tx.currency);
    amount ??= myr ?? (input.dismissed ? 0 : undefined);
    if (myr !== null && amount !== undefined && amount > myr + 0.005 && tx.currency.toUpperCase() === 'MYR') return { error: 'The claim is more than the expense itself.', code: 400 };
    description ||= tx.description;
    date = tx.date;
  }
  if (relief.fixed) amount = relief.limit;
  if (amount === undefined) return { error: 'Enter the amount in RM.', code: 400 };
  if (date && Number(date.slice(0, 4)) !== input.year) return { error: `The date must be in ${input.year}.`, code: 400 };

  const id = generateId();
  const ts = now();
  db.insert(taxClaims).values({
    id, userId, year: input.year, reliefId: relief.id, transactionId: input.transactionId ?? null,
    description: description || relief.name, amount, date: date ?? null, answers: JSON.stringify(input.answers),
    dismissed: input.dismissed ?? false, createdAt: ts, updatedAt: ts,
  }).run();
  if (input.transactionId) linkReceiptsToClaim(id, input.transactionId);
  return { id };
}
