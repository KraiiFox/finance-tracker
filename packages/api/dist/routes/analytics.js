import { z } from 'zod';
import { db } from '../db/index.js';
import { transactions, categories, recurringBills, users, settings } from '../db/schema.js';
import { eq, and, gte, lte, sql, desc } from 'drizzle-orm';
import { startOfPeriod, endOfPeriod } from '../utils/helpers.js';
const analyticsRoutes = async (fastify) => {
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
        const [income, expenses] = await Promise.all([
            db.select({ total: sql `COALESCE(SUM(amount), 0)` })
                .from(transactions)
                .where(and(...conditions, eq(transactions.type, 'income')))
                .get(),
            db.select({ total: sql `COALESCE(SUM(amount), 0)` })
                .from(transactions)
                .where(and(...conditions, eq(transactions.type, 'expense')))
                .get(),
        ]);
        const totalIncome = income?.total ?? 0;
        const totalExpenses = expenses?.total ?? 0;
        const netSavings = totalIncome - totalExpenses;
        const savingsRate = totalIncome > 0 ? Math.round((netSavings / totalIncome) * 100) : 0;
        // Previous period for comparison
        const prevStart = new Date(startOfPeriod(query.period));
        const prevEnd = new Date(startOfPeriod(query.period));
        prevEnd.setMilliseconds(-1);
        // Count transactions
        const txCount = db.select({ count: sql `count(*)` })
            .from(transactions)
            .where(and(...conditions))
            .get();
        // Upcoming bills
        const today = new Date().toISOString().slice(0, 10);
        const nextWeek = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const upcomingBills = db.select()
            .from(recurringBills)
            .where(and(eq(recurringBills.userId, request.userId), eq(recurringBills.isActive, true), gte(recurringBills.nextDueDate, today), lte(recurringBills.nextDueDate, nextWeek)))
            .all();
        const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
        const userCurrency = userSetting?.currency || 'USD';
        return reply.send({
            period: query.period,
            dateRange: { start, end },
            totalIncome,
            totalExpenses,
            netSavings,
            savingsRate,
            transactionCount: txCount?.count ?? 0,
            upcomingBillsCount: upcomingBills.length,
            upcomingBillsTotal: upcomingBills.reduce((s, b) => s + b.amount, 0),
            currency: userCurrency,
        });
    });
    // GET /api/analytics/spending-by-category
    fastify.get('/spending-by-category', async (request, reply) => {
        const query = z.object({
            period: z.enum(['weekly', 'monthly', 'quarterly', 'yearly']).default('monthly'),
            type: z.enum(['income', 'expense']).default('expense'),
        }).parse(request.query);
        const start = startOfPeriod(query.period).toISOString().slice(0, 10);
        const end = endOfPeriod(query.period).toISOString().slice(0, 10);
        const rows = db.select({
            categoryId: transactions.categoryId,
            categoryName: categories.name,
            categoryIcon: categories.icon,
            categoryColor: categories.color,
            total: sql `COALESCE(SUM(${transactions.amount}), 0)`,
            count: sql `count(*)`,
        })
            .from(transactions)
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .where(and(eq(transactions.userId, request.userId), eq(transactions.type, query.type), gte(transactions.date, start), lte(transactions.date, end)))
            .groupBy(transactions.categoryId)
            .orderBy(desc(sql `COALESCE(SUM(${transactions.amount}), 0)`))
            .all();
        const grandTotal = rows.reduce((s, r) => s + r.total, 0);
        const enriched = rows.map(r => ({
            ...r,
            percentage: grandTotal > 0 ? Math.round((r.total / grandTotal) * 100) : 0,
        }));
        const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
        const userCurrency = userSetting?.currency || 'USD';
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
            const end = `${year}-${month}-31`; // SQLite handles overflow fine
            const [inc, exp] = await Promise.all([
                db.select({ total: sql `COALESCE(SUM(amount), 0)` })
                    .from(transactions)
                    .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'income'), gte(transactions.date, start), lte(transactions.date, end)))
                    .get(),
                db.select({ total: sql `COALESCE(SUM(amount), 0)` })
                    .from(transactions)
                    .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, start), lte(transactions.date, end)))
                    .get(),
            ]);
            results.push({
                month: `${year}-${month}`,
                label: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
                income: inc?.total ?? 0,
                expenses: exp?.total ?? 0,
                net: (inc?.total ?? 0) - (exp?.total ?? 0),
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
        const [incomeRows, expenseRows, allTx] = await Promise.all([
            db.select({
                categoryId: transactions.categoryId,
                name: sql `COALESCE(${categories.name}, 'Other Income')`,
                color: sql `COALESCE(${categories.color}, '#10B981')`,
                total: sql `COALESCE(SUM(${transactions.amount}), 0)`,
            })
                .from(transactions)
                .leftJoin(categories, eq(transactions.categoryId, categories.id))
                .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'income'), gte(transactions.date, start), lte(transactions.date, end)))
                .groupBy(transactions.categoryId)
                .all(),
            db.select({
                categoryId: transactions.categoryId,
                name: sql `COALESCE(${categories.name}, 'Other Expenses')`,
                color: sql `COALESCE(${categories.color}, '#EF4444')`,
                total: sql `COALESCE(SUM(${transactions.amount}), 0)`,
            })
                .from(transactions)
                .leftJoin(categories, eq(transactions.categoryId, categories.id))
                .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, start), lte(transactions.date, end)))
                .groupBy(transactions.categoryId)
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
                .where(and(eq(transactions.userId, request.userId), gte(transactions.date, start), lte(transactions.date, end)))
                .orderBy(desc(transactions.date))
                .all(),
        ]);
        const totalIncome = incomeRows.reduce((s, r) => s + r.total, 0);
        const totalExpenses = expenseRows.reduce((s, r) => s + r.total, 0);
        const netSavings = Math.max(0, totalIncome - totalExpenses);
        const sources = incomeRows.map(r => ({
            categoryId: r.categoryId,
            name: r.name,
            color: r.color,
            amount: r.total,
            percentage: totalIncome > 0 ? Math.round((r.total / totalIncome) * 100) : 0,
            items: allTx.filter(t => t.type === 'income' && (r.categoryId ? t.categoryId === r.categoryId : !t.categoryId)),
        }));
        const destinations = expenseRows.map(r => ({
            categoryId: r.categoryId,
            name: r.name,
            color: r.color,
            amount: r.total,
            percentage: totalIncome > 0 ? Math.round((r.total / totalIncome) * 100) : 0,
            items: allTx.filter(t => t.type === 'expense' && (r.categoryId ? t.categoryId === r.categoryId : !t.categoryId)),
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
        const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, request.userId)).get();
        const userCurrency = userSetting?.currency || 'USD';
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
            db.select({ total: sql `COALESCE(SUM(amount), 0)` }).from(transactions)
                .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, thisMonthStart), lte(transactions.date, thisMonthEnd))).get(),
            db.select({ total: sql `COALESCE(SUM(amount), 0)` }).from(transactions)
                .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, lastMonthStart), lte(transactions.date, lastMonthEnd))).get(),
            db.select({ total: sql `COALESCE(SUM(amount), 0)` }).from(transactions)
                .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'income'), gte(transactions.date, thisMonthStart), lte(transactions.date, thisMonthEnd))).get(),
            db.select({ total: sql `COALESCE(SUM(amount), 0)` }).from(transactions)
                .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'income'), gte(transactions.date, lastMonthStart), lte(transactions.date, lastMonthEnd))).get(),
        ]);
        const insights = [];
        const thisExpTotal = thisExp?.total ?? 0;
        const lastExpTotal = lastExp?.total ?? 0;
        const thisIncTotal = thisInc?.total ?? 0;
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
            }
            else {
                insights.push({
                    type: 'positive',
                    title: 'Good savings rate',
                    message: `You are saving ${savingsRate}% of your income this month.`,
                    value: savingsRate,
                });
            }
        }
        // Top spending category
        const topCat = db.select({
            categoryName: categories.name,
            total: sql `COALESCE(SUM(${transactions.amount}), 0)`,
        })
            .from(transactions)
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .where(and(eq(transactions.userId, request.userId), eq(transactions.type, 'expense'), gte(transactions.date, thisMonthStart), lte(transactions.date, thisMonthEnd)))
            .groupBy(transactions.categoryId)
            .orderBy(desc(sql `COALESCE(SUM(${transactions.amount}), 0)`))
            .limit(1)
            .get();
        if (topCat && topCat.total > 0) {
            insights.push({
                type: 'info',
                title: 'Top spending category',
                message: `${topCat.categoryName ?? 'Uncategorized'} is your highest expense category this month.`,
                value: topCat.total,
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
            const total = upcoming.reduce((s, b) => s + b.amount, 0);
            insights.push({
                type: 'info',
                title: 'Bills due soon',
                message: `You have ${upcoming.length} bill(s) due in the next 7 days totaling ${new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(total)}.`,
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
        const rows = db.select({
            date: transactions.date,
            type: transactions.type,
            total: sql `SUM(amount)`,
        })
            .from(transactions)
            .where(and(eq(transactions.userId, request.userId), gte(transactions.date, query.from), lte(transactions.date, query.to)))
            .groupBy(transactions.date, transactions.type)
            .orderBy(transactions.date)
            .all();
        // Pivot by date
        const byDate = {};
        for (const row of rows) {
            if (!byDate[row.date])
                byDate[row.date] = { date: row.date, income: 0, expenses: 0 };
            if (row.type === 'income')
                byDate[row.date].income = row.total;
            else
                byDate[row.date].expenses = row.total;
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
        })
            .from(transactions)
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .where(and(eq(transactions.userId, request.userId), gte(transactions.date, start), lte(transactions.date, end)))
            .all();
        const parsed = allTx.map(t => ({ ...t, tags: JSON.parse(t.tags) }));
        const incomeTx = parsed.filter(t => t.type === 'income');
        const expenseTx = parsed.filter(t => t.type === 'expense');
        const grossIncome = incomeTx.reduce((s, t) => s + t.amount, 0);
        const totalExpenses = expenseTx.reduce((s, t) => s + t.amount, 0);
        // Classify Deductible Items with IRS Schedule C line codes & LHDN Relief codes
        const deductibleTransactions = expenseTx.filter(t => {
            const tags = t.tags || [];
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
            }
            else if (desc.includes('macbook') || desc.includes('laptop') || desc.includes('computer') || cat.includes('electronics')) {
                irsCategory = 'Line 13 (Depreciation & Equipment)';
                lhdnRelief = 'Lifestyle Relief (Computer / Smartphone / Tablet)';
            }
            else if (desc.includes('health') || desc.includes('dental') || desc.includes('insurance') || cat.includes('health')) {
                irsCategory = 'Line 15 (Insurance & Health)';
                lhdnRelief = 'Medical & Insurance Premium Relief';
            }
            else if (desc.includes('aws') || desc.includes('cloud') || desc.includes('software') || cat.includes('subscriptions')) {
                irsCategory = 'Line 22 (Supplies & Software)';
                lhdnRelief = 'Business Supplies & Tech Relief';
            }
            return {
                ...t,
                irsCategory,
                lhdnRelief,
            };
        });
        const totalDeductible = deductibleTransactions.reduce((s, t) => s + t.amount, 0);
        // IRS Schedule C Categorized Breakdown
        const irsBreakdown = deductibleTransactions.reduce((acc, t) => {
            acc[t.irsCategory] = (acc[t.irsCategory] || 0) + t.amount;
            return acc;
        }, {});
        // LHDN Form B/BE Categorized Breakdown
        const lhdnBreakdown = deductibleTransactions.reduce((acc, t) => {
            acc[t.lhdnRelief] = (acc[t.lhdnRelief] || 0) + t.amount;
            return acc;
        }, {});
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
                email: user?.email || 'user@example.com',
                ssn_tin: 'XXX-XX-8821',
                lhdn_no_cukai: 'SG 2894102930',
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
//# sourceMappingURL=analytics.js.map