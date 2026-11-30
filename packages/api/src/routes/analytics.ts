import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { transactions, categories, paymentMethods, recurringBills, budgets, users, settings } from '../db/schema.js';
import { eq, and, gte, lte, sql, desc, like } from 'drizzle-orm';
import { startOfPeriod, endOfPeriod, safeJsonParse } from '../utils/helpers.js';
import { getUserCurrency, sumIntoCurrency, convertAmount } from '../services/currency.js';
import { buildDeepReport } from '../services/deepAnalytics.js';

const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  // GET /api/analytics/deep?month=YYYY-MM — full analytical report for one month
  fastify.get('/deep', async (request, reply) => {
    const query = z.object({ month: z.string().regex(/^\d{4}-\d{2}$/).optional() }).parse(request.query);
    return reply.send(await buildDeepReport(request.userId, query.month));
  });

  // GET /api/analytics/summary
  fastify.get('/summary', async (request, reply) => {
    const query = z.object({
      period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
    }).parse(request.query);

    const start = startOfPeriod(query.period).toISOString().slice(0, 10);
    const end = endOfPeriod(query.period).toISOString().slice(0, 10);

    const conditions = [
      eq(transactions.userId, request.userId),
      gte(transactions.date, start),
      lte(transactions.date, end),
    ];

    const userCurrency = await getUserCurrency(request.userId);

    const [incomeRows, expenseRows] = await Promise.all([
      db.select({ amount: transactions.amount, currency: transactions.currency })
        .from(transactions)
        .where(and(...conditions, eq(transactions.type, 'income')))
        .all(),
      db.select({ amount: transactions.amount, currency: transactions.currency })
        .from(transactions)
        .where(and(...conditions, eq(transactions.type, 'expense')))
        .all(),
    ]);

    const [totalIncome, totalExpenses] = await Promise.all([
      sumIntoCurrency(incomeRows, userCurrency),
      sumIntoCurrency(expenseRows, userCurrency),
    ]);
    const netSavings = totalIncome - totalExpenses;
    const savingsRate = totalIncome > 0 ? Math.round((netSavings / totalIncome) * 100) : 0;

    // Count transactions
    const txCount = db.select({ count: sql<number>`count(*)` })
      .from(transactions)
      .where(and(...conditions))
      .get();

    // Upcoming bills
    const today = new Date().toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const upcomingBills = db.select()
      .from(recurringBills)
      .where(and(
        eq(recurringBills.userId, request.userId),
        eq(recurringBills.isActive, true),
        gte(recurringBills.nextDueDate, today),
        lte(recurringBills.nextDueDate, nextWeek),
      ))
      .all();

    const upcomingBillsTotal = await sumIntoCurrency(upcomingBills, userCurrency);

    return reply.send({
      period: query.period,
      dateRange: { start, end },
      totalIncome,
      totalExpenses,
      netSavings,
      savingsRate,
      transactionCount: txCount?.count ?? 0,
      upcomingBillsCount: upcomingBills.length,
      upcomingBillsTotal,
      currency: userCurrency,
    });
  });

  // GET /api/analytics/spending-by-category
  fastify.get('/spending-by-category', async (request, reply) => {
    const query = z.object({
      period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly', 'all']).default('monthly'),
      from: z.string().optional(),
      to: z.string().optional(),
      type: z.enum(['income', 'expense']).default('expense'),
      paymentMethodId: z.string().optional(),
      tag: z.string().optional(),
      search: z.string().optional(),
    }).parse(request.query);

    let start = query.from;
    let end = query.to;

    if (!start || !end) {
      if (query.period !== 'all') {
        start = startOfPeriod(query.period).toISOString().slice(0, 10);
        end = endOfPeriod(query.period).toISOString().slice(0, 10);
      }
    }

    const conditions = [
      eq(transactions.userId, request.userId),
      eq(transactions.type, query.type),
    ];
    if (start) conditions.push(gte(transactions.date, start));
    if (end) conditions.push(lte(transactions.date, end));
    if (query.paymentMethodId) conditions.push(eq(transactions.paymentMethodId, query.paymentMethodId));
    if (query.tag) conditions.push(like(transactions.tags, `%"${query.tag}"%`));
    if (query.search) conditions.push(like(transactions.description, `%${query.search}%`));

    const rawRows = db.select({
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryIcon: categories.icon,
      categoryColor: categories.color,
      amount: transactions.amount,
      currency: transactions.currency,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...conditions))
      .all();

    const userCurrency = await getUserCurrency(request.userId);

    const byCategory = new Map<string | null, typeof rawRows>();
    for (const r of rawRows) {
      const key = r.categoryId;
      const list = byCategory.get(key);
      if (list) list.push(r);
      else byCategory.set(key, [r]);
    }

    const rows: Array<{
      categoryId: string | null;
      categoryName: string | null;
      categoryIcon: string | null;
      categoryColor: string | null;
      total: number;
      count: number;
    }> = [];
    for (const [categoryId, list] of byCategory.entries()) {
      const first = list[0];
      const total = await sumIntoCurrency(list, userCurrency);
      rows.push({
        categoryId,
        categoryName: first?.categoryName ?? null,
        categoryIcon: first?.categoryIcon ?? null,
        categoryColor: first?.categoryColor ?? null,
        total,
        count: list.length,
      });
    }
    rows.sort((a, b) => b.total - a.total);

    const grandTotal = rows.reduce((s, r) => s + r.total, 0);
    const enriched = rows.map(r => ({
      ...r,
      percentage: grandTotal > 0 ? Math.round((r.total / grandTotal) * 100) : 0,
    }));

    return reply.send({ data: enriched, total: grandTotal, currency: userCurrency });
  });

  // GET /api/analytics/spending-by-payment-method
  fastify.get('/spending-by-payment-method', async (request, reply) => {
    const query = z.object({
      period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly', 'all']).default('monthly'),
      from: z.string().optional(),
      to: z.string().optional(),
      type: z.enum(['income', 'expense']).default('expense'),
      categoryId: z.string().optional(),
      tag: z.string().optional(),
      search: z.string().optional(),
    }).parse(request.query);

    let start = query.from;
    let end = query.to;

    if (!start || !end) {
      if (query.period !== 'all') {
        start = startOfPeriod(query.period).toISOString().slice(0, 10);
        end = endOfPeriod(query.period).toISOString().slice(0, 10);
      }
    }

    const conditions = [
      eq(transactions.userId, request.userId),
      eq(transactions.type, query.type),
    ];
    if (start) conditions.push(gte(transactions.date, start));
    if (end) conditions.push(lte(transactions.date, end));
    if (query.categoryId) conditions.push(eq(transactions.categoryId, query.categoryId));
    if (query.tag) conditions.push(like(transactions.tags, `%"${query.tag}"%`));
    if (query.search) conditions.push(like(transactions.description, `%${query.search}%`));

    const rawRows = db.select({
      paymentMethodId: transactions.paymentMethodId,
      paymentMethodName: paymentMethods.name,
      paymentMethodColor: paymentMethods.color,
      paymentMethodIcon: paymentMethods.icon,
      amount: transactions.amount,
      currency: transactions.currency,
    })
      .from(transactions)
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(and(...conditions))
      .all();

    const userCurrency = await getUserCurrency(request.userId);

    const byPm = new Map<string | null, typeof rawRows>();
    for (const r of rawRows) {
      const key = r.paymentMethodId;
      const list = byPm.get(key);
      if (list) list.push(r);
      else byPm.set(key, [r]);
    }

    const rows: Array<{
      paymentMethodId: string | null;
      paymentMethodName: string;
      paymentMethodColor: string;
      paymentMethodIcon: string;
      total: number;
      count: number;
    }> = [];
    for (const [pmId, list] of byPm.entries()) {
      const first = list[0];
      const total = await sumIntoCurrency(list, userCurrency);
      rows.push({
        paymentMethodId: pmId,
        paymentMethodName: first?.paymentMethodName ?? 'Unspecified / Cash',
        paymentMethodColor: first?.paymentMethodColor ?? '#6366F1',
        paymentMethodIcon: first?.paymentMethodIcon ?? 'credit-card',
        total,
        count: list.length,
      });
    }
    rows.sort((a, b) => b.total - a.total);

    const grandTotal = rows.reduce((s, r) => s + r.total, 0);
    const enriched = rows.map(r => ({
      ...r,
      percentage: grandTotal > 0 ? Math.round((r.total / grandTotal) * 100) : 0,
    }));

    return reply.send({ data: enriched, total: grandTotal, currency: userCurrency });
  });

  // GET /api/analytics/trends
  fastify.get('/trends', async (request, reply) => {
    const query = z.object({
      months: z.coerce.number().min(1).max(24).default(6),
    }).parse(request.query);

    const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
    const userCurrency = userSetting?.currency || 'USD';

    const results = [];
    for (let i = query.months - 1; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i, 1);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const start = `${year}-${month}-01`;
      // Use the actual last day of the month instead of 31 to avoid fragile overflow
      const lastDay = new Date(year, d.getMonth() + 1, 0).getDate();
      const end = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;

      const [inc, exp] = await Promise.all([
        db.select({ amount: transactions.amount, currency: transactions.currency })
          .from(transactions)
          .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'income'), gte(transactions.date, start), lte(transactions.date, end)))
          .all(),
        db.select({ amount: transactions.amount, currency: transactions.currency })
          .from(transactions)
          .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, start), lte(transactions.date, end)))
          .all(),
      ]);

      const [incomeTotal, expenseTotal] = await Promise.all([
        sumIntoCurrency(inc, userCurrency),
        sumIntoCurrency(exp, userCurrency),
      ]);

      results.push({
        month: `${year}-${month}`,
        label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        income: incomeTotal,
        expenses: expenseTotal,
        net: incomeTotal - expenseTotal,
        currency: userCurrency,
      });
    }

    return reply.send(results);
  });

  // GET /api/analytics/cashflow-sankey
  fastify.get('/cashflow-sankey', async (request, reply) => {
    const query = z.object({
      period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
    }).parse(request.query);

    const start = startOfPeriod(query.period).toISOString().slice(0, 10);
    const end = endOfPeriod(query.period).toISOString().slice(0, 10);

    const [incCat, expCat, allTx] = await Promise.all([
      db.select({
        categoryId: transactions.categoryId,
        name: sql<string>`COALESCE(${categories.name}, 'Other Income')`,
        color: sql<string>`COALESCE(${categories.color}, '#10B981')`,
        amount: transactions.amount,
        currency: transactions.currency,
      })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .where(and(
          eq(transactions.userId, request.userId),
          eq(transactions.type, 'income'),
          gte(transactions.date, start),
          lte(transactions.date, end),
        ))
        .all(),
      db.select({
        categoryId: transactions.categoryId,
        name: sql<string>`COALESCE(${categories.name}, 'Other Expenses')`,
        color: sql<string>`COALESCE(${categories.color}, '#EF4444')`,
        amount: transactions.amount,
        currency: transactions.currency,
      })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .where(and(
          eq(transactions.userId, request.userId),
          eq(transactions.type, 'expense'),
          gte(transactions.date, start),
          lte(transactions.date, end),
        ))
        .all(),
      db.select({
        id: transactions.id,
        type: transactions.type,
        description: transactions.description,
        amount: transactions.amount,
        currency: transactions.currency,
        date: transactions.date,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
      })
        .from(transactions)
        .leftJoin(categories, eq(transactions.categoryId, categories.id))
        .where(and(
          eq(transactions.userId, request.userId),
          gte(transactions.date, start),
          lte(transactions.date, end),
        ))
        .orderBy(desc(transactions.date))
        .all(),
    ]);

    const userCurrency = await getUserCurrency(request.userId);

    const incomeRows: Array<{ categoryId: string | null; name: string; color: string; items: typeof allTx }> = [];
    const incByCat = new Map<string | null, typeof incCat>();
    for (const r of incCat) {
      const list = incByCat.get(r.categoryId);
      if (list) list.push(r);
      else incByCat.set(r.categoryId, [r]);
    }
    for (const [categoryId, list] of incByCat.entries()) {
      const first = list[0];
      incomeRows.push({
        categoryId,
        name: String(first.name),
        color: String(first.color),
        items: allTx.filter(t => t.type === 'income' && (categoryId ? t.categoryId === categoryId : !t.categoryId)),
      });
    }

    const expenseRows: Array<{ categoryId: string | null; name: string; color: string; items: typeof allTx }> = [];
    const expByCat = new Map<string | null, typeof expCat>();
    for (const r of expCat) {
      const list = expByCat.get(r.categoryId);
      if (list) list.push(r);
      else expByCat.set(r.categoryId, [r]);
    }
    for (const [categoryId, list] of expByCat.entries()) {
      const first = list[0];
      expenseRows.push({
        categoryId,
        name: String(first.name),
        color: String(first.color),
        items: allTx.filter(t => t.type === 'expense' && (categoryId ? t.categoryId === categoryId : !t.categoryId)),
      });
    }

    const incomeTotals = await Promise.all(incomeRows.map(g => sumIntoCurrency(g.items, userCurrency)));
    const expenseTotals = await Promise.all(expenseRows.map(g => sumIntoCurrency(g.items, userCurrency)));

    const totalIncome = incomeTotals.reduce((s, n) => s + n, 0);
    const totalExpenses = expenseTotals.reduce((s, n) => s + n, 0);
    const netSavings = Math.max(0, totalIncome - totalExpenses);

    const sources = incomeRows.map((r, i) => ({
      categoryId: r.categoryId,
      name: r.name,
      color: r.color,
      amount: incomeTotals[i],
      percentage: totalIncome > 0 ? Math.round((incomeTotals[i] / totalIncome) * 100) : 0,
      items: r.items,
    }));

    const destinations = expenseRows.map((r, i) => ({
      categoryId: r.categoryId,
      name: r.name,
      color: r.color,
      amount: expenseTotals[i],
      percentage: totalIncome > 0 ? Math.round((expenseTotals[i] / totalIncome) * 100) : 0,
      items: r.items,
    }));

    if (netSavings > 0) {
      destinations.push({
        categoryId: 'net-savings',
        name: 'Net Savings & Surplus',
        color: '#10B981',
        amount: netSavings,
        percentage: totalIncome > 0 ? Math.round((netSavings / totalIncome) * 100) : 0,
        items: [],
      });
    }

    return reply.send({
      period: query.period,
      totalIncome,
      totalExpenses,
      netSavings,
      sources: sources.length > 0 ? sources : [{ name: 'Total Income Pool', color: '#10B981', amount: totalIncome, percentage: 100 }],
      destinations,
      currency: userCurrency,
    });
  });

  // GET /api/analytics/insights
  fastify.get('/insights', async (request, reply) => {
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const thisMonthEnd = endOfPeriod('monthly').toISOString().slice(0, 10);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 10);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0).toISOString().slice(0, 10);

    const [thisExp, lastExp, thisInc, lastInc] = await Promise.all([
      db.select({ amount: transactions.amount, currency: transactions.currency }).from(transactions)
        .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, thisMonthStart), lte(transactions.date, thisMonthEnd))).all(),
      db.select({ amount: transactions.amount, currency: transactions.currency }).from(transactions)
        .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, lastMonthStart), lte(transactions.date, lastMonthEnd))).all(),
      db.select({ amount: transactions.amount, currency: transactions.currency }).from(transactions)
        .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'income'), gte(transactions.date, thisMonthStart), lte(transactions.date, thisMonthEnd))).all(),
      db.select({ amount: transactions.amount, currency: transactions.currency }).from(transactions)
        .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'income'), gte(transactions.date, lastMonthStart), lte(transactions.date, lastMonthEnd))).all(),
    ]);

    const userCurrency = await getUserCurrency(request.userId);

    const insights = [];

    const [thisExpTotal, lastExpTotal, thisIncTotal] = await Promise.all([
      sumIntoCurrency(thisExp, userCurrency),
      sumIntoCurrency(lastExp, userCurrency),
      sumIntoCurrency(thisInc, userCurrency),
    ]);

    if (lastExpTotal > 0) {
      const diff = ((thisExpTotal - lastExpTotal) / lastExpTotal) * 100;
      if (Math.abs(diff) > 5) {
        insights.push({
          type: diff > 0 ? 'warning' : 'positive',
          title: diff > 0 ? 'Spending increased' : 'Spending decreased',
          message: `Your spending is ${Math.abs(Math.round(diff))}% ${diff > 0 ? 'higher' : 'lower'} than last month.`,
          value: diff,
        });
      }
    }

    if (thisIncTotal > 0) {
      const savingsRate = Math.round(((thisIncTotal - thisExpTotal) / thisIncTotal) * 100);
      if (savingsRate < 20) {
        insights.push({
          type: 'warning',
          title: 'Low savings rate',
          message: `You are saving ${Math.max(0, savingsRate)}% of your income this month. Aim for at least 20%.`,
          value: savingsRate,
        });
      } else {
        insights.push({
          type: 'positive',
          title: 'Good savings rate',
          message: `You are saving ${savingsRate}% of your income this month.`,
          value: savingsRate,
        });
      }
    }

    // Top spending category
    const topCatRows = db.select({
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      amount: transactions.amount,
      currency: transactions.currency,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, thisMonthStart), lte(transactions.date, thisMonthEnd)))
      .all();

    const topCatTotals = new Map<string | null, number>();
    for (const r of topCatRows) {
      const conv = await convertAmount(r.amount, r.currency ?? 'USD', userCurrency);
      topCatTotals.set(r.categoryId, (topCatTotals.get(r.categoryId) ?? 0) + conv);
    }
    let topCatName: string | null = null;
    let topCatTotal = 0;
    for (const r of topCatRows) {
      const t = topCatTotals.get(r.categoryId) ?? 0;
      if (t > topCatTotal) {
        topCatTotal = t;
        topCatName = r.categoryName;
      }
    }

    if (topCatTotal > 0) {
      insights.push({
        type: 'info',
        title: 'Top spending category',
        message: `${topCatName ?? 'Uncategorized'} is your highest expense category this month.`,
        value: topCatTotal,
      });
    }

    // Upcoming bills warning
    const today = new Date().toISOString().slice(0, 10);
    const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const upcoming = db.select()
      .from(recurringBills)
      .where(and(eq(recurringBills.userId, request.userId), eq(recurringBills.isActive, true), gte(recurringBills.nextDueDate, today), lte(recurringBills.nextDueDate, nextWeek)))
      .all();

    if (upcoming.length > 0) {
      const total = await sumIntoCurrency(upcoming, userCurrency);
      insights.push({
        type: 'info',
        title: 'Bills due soon',
        message: `You have ${upcoming.length} bill(s) due in the next 7 days totaling ${new Intl.NumberFormat('en-US', { style: 'currency', currency: userCurrency }).format(total)}.`,
        value: total,
      });
    }

    return reply.send(insights);
  });

  // GET /api/analytics/daily
  fastify.get('/daily', async (request, reply) => {
    const query = z.object({
      from: z.string().default(startOfPeriod('monthly').toISOString().slice(0, 10)),
      to: z.string().default(endOfPeriod('monthly').toISOString().slice(0, 10)),
    }).parse(request.query);

    const userCurrency = await getUserCurrency(request.userId);

    const rows = db.select({
      date: transactions.date,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
    })
      .from(transactions)
      .where(and(
        eq(transactions.userId, request.userId),
        gte(transactions.date, query.from),
        lte(transactions.date, query.to),
      ))
      .orderBy(transactions.date)
      .all();

    // Pivot by date
    const byDate: Record<string, { date: string; income: number; expenses: number }> = {};
    for (const row of rows) {
      if (!byDate[row.date]) byDate[row.date] = { date: row.date, income: 0, expenses: 0 };
      const conv = await convertAmount(row.amount, row.currency ?? 'USD', userCurrency);
      if (row.type === 'income') byDate[row.date].income += conv;
      else byDate[row.date].expenses += conv;
    }

    return reply.send(Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date)));
  });

  // GET /api/analytics/tax-report (IRS & LHDN Ready)
  fastify.get('/tax-report', async (request, reply) => {
    const query = z.object({
      year: z.coerce.number().min(2000).max(2100).default(new Date().getFullYear()),
    }).parse(request.query);

    const start = `${query.year}-01-01`;
    const end = `${query.year}-12-31`;

    const allTx = db.select({
      id: transactions.id,
      date: transactions.date,
      description: transactions.description,
      amount: transactions.amount,
      type: transactions.type,
      tags: transactions.tags,
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      currency: transactions.currency,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(eq(transactions.userId, request.userId), gte(transactions.date, start), lte(transactions.date, end)))
      .all();

    const userCurrency = await getUserCurrency(request.userId);

    const parsed = allTx.map(t => ({ ...t, tags: safeJsonParse<string[]>(t.tags, []) }));

    const incomeTx = parsed.filter(t => t.type === 'income');
    const expenseTx = parsed.filter(t => t.type === 'expense');

    const grossIncome = await sumIntoCurrency(incomeTx, userCurrency);
    const totalExpenses = await sumIntoCurrency(expenseTx, userCurrency);

    // Classify Deductible Items with IRS Schedule C line codes & LHDN Relief codes
    const deductibleTransactions = expenseTx.filter(t => {
      const tags: string[] = t.tags || [];
      const hasTaxTag = tags.some(tag => {
        const l = tag.toLowerCase();
        return l.includes('tax') || l.includes('business') || l.includes('work') || l.includes('deductible');
      });
      const cat = t.categoryName?.toLowerCase() ?? '';
      const isDeductibleCat = cat.includes('business') || cat.includes('health') || cat.includes('education') || cat.includes('services') || cat.includes('electronics');
      return hasTaxTag || isDeductibleCat;
    }).map(t => {
      const cat = t.categoryName?.toLowerCase() ?? '';
      const desc = t.description.toLowerCase();
      let irsCategory = 'Line 27a (Other Expenses)';
      let lhdnRelief = 'Lifestyle & Equipment Relief';

      if (desc.includes('cpa') || desc.includes('tax') || desc.includes('legal') || cat.includes('services')) {
        irsCategory = 'Line 17 (Legal & Professional Services)';
        lhdnRelief = 'Professional Services & Tax Filing Relief';
      } else if (desc.includes('macbook') || desc.includes('laptop') || desc.includes('computer') || cat.includes('electronics')) {
        irsCategory = 'Line 13 (Depreciation & Equipment)';
        lhdnRelief = 'Lifestyle Relief (Computer / Smartphone / Tablet)';
      } else if (desc.includes('health') || desc.includes('dental') || desc.includes('insurance') || cat.includes('health')) {
        irsCategory = 'Line 15 (Insurance & Health)';
        lhdnRelief = 'Medical & Insurance Premium Relief';
      } else if (desc.includes('aws') || desc.includes('cloud') || desc.includes('software') || cat.includes('subscriptions')) {
        irsCategory = 'Line 22 (Supplies & Software)';
        lhdnRelief = 'Business Supplies & Tech Relief';
      }

      return {
        ...t,
        irsCategory,
        lhdnRelief,
      };
    });

    const totalDeductible = await sumIntoCurrency(deductibleTransactions, userCurrency);

    // IRS Schedule C Categorized Breakdown
    const irsBreakdown: Record<string, number> = {};
    for (const t of deductibleTransactions) {
      const conv = await convertAmount(t.amount, t.currency ?? 'USD', userCurrency);
      irsBreakdown[t.irsCategory] = (irsBreakdown[t.irsCategory] || 0) + conv;
    }

    // LHDN Form B/BE Categorized Breakdown
    const lhdnBreakdown: Record<string, number> = {};
    for (const t of deductibleTransactions) {
      const conv = await convertAmount(t.amount, t.currency ?? 'USD', userCurrency);
      lhdnBreakdown[t.lhdnRelief] = (lhdnBreakdown[t.lhdnRelief] || 0) + conv;
    }

    // LHDN Personal Relief (Standard individual relief)
    const lhdnPersonalRelief = 9000;
    const totalLhdnReliefs = lhdnPersonalRelief + totalDeductible;

    // Fetch User Info for Official Print Return
    const user = db.select({
      displayName: users.displayName,
      username: users.username,
      email: users.email,
    }).from(users).where(eq(users.id, request.userId)).get();

    const taxpayerName = user?.displayName || user?.username || 'Taxpayer';

    return reply.send({
      year: query.year,
      taxpayer: {
        name: taxpayerName,
        email: user?.email || '',
        ssn_tin: null,
        lhdn_no_cukai: null,
        businessName: `${taxpayerName} Consulting / Services`,
        accountingMethod: 'Cash',
      },
      grossIncome,
      totalExpenses,
      totalDeductible,
      netTaxableIncome: Math.max(0, grossIncome - totalDeductible),
      deductibleItemCount: deductibleTransactions.length,
      irsScheduleC: {
        formName: 'SCHEDULE C (Form 1040)',
        formTitle: 'Profit or Loss From Business (Sole Proprietorship)',
        department: 'Internal Revenue Service — Department of the Treasury',
        grossReceipts: grossIncome,
        totalDeductions: totalDeductible,
        netProfitLoss: grossIncome - totalDeductible,
        categories: irsBreakdown,
      },
      lhdnFormB: {
        formName: 'BORANG BE / B (YA ' + query.year + ')',
        formTitle: 'Penyata Pelepasan Cukai & Ringkasan Transaksi e-Filing',
        department: 'Lembaga Hasil Dalam Negeri Malaysia (HASiL)',
        aggregateIncome: grossIncome,
        personalRelief: lhdnPersonalRelief,
        totalItemizedReliefs: totalDeductible,
        totalReliefsClaimed: totalLhdnReliefs,
        chargeableIncome: Math.max(0, grossIncome - totalLhdnReliefs),
        reliefCategories: lhdnBreakdown,
      },
      deductibleTransactions,
    });
  });
};

export default analyticsRoutes;
