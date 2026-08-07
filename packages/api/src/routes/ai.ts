import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { aiConversations, settings, transactions, categories, recurringBills, budgets } from '../db/schema.js';
import { eq, and, gte, lte, sql, desc, like } from 'drizzle-orm';
import { generateId, now, startOfPeriod, endOfPeriod, addPeriod, todayString } from '../utils/helpers.js';
import { triggerWebhooks } from '../services/webhooks.js';
import { getUserCurrency, sumIntoCurrency } from '../services/currency.js';
import OpenAI from 'openai';

const SYSTEM_PROMPT = `You are an advanced, autonomous personal finance manager embedded in a secure financial tracking application.
You can analyze financial data AND actively manage the user's transactions, recurring bills, budgets, and categories when requested.

RULES & AUTOMATION DIRECTIVES:
1. NEVER ask the user to provide raw database IDs (e.g. m8734hf7843 or UUIDs). Always use human-readable names (e.g. billName: "Netflix", categoryName: "Housing") when executing tools.
2. When the user says they paid a bill (e.g. "I paid Netflix" or "Mark rent as paid"), IMMEDIATELY call mark_bill_paid with billName set to that bill's name (e.g. billName: "Netflix").
3. Confirm actions clearly when you create, edit, or delete items.
4. Always format your responses using rich, structured Markdown.
5. When executing tools, place [CARD:0], [CARD:1], etc. inline in your text right where the visual card/widget should appear (e.g. "Here is your spending breakdown:\n\n[CARD:0]\n\nAs you can see, Food is your top category.").
6. STRICT PROHIBITION: Do NOT write raw Markdown tables (| Category | Amount |) or itemized lists when a tool is called. The rich interactive card handles the visual display. Your written response MUST ONLY contain brief narrative insights and analysis. Writing markdown tables when a tool is executed is strictly forbidden.
7. Use bold text for all currency amounts (e.g. **$1,234.56**), category names, and key financial metrics.
8. Do NOT use emojis. Keep the presentation modern, clean, and professional.`;

// OpenAI Tools Definitions
const AI_TOOLS: OpenAI.ChatCompletionTool[] = [
  // QUERY TOOLS
  {
    type: 'function',
    function: {
      name: 'search_transactions',
      description: 'Search and filter transactions with custom criteria like date range, category, amount, or keyword.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['income', 'expense'], description: 'Filter by transaction type' },
          categoryName: { type: 'string', description: 'Filter by category name (e.g. Groceries, Housing, Salary)' },
          startDate: { type: 'string', description: 'Start date in YYYY-MM-DD format' },
          endDate: { type: 'string', description: 'End date in YYYY-MM-DD format' },
          minAmount: { type: 'number', description: 'Minimum transaction amount' },
          maxAmount: { type: 'number', description: 'Maximum transaction amount' },
          search: { type: 'string', description: 'Search term in description or notes' },
          limit: { type: 'number', description: 'Max items to return (default 20, max 100)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_spending_by_category',
      description: 'Get category breakdown and percentages for expenses or income over a specific timeframe.',
      parameters: {
        type: 'object',
        properties: {
          period: { type: 'string', enum: ['weekly', 'monthly', 'quarterly', 'yearly'], default: 'monthly' },
          type: { type: 'string', enum: ['income', 'expense'], default: 'expense' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_monthly_trends',
      description: 'Retrieve monthly income, expense, and net savings totals for the past N months.',
      parameters: {
        type: 'object',
        properties: {
          months: { type: 'number', description: 'Number of past months to analyze (1-24)', default: 6 },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_recurring_bills_status',
      description: 'Get all active or inactive recurring bills, next due dates, frequency, and payment status.',
      parameters: {
        type: 'object',
        properties: {
          dueWithinDays: { type: 'number', description: 'Filter bills due within the next N days' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_budget_analysis',
      description: 'Get active budget targets, current spending against each budget, remaining amounts, and percentage used.',
      parameters: {
        type: 'object',
        properties: {},
      },
    },
  },

  // MUTATION & MANAGEMENT TOOLS
  {
    type: 'function',
    function: {
      name: 'add_transaction',
      description: 'Add a new transaction (expense or income) to the database.',
      parameters: {
        type: 'object',
        required: ['type', 'amount', 'description'],
        properties: {
          type: { type: 'string', enum: ['income', 'expense'] },
          amount: { type: 'number', description: 'Monetary amount (must be positive)' },
          description: { type: 'string', description: 'What the transaction was for' },
          date: { type: 'string', description: 'Date in YYYY-MM-DD format (defaults to today if omitted)' },
          categoryName: { type: 'string', description: 'Category name (e.g. Groceries, Utilities, Salary)' },
          notes: { type: 'string', description: 'Optional additional notes' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags array' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_transaction',
      description: 'Delete a transaction by transaction ID.',
      parameters: {
        type: 'object',
        required: ['transactionId'],
        properties: {
          transactionId: { type: 'string' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_budget',
      description: 'Create a new budget goal or spending limit.',
      parameters: {
        type: 'object',
        required: ['name', 'amount'],
        properties: {
          name: { type: 'string', description: 'Budget name (e.g. Monthly Dining Budget)' },
          amount: { type: 'number', description: 'Budget limit amount' },
          period: { type: 'string', enum: ['weekly', 'monthly', 'quarterly', 'yearly'], default: 'monthly' },
          categoryName: { type: 'string', description: 'Optional category name to lock budget to' },
          startDate: { type: 'string', description: 'Start date in YYYY-MM-DD format' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_recurring_bill',
      description: 'Add a new recurring bill or subscription to track.',
      parameters: {
        type: 'object',
        required: ['name', 'amount', 'frequency', 'nextDueDate'],
        properties: {
          name: { type: 'string', description: 'Bill name (e.g. Netflix, Rent, Electricity)' },
          amount: { type: 'number', description: 'Bill amount' },
          frequency: { type: 'string', enum: ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'] },
          nextDueDate: { type: 'string', description: 'Next due date in YYYY-MM-DD format' },
          categoryName: { type: 'string', description: 'Category name' },
          autoLog: { type: 'boolean', description: 'Auto-create transaction on due date' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'mark_bill_paid',
      description: 'Mark a recurring bill as paid by bill name (e.g. Netflix, Rent, Electricity) or ID. Advances next due date and automatically creates expense transaction.',
      parameters: {
        type: 'object',
        properties: {
          billName: { type: 'string', description: 'Name of the bill (e.g. Netflix, Rent, Gym)' },
          billId: { type: 'string', description: 'Optional bill ID if known' },
          paidDate: { type: 'string', description: 'Date paid in YYYY-MM-DD format (defaults to today)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_category',
      description: 'Create a new category for organizing transactions.',
      parameters: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', description: 'Category name' },
          type: { type: 'string', enum: ['expense', 'income', 'both'], default: 'expense' },
          color: { type: 'string', description: 'Hex color code (e.g. #6366F1)' },
          icon: { type: 'string', description: 'Icon identifier' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_transaction',
      description: 'Update an existing transaction by its exact transaction ID.',
      parameters: {
        type: 'object',
        required: ['transactionId'],
        properties: {
          transactionId: { type: 'string', description: 'Exact ID of the transaction to update' },
          newDescription: { type: 'string', description: 'New description text' },
          newAmount: { type: 'number', description: 'New amount' },
          currency: { type: 'string', description: 'Currency code (e.g. USD, EUR, MYR)' },
          categoryName: { type: 'string', description: 'New category name' },
          newNotes: { type: 'string', description: 'New notes' },
          newDate: { type: 'string', description: 'New date in YYYY-MM-DD format' },
          tags: { type: 'array', items: { type: 'string' }, description: 'New list of tags' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_tax_report',
      description: 'Generate a summary tax report for a specific tax year, breaking down gross income, deductible expenses, and category summaries.',
      parameters: {
        type: 'object',
        properties: {
          year: { type: 'number', description: 'Tax year (e.g. 2025 or 2026)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_auto_rule',
      description: 'Create an automated categorization rule (e.g. if description contains Starbucks, automatically assign Coffee category).',
      parameters: {
        type: 'object',
        required: ['ruleName', 'matchKeyword'],
        properties: {
          ruleName: { type: 'string', description: 'Name of the rule' },
          matchKeyword: { type: 'string', description: 'Keyword to match in transaction description (e.g. Starbucks, Uber, Gas)' },
          categoryName: { type: 'string', description: 'Category to auto-assign' },
          autoTags: { type: 'array', items: { type: 'string' }, description: 'Tags to auto-assign' },
        },
      },
    },
  },
];

async function findCategoryByName(userId: string, name: string) {
  const cat = db.select().from(categories)
    .where(and(eq(categories.userId, userId), sql`LOWER(${categories.name}) = LOWER(${name})`))
    .get();
  return cat ? cat.id : null;
}

async function executeTool(userId: string, name: string, args: Record<string, any>): Promise<any> {
  // 1. QUERY TOOLS
  if (name === 'search_transactions') {
    const limit = Math.min(args.limit ?? 20, 100);
    const conditions = [eq(transactions.userId, userId)];

    if (args.type) conditions.push(eq(transactions.type, args.type));
    if (args.startDate) conditions.push(gte(transactions.date, args.startDate));
    if (args.endDate) conditions.push(lte(transactions.date, args.endDate));
    if (args.minAmount) conditions.push(gte(transactions.amount, args.minAmount));
    if (args.maxAmount) conditions.push(lte(transactions.amount, args.maxAmount));
    if (args.search) conditions.push(like(transactions.description, `%${args.search}%`));

    const rows = db.select({
      id: transactions.id,
      date: transactions.date,
      type: transactions.type,
      amount: transactions.amount,
      description: transactions.description,
      categoryName: categories.name,
      notes: transactions.notes,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...conditions))
      .orderBy(desc(transactions.date))
      .limit(limit)
      .all();

    if (args.categoryName) {
      const lowerCat = args.categoryName.toLowerCase();
      return rows.filter(r => r.categoryName?.toLowerCase().includes(lowerCat));
    }
    return rows;
  }

  if (name === 'get_spending_by_category') {
    const period = args.period || 'monthly';
    const type = args.type || 'expense';
    const start = startOfPeriod(period).toISOString().slice(0, 10);
    const end = endOfPeriod(period).toISOString().slice(0, 10);

    const raw = db.select({
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      amount: transactions.amount,
      currency: transactions.currency,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(
        eq(transactions.userId, userId),
        eq(transactions.type, type),
        gte(transactions.date, start),
        lte(transactions.date, end),
      ))
      .all();

    const userCurrency = await getUserCurrency(userId);
    const byCat = new Map<string | null, typeof raw>();
    for (const r of raw) {
      const list = byCat.get(r.categoryId);
      if (list) list.push(r);
      else byCat.set(r.categoryId, [r]);
    }

    const rows: Array<{ categoryId: string | null; categoryName: string | null; total: number; count: number }> = [];
    for (const [categoryId, list] of byCat.entries()) {
      rows.push({
        categoryId,
        categoryName: list[0]?.categoryName ?? null,
        total: await sumIntoCurrency(list, userCurrency),
        count: list.length,
      });
    }
    rows.sort((a, b) => b.total - a.total);

    const grandTotal = rows.reduce((s, r) => s + r.total, 0);
    return {
      period,
      type,
      currency: userCurrency,
      grandTotal,
      categories: rows.map(r => ({
        ...r,
        percentage: grandTotal > 0 ? Math.round((r.total / grandTotal) * 100) : 0,
      })),
    };
  }

  if (name === 'get_monthly_trends') {
    const userCurrency = await getUserCurrency(userId);
    const months = Math.min(args.months || 6, 24);

    const results = [];
    for (let i = months - 1; i >= 0; i--) {
      const d = new Date();
      d.setMonth(d.getMonth() - i, 1);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const start = `${year}-${month}-01`;
      // Use the actual last day of the month to avoid the fragile month-31 trick
      const lastDay = new Date(year, d.getMonth() + 1, 0).getDate();
      const end = `${year}-${month}-${String(lastDay).padStart(2, '0')}`;

      const [inc, exp] = await Promise.all([
        db.select({ amount: transactions.amount, currency: transactions.currency }).from(transactions)
          .where(and(eq(transactions.userId, userId), eq(transactions.type, 'income'), gte(transactions.date, start), lte(transactions.date, end))).all(),
        db.select({ amount: transactions.amount, currency: transactions.currency }).from(transactions)
          .where(and(eq(transactions.userId, userId), eq(transactions.type, 'expense'), gte(transactions.date, start), lte(transactions.date, end))).all(),
      ]);

      const [income, expenses] = await Promise.all([
        sumIntoCurrency(inc, userCurrency),
        sumIntoCurrency(exp, userCurrency),
      ]);
      const net = income - expenses;
      results.push({
        month: `${year}-${month}`,
        label: d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
        income,
        expenses,
        net,
        netSavings: net,
        savingsRate: income > 0 ? Math.round((net / income) * 100) : 0,
        currency: userCurrency,
      });
    }
    return results;
  }

  if (name === 'get_recurring_bills_status') {
    const rows = db.select({
      id: recurringBills.id,
      name: recurringBills.name,
      amount: recurringBills.amount,
      frequency: recurringBills.frequency,
      nextDueDate: recurringBills.nextDueDate,
      lastPaidDate: recurringBills.lastPaidDate,
      isActive: recurringBills.isActive,
      categoryName: categories.name,
    })
      .from(recurringBills)
      .leftJoin(categories, eq(recurringBills.categoryId, categories.id))
      .where(eq(recurringBills.userId, userId))
      .orderBy(recurringBills.nextDueDate)
      .all();

    if (args.dueWithinDays) {
      const today = new Date().toISOString().slice(0, 10);
      const maxDue = new Date(Date.now() + args.dueWithinDays * 86400000).toISOString().slice(0, 10);
      return rows.filter(b => b.isActive && b.nextDueDate >= today && b.nextDueDate <= maxDue);
    }
    return rows;
  }

  if (name === 'get_budget_analysis') {
    const rows = db.select({
      id: budgets.id,
      name: budgets.name,
      amount: budgets.amount,
      period: budgets.period,
      isActive: budgets.isActive,
      categoryId: budgets.categoryId,
      categoryName: categories.name,
    })
      .from(budgets)
      .leftJoin(categories, eq(budgets.categoryId, categories.id))
      .where(eq(budgets.userId, userId))
      .all();

    const userCurrency = await getUserCurrency(userId);
    const result: Array<{
      id: string;
      name: string;
      amount: number;
      period: string;
      isActive: boolean;
      categoryId: string | null;
      categoryName: string | null;
      spent: number;
      remaining: number;
      percentage: number;
    }> = [];

    for (const b of rows) {
      if (!b.isActive) {
        result.push({ ...b, spent: 0, remaining: b.amount, percentage: 0 });
        continue;
      }
      const start = startOfPeriod(b.period).toISOString().slice(0, 10);
      const end = endOfPeriod(b.period).toISOString().slice(0, 10);

      const conditions = [
        eq(transactions.userId, userId),
        eq(transactions.type, 'expense'),
        gte(transactions.date, start),
        lte(transactions.date, end),
      ];
      if (b.categoryId) conditions.push(eq(transactions.categoryId, b.categoryId));

      const res = db.select({ amount: transactions.amount, currency: transactions.currency })
        .from(transactions)
        .where(and(...conditions))
        .all();

      const spent = await sumIntoCurrency(res, userCurrency);
      const remaining = Math.max(0, b.amount - spent);
      const percentage = Math.min(100, Math.round((spent / b.amount) * 100));
      result.push({ ...b, spent, remaining, percentage });
    }
    return result;
  }

  // 2. MUTATION & MANAGEMENT TOOLS
  if (name === 'add_transaction') {
    const id = generateId();
    const ts = now();
    const userSetting = db.select({ currency: settings.currency, timezone: settings.timezone }).from(settings).where(eq(settings.userId, userId)).get();
    const userCurrency = userSetting?.currency || 'USD';
    const txDate = args.date || todayString(userSetting?.timezone);
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
    const tags = Array.isArray(args.tags) ? args.tags : [];

    db.insert(transactions).values({
      id,
      userId,
      type: args.type,
      amount: args.amount,
      currency: args.currency || userCurrency,
      description: args.description,
      date: txDate,
      categoryId,
      notes: args.notes || null,
      tags: JSON.stringify(tags),
      createdAt: ts,
      updatedAt: ts,
    }).run();

    const created = db.select().from(transactions).where(eq(transactions.id, id)).get()!;
    await triggerWebhooks(userId, 'transaction.created', { ...created, tags });
    return {
      success: true,
      action: 'add_transaction',
      message: `Created transaction "${args.description}" for ${args.amount.toFixed(2)} (${args.type}) on ${txDate}`,
      id,
      type: args.type as 'income' | 'expense',
      amount: args.amount,
      currency: args.currency || userCurrency,
      description: args.description,
      date: txDate,
      categoryName: args.categoryName ?? null,
    };
  }

  if (name === 'delete_transaction') {
    const existing = db.select().from(transactions)
      .where(and(eq(transactions.id, args.transactionId), eq(transactions.userId, userId)))
      .get();
    if (!existing) return { error: 'Transaction not found or unauthorized' };

    db.delete(transactions).where(eq(transactions.id, args.transactionId)).run();
    await triggerWebhooks(userId, 'transaction.deleted', { id: args.transactionId });
    return { success: true, message: `Transaction deleted successfully` };
  }

  if (name === 'create_budget') {
    const id = generateId();
    const ts = now();
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
    const startDate = args.startDate || `${new Date().toISOString().slice(0, 7)}-01`;

    db.insert(budgets).values({
      id,
      userId,
      name: args.name,
      amount: args.amount,
      period: args.period || 'monthly',
      categoryId,
      startDate,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    }).run();

    return {
      success: true,
      action: 'create_budget',
      message: `Created budget "${args.name}" for ${args.amount.toFixed(2)}/${args.period || 'monthly'}`,
      id,
      name: args.name,
      amount: args.amount,
      period: args.period || 'monthly',
    };
  }

  if (name === 'add_recurring_bill') {
    const id = generateId();
    const ts = now();
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;

    // Use the user's preferred currency rather than hardcoding USD
    const userSetting = db.select({ currency: settings.currency }).from(settings).where(eq(settings.userId, userId)).get();
    const userCurrency = userSetting?.currency || 'USD';

    db.insert(recurringBills).values({
      id,
      userId,
      name: args.name,
      amount: args.amount,
      currency: args.currency || userCurrency,
      frequency: args.frequency,
      nextDueDate: args.nextDueDate,
      categoryId,
      isActive: true,
      autoLog: args.autoLog ?? false,
      createdAt: ts,
      updatedAt: ts,
    }).run();

    const created = db.select().from(recurringBills).where(eq(recurringBills.id, id)).get()!;
    await triggerWebhooks(userId, 'bill.created', created);
    return {
      success: true,
      action: 'add_recurring_bill',
      message: `Added recurring bill "${args.name}" for ${args.amount.toFixed(2)} due ${args.nextDueDate}`,
      id,
      name: args.name,
      amount: args.amount,
      currency: args.currency || userCurrency,
      frequency: args.frequency,
      nextDueDate: args.nextDueDate,
    };
  }

  if (name === 'mark_bill_paid') {
    let bill = null;

    if (args.billId) {
      bill = db.select().from(recurringBills)
        .where(and(eq(recurringBills.id, args.billId), eq(recurringBills.userId, userId)))
        .get();
    }

    if (!bill && args.billName) {
      const allBills = db.select().from(recurringBills).where(eq(recurringBills.userId, userId)).all();
      const lowerSearch = args.billName.toLowerCase();
      bill = allBills.find(b => b.name.toLowerCase().includes(lowerSearch));
    }

    if (!bill) {
      return { error: `Bill "${args.billName || args.billId}" not found in your recurring bills.` };
    }

    const userSetting = db.select({ timezone: settings.timezone }).from(settings).where(eq(settings.userId, userId)).get();
    const payDate = args.paidDate || todayString(userSetting?.timezone);
    const nextDue = addPeriod(new Date(bill.nextDueDate), bill.frequency);

    db.update(recurringBills).set({
      lastPaidDate: payDate,
      nextDueDate: nextDue.toISOString().slice(0, 10),
      updatedAt: now(),
    }).where(eq(recurringBills.id, bill.id)).run();

    // Auto-create transaction
    const txId = generateId();
    const ts = now();
    db.insert(transactions).values({
      id: txId,
      userId,
      categoryId: bill.categoryId,
      type: 'expense',
      amount: bill.amount,
      currency: bill.currency,
      description: `${bill.name} (recurring)`,
      date: payDate,
      tags: JSON.stringify(['recurring', 'bill']),
      createdAt: ts,
      updatedAt: ts,
    }).run();

    await triggerWebhooks(userId, 'bill.paid', { billId: bill.id, transactionId: txId, amount: bill.amount });
    return {
      success: true,
      action: 'mark_bill_paid',
      message: `Marked "${bill.name}" as paid. Next due date updated to ${nextDue.toISOString().slice(0, 10)}.`,
      billName: bill.name,
      amount: bill.amount,
      currency: bill.currency,
      paidDate: payDate,
      nextDueDate: nextDue.toISOString().slice(0, 10),
    };
  }

  if (name === 'create_category') {
    const id = generateId();
    db.insert(categories).values({
      id,
      userId,
      name: args.name,
      type: args.type || 'expense',
      color: args.color || '#6366F1',
      icon: args.icon || 'circle',
      createdAt: now(),
    }).run();

    return { success: true, action: 'create_category', message: `Created category "${args.name}"`, id, name: args.name, color: args.color || '#6366F1' };
  }

  if (name === 'update_transaction') {
    if (!args.transactionId) {
      return { error: 'transactionId is required to update a transaction' };
    }

    const tx = db.select().from(transactions)
      .where(and(eq(transactions.id, args.transactionId), eq(transactions.userId, userId)))
      .get();

    if (!tx) return { error: `Transaction with ID "${args.transactionId}" not found` };

    const updates: Record<string, any> = { updatedAt: now() };
    if (args.newDescription) updates.description = args.newDescription;
    if (args.newAmount !== undefined) updates.amount = args.newAmount;
    if (args.currency) updates.currency = args.currency;
    if (args.newNotes !== undefined) updates.notes = args.newNotes;
    if (args.newDate) updates.date = args.newDate;
    if (args.tags && Array.isArray(args.tags)) updates.tags = JSON.stringify(args.tags);
    if (args.categoryName) {
      const catId = await findCategoryByName(userId, args.categoryName);
      if (catId) updates.categoryId = catId;
    }

    db.update(transactions).set(updates).where(eq(transactions.id, tx.id)).run();
    const updated = db.select().from(transactions).where(eq(transactions.id, tx.id)).get()!;
    return { success: true, message: `Updated transaction ID ${updated.id} ("${updated.description}", ${updated.date}) to ${updated.currency || 'USD'} ${updated.amount.toFixed(2)}` };
  }

  if (name === 'generate_tax_report') {
    const yr = args.year || new Date().getFullYear();
    const start = `${yr}-01-01`;
    const end = `${yr}-12-31`;

    const rows = db.select({
      amount: transactions.amount,
      currency: transactions.currency,
      type: transactions.type,
      tags: transactions.tags,
      categoryName: categories.name,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(eq(transactions.userId, userId), gte(transactions.date, start), lte(transactions.date, end)))
      .all();

    const userCurrency = await getUserCurrency(userId);

    const grossIncome = await sumIntoCurrency(rows.filter(r => r.type === 'income'), userCurrency);
    const totalExpenses = await sumIntoCurrency(rows.filter(r => r.type === 'expense'), userCurrency);
    const deductibles = rows.filter(r => r.type === 'expense' && (
      r.categoryName?.toLowerCase().includes('health') ||
      r.categoryName?.toLowerCase().includes('business') ||
      // Parse the JSON tags array before checking for the 'tax' tag
      (JSON.parse(r.tags as string) as string[]).some(t => t.toLowerCase().includes('tax'))
    ));
    const totalDeductible = await sumIntoCurrency(deductibles, userCurrency);

    return {
      year: yr,
      grossIncome,
      totalExpenses,
      totalDeductible,
      estimatedTaxableIncome: Math.max(0, grossIncome - totalDeductible),
      deductibleItemCount: deductibles.length,
    };
  }

  if (name === 'create_auto_rule') {
    const id = generateId();
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
    const autoTags = Array.isArray(args.autoTags) ? args.autoTags : [];

    const { automationRules } = await import('../db/schema.js');
    db.insert(automationRules).values({
      id,
      userId,
      name: args.ruleName,
      matchKeyword: args.matchKeyword,
      categoryId,
      autoTags: JSON.stringify(autoTags),
      isActive: true,
      createdAt: now(),
    }).run();

    return { success: true, message: `Created automation rule "${args.ruleName}" matching keyword "${args.matchKeyword}"`, id };
  }

  return { error: `Tool ${name} not found` };
}

const aiRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /api/ai/chat
  fastify.post('/chat', async (request, reply) => {
    const body = z.object({
      message: z.string().min(1).max(2000),
      conversationId: z.string().optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    // Get user settings for AI config
    const userSettings = db.select().from(settings).where(eq(settings.userId, request.userId)).get();
    if (!userSettings?.aiApiKey || !userSettings?.aiEndpoint || !userSettings?.aiModel) {
      return reply.code(400).send({ error: 'AI is not configured. Please set up your AI provider in Settings.' });
    }

    const openai = new OpenAI({
      apiKey: userSettings.aiApiKey,
      baseURL: userSettings.aiEndpoint,
    });

    // Get or create conversation
    let conversation = body.data.conversationId
      ? db.select().from(aiConversations)
          .where(and(eq(aiConversations.id, body.data.conversationId), eq(aiConversations.userId, request.userId)))
          .get()
      : null;

    const rawHistory: Array<{ role: 'user' | 'assistant'; content: string; toolCalls?: any }> = conversation
      ? JSON.parse(conversation.messages as string)
      : [];

    const messages = [...rawHistory, { role: 'user' as const, content: body.data.message }];

    const sanitizedHistory: OpenAI.ChatCompletionMessageParam[] = messages.map(m => {
      if (m.role === 'user') return { role: 'user', content: m.content };
      return { role: 'assistant', content: m.content || '' };
    });

    const llmMessages: OpenAI.ChatCompletionMessageParam[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...sanitizedHistory,
    ];

    // Tool calling execution loop (up to 5 iterations)
    let iterations = 0;
    let finalAssistantMessage = '';
    const executedTools: Array<{ name: string; args: any; result: any }> = [];

    while (iterations < 5) {
      iterations++;
      const completion = await openai.chat.completions.create({
        model: userSettings.aiModel,
        messages: llmMessages,
        tools: AI_TOOLS,
        tool_choice: 'auto',
        temperature: 0.5,
        max_tokens: 1200,
      });

      const responseMessage = completion.choices[0]?.message;
      if (!responseMessage) break;

      llmMessages.push(responseMessage);

      // If model wants to call tools
      if (responseMessage.tool_calls && responseMessage.tool_calls.length > 0) {
        for (const toolCall of responseMessage.tool_calls) {
          const fnName = toolCall.function.name;
          let fnArgs = {};
          try { fnArgs = JSON.parse(toolCall.function.arguments); } catch {}

          const toolResult = await executeTool(request.userId, fnName, fnArgs);
          executedTools.push({ name: fnName, args: fnArgs, result: toolResult });

          llmMessages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(toolResult),
          });
        }
      } else {
        // Model provided final answer
        finalAssistantMessage = responseMessage.content ?? '';
        break;
      }
    }

    if (!finalAssistantMessage) {
      finalAssistantMessage = 'I analyzed your query and performed the requested actions.';
    }

    // Append to conversation history (storing content and any executed tool widgets)
    const assistantRecord: { role: 'assistant'; content: string; toolCalls?: typeof executedTools } = {
      role: 'assistant',
      content: finalAssistantMessage,
    };
    if (executedTools.length > 0) assistantRecord.toolCalls = executedTools;

    messages.push(assistantRecord as any);

    const ts = now();
    if (!conversation) {
      const convId = generateId();
      const title = body.data.message.slice(0, 60) + (body.data.message.length > 60 ? '...' : '');
      db.insert(aiConversations).values({
        id: convId,
        userId: request.userId,
        title,
        messages: JSON.stringify(messages),
        createdAt: ts,
        updatedAt: ts,
      }).run();
      conversation = db.select().from(aiConversations).where(eq(aiConversations.id, convId)).get()!;
    } else {
      db.update(aiConversations).set({ messages: JSON.stringify(messages), updatedAt: ts }).where(eq(aiConversations.id, conversation.id)).run();
    }

    return reply.send({
      conversationId: conversation.id,
      message: finalAssistantMessage,
      toolCalls: executedTools.length > 0 ? executedTools : undefined,
      role: 'assistant',
    });
  });

  // POST /api/ai/chat-stream — Real-time Server-Sent Events (SSE) stream
  fastify.post('/chat-stream', async (request, reply) => {
    const body = z.object({
      message: z.string().min(1).max(2000),
      conversationId: z.string().optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    const userSettings = db.select().from(settings).where(eq(settings.userId, request.userId)).get();
    if (!userSettings?.aiApiKey || !userSettings?.aiEndpoint || !userSettings?.aiModel) {
      return reply.code(400).send({ error: 'AI is not configured. Please set up your AI provider in Settings.' });
    }

    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('Connection', 'keep-alive');
    reply.raw.setHeader('X-Accel-Buffering', 'no');

    const sendSSE = (event: string, data: any) => {
      reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const openai = new OpenAI({
      apiKey: userSettings.aiApiKey,
      baseURL: userSettings.aiEndpoint,
    });

    let conversation = body.data.conversationId
      ? db.select().from(aiConversations)
          .where(and(eq(aiConversations.id, body.data.conversationId), eq(aiConversations.userId, request.userId)))
          .get()
      : null;

    const rawHistory: Array<{ role: 'user' | 'assistant'; content: string; toolCalls?: any }> = conversation
      ? JSON.parse(conversation.messages as string)
      : [];

    const messages = [...rawHistory, { role: 'user' as const, content: body.data.message }];

    const sanitizedHistory: OpenAI.ChatCompletionMessageParam[] = messages.map(m => {
      if (m.role === 'user') return { role: 'user', content: m.content };
      return { role: 'assistant', content: m.content || '' };
    });

    const llmMessages: OpenAI.ChatCompletionMessageParam[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...sanitizedHistory,
    ];

    let iterations = 0;
    let finalAssistantMessage = '';
    const executedTools: Array<{ name: string; args: any; result: any }> = [];

    while (iterations < 5) {
      iterations++;

      const completion = await openai.chat.completions.create({
        model: userSettings.aiModel,
        messages: llmMessages,
        tools: AI_TOOLS,
        tool_choice: 'auto',
        temperature: 0.5,
        max_tokens: 1200,
      });

      const responseMessage = completion.choices[0]?.message;
      if (!responseMessage) break;

      llmMessages.push(responseMessage);

      if (responseMessage.tool_calls && responseMessage.tool_calls.length > 0) {
        for (const toolCall of responseMessage.tool_calls) {
          const fnName = toolCall.function.name;
          let fnArgs = {};
          try { fnArgs = JSON.parse(toolCall.function.arguments); } catch {}

          sendSSE('tool_start', { name: fnName, args: fnArgs });

          const toolResult = await executeTool(request.userId, fnName, fnArgs);
          const item = { name: fnName, args: fnArgs, result: toolResult };
          executedTools.push(item);

          // Emit tool_done INSTANTLY so UI renders pill + card in real time!
          sendSSE('tool_done', item);

          llmMessages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(toolResult),
          });
        }
      } else {
        finalAssistantMessage = responseMessage.content ?? '';

        // Stream tokens to frontend
        const chunkSize = 8;
        for (let i = 0; i < finalAssistantMessage.length; i += chunkSize) {
          const delta = finalAssistantMessage.slice(i, i + chunkSize);
          sendSSE('token', { delta });
          await new Promise(r => setTimeout(r, 12));
        }
        break;
      }
    }

    if (!finalAssistantMessage) {
      finalAssistantMessage = 'I analyzed your query and performed the requested actions.';
    }

    const assistantRecord: { role: 'assistant'; content: string; toolCalls?: typeof executedTools } = {
      role: 'assistant',
      content: finalAssistantMessage,
    };
    if (executedTools.length > 0) assistantRecord.toolCalls = executedTools;

    messages.push(assistantRecord as any);

    const ts = now();
    if (!conversation) {
      const convId = generateId();
      const title = body.data.message.slice(0, 60) + (body.data.message.length > 60 ? '...' : '');
      db.insert(aiConversations).values({
        id: convId,
        userId: request.userId,
        title,
        messages: JSON.stringify(messages),
        createdAt: ts,
        updatedAt: ts,
      }).run();
      conversation = db.select().from(aiConversations).where(eq(aiConversations.id, convId)).get()!;
    } else {
      db.update(aiConversations).set({ messages: JSON.stringify(messages), updatedAt: ts }).where(eq(aiConversations.id, conversation.id)).run();
    }

    sendSSE('done', {
      conversationId: conversation.id,
      message: finalAssistantMessage,
      toolCalls: executedTools.length > 0 ? executedTools : undefined,
    });

    reply.raw.end();
  });

  // GET /api/ai/conversations
  fastify.get('/conversations', async (request, reply) => {
    const rows = db.select({
      id: aiConversations.id,
      title: aiConversations.title,
      createdAt: aiConversations.createdAt,
      updatedAt: aiConversations.updatedAt,
    })
      .from(aiConversations)
      .where(eq(aiConversations.userId, request.userId))
      .orderBy(desc(aiConversations.updatedAt))
      .all();
    return reply.send(rows);
  });

  // GET /api/ai/conversations/:id
  fastify.get('/conversations/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const conv = db.select().from(aiConversations)
      .where(and(eq(aiConversations.id, id), eq(aiConversations.userId, request.userId)))
      .get();
    if (!conv) return reply.code(404).send({ error: 'Not found' });
    return reply.send({ ...conv, messages: JSON.parse(conv.messages as string) });
  });

  // DELETE /api/ai/conversations/:id
  fastify.delete('/conversations/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const conv = db.select().from(aiConversations)
      .where(and(eq(aiConversations.id, id), eq(aiConversations.userId, request.userId)))
      .get();
    if (!conv) return reply.code(404).send({ error: 'Not found' });
    db.delete(aiConversations).where(eq(aiConversations.id, id)).run();
    return reply.code(204).send();
  });
};

export default aiRoutes;
