import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { aiConversations, settings, transactions, categories, paymentMethods, recurringBills, budgets, automationRules } from '../db/schema.js';
import { applyRulesForNewTransaction, applyRulesRetroactively } from '../services/automation.js';
import { sqlite as sqliteDb } from '../db/index.js';
import { eq, and, gte, lte, sql, desc, like } from 'drizzle-orm';
import { generateId, now, startOfPeriod, endOfPeriod, addPeriod, todayString } from '../utils/helpers.js';
import { triggerWebhooks } from '../services/webhooks.js';
import { getUserCurrency, sumIntoCurrency } from '../services/currency.js';
import OpenAI from 'openai';
import { guardedAgent, userMayReachPrivate } from '../services/outbound.js';
import { decryptField, aiKeyContext, FieldDecryptionError } from '../services/fieldCrypto.js';

function getSystemPrompt(userCurrency: string, todayDate: string, userTimezone: string) {
  return `You are an advanced, autonomous personal finance manager embedded in a secure financial tracking application.
You can query and analyze financial data AND actively manage the user's transactions, recurring bills, budgets, categories, payment methods, and automation rules when requested.

USER PREFERENCES & CONTEXT:
- Today's Date: ${todayDate} (timezone: ${userTimezone}). Use this as the reference for any date-relative request such as "this month", "last week", "current balance", etc.
- Primary Currency: ${userCurrency} (Format currency values using ${userCurrency}, e.g. **${userCurrency} 1,234.56** or **$1,234.56**).

CORE CAPABILITIES & TOOLS:
- Data Queries: search_transactions, get_spending_by_category, get_monthly_trends, get_recurring_bills_status, get_budget_analysis, get_categories, get_payment_methods, generate_tax_report.
- Management / Mutations: add_transaction, update_transaction, delete_transaction, create_budget, add_recurring_bill, mark_bill_paid, create_category, update_category, delete_category, create_auto_rule.

INLINE CARD WIDGET PRESENTATION INSTRUCTIONS:
1. Every tool execution result returns a unique 'cardId' property in its JSON output (e.g. "card_search_transactions_a1b2c3").
2. EACH tool execution result generates an interactive visual UI widget card for the user.
3. You MUST present each visual card widget inline in your text response by writing [CARD:cardId] (using the exact 'cardId' string from the tool result JSON) at the exact position where you want the visual card widget to appear.
   Example:
   "Here is your category spending breakdown for this month:

   [CARD:card_get_spending_by_category_x9y8z7]

   As you can see, Groceries is your highest expense category..."
4. NEVER write raw Markdown tables (| Category | Amount |) when a tool is executed. The visual card widget [CARD:cardId] handles the graphical presentation. Your text must focus on written commentary, financial insights, and actionable recommendations.

RULES & AUTOMATION DIRECTIVES:
1. NEVER ask the user to provide raw database IDs (e.g. UUIDs). Always look up or specify items by human-readable names (e.g. billName: "Netflix", categoryName: "Groceries", paymentMethodName: "Chase Visa").
2. When the user says a bill was paid (e.g. "I paid Netflix" or "Mark rent as paid"), IMMEDIATELY call mark_bill_paid with billName set to that bill's name.
3. Before creating or updating transactions, budgets, or bills, if you need to check existing categories or payment methods, call get_categories or get_payment_methods first.
4. Use bold text for all currency amounts (e.g. **$1,234.56** or **${userCurrency} 1,234.56**), category names, and key financial metrics.
5. Do NOT use emojis in your response text. Keep the tone modern, clean, precise, and professional.`;
}

// OpenAI Tools Definitions
const AI_TOOLS: OpenAI.ChatCompletionTool[] = [
  // QUERY TOOLS
  {
    type: 'function',
    function: {
      name: 'search_transactions',
      description: 'Search and filter transactions with custom criteria like tag, category, payment method, date range, amount range, search keyword, or sorting.',
      parameters: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['income', 'expense'], description: 'Filter by transaction type' },
          categoryName: { type: 'string', description: 'Filter by category name (e.g. Groceries, Housing, Salary)' },
          paymentMethodName: { type: 'string', description: 'Filter by payment method name (e.g. Cash, Credit Card, PayPal)' },
          tag: { type: 'string', description: 'Filter by specific tag (e.g. vacation, tax, subscription, work)' },
          startDate: { type: 'string', description: 'Start date in YYYY-MM-DD format' },
          endDate: { type: 'string', description: 'End date in YYYY-MM-DD format' },
          minAmount: { type: 'number', description: 'Minimum transaction amount' },
          maxAmount: { type: 'number', description: 'Maximum transaction amount' },
          search: { type: 'string', description: 'Search term in description or notes' },
          sortBy: { type: 'string', enum: ['date', 'amount'], description: 'Field to sort results by (default date)' },
          sortOrder: { type: 'string', enum: ['asc', 'desc'], description: 'Sort direction (default desc)' },
          limit: { type: 'number', description: 'Max items to return (default 20, max 100)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_spending_by_category',
      description: 'Get category breakdown and percentages for expenses or income over a timeframe or custom date range.',
      parameters: {
        type: 'object',
        properties: {
          period: { type: 'string', enum: ['weekly', 'monthly', 'quarterly', 'yearly'], default: 'monthly' },
          type: { type: 'string', enum: ['income', 'expense'], default: 'expense' },
          paymentMethodName: { type: 'string', description: 'Optional filter by payment method name' },
          startDate: { type: 'string', description: 'Optional custom start date in YYYY-MM-DD format' },
          endDate: { type: 'string', description: 'Optional custom end date in YYYY-MM-DD format' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_spending_by_payment_method',
      description: 'Get payment method breakdown and percentages for expenses or income over a timeframe or custom date range.',
      parameters: {
        type: 'object',
        properties: {
          period: { type: 'string', enum: ['weekly', 'monthly', 'quarterly', 'yearly'], default: 'monthly' },
          type: { type: 'string', enum: ['income', 'expense'], default: 'expense' },
          categoryName: { type: 'string', description: 'Optional filter by category name' },
          startDate: { type: 'string', description: 'Optional custom start date in YYYY-MM-DD format' },
          endDate: { type: 'string', description: 'Optional custom end date in YYYY-MM-DD format' },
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
      description: 'Get recurring bills filtered by category, due date window, frequency, or active status.',
      parameters: {
        type: 'object',
        properties: {
          dueWithinDays: { type: 'number', description: 'Filter bills due within the next N days' },
          categoryName: { type: 'string', description: 'Filter bills by category name' },
          frequency: { type: 'string', enum: ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'], description: 'Filter by billing frequency' },
          status: { type: 'string', enum: ['active', 'inactive', 'all'], description: 'Filter by bill status (default all)' },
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
        properties: {
          categoryName: { type: 'string', description: 'Optional filter by budget category name' },
          period: { type: 'string', enum: ['weekly', 'monthly', 'quarterly', 'yearly'], description: 'Optional filter by budget period' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_categories',
      description: 'Get all existing transaction categories (names, types, icons, colors).',
      parameters: {
        type: 'object',
        properties: {
          filterType: {
            type: 'string',
            enum: ['expense', 'income', 'all'],
            description: 'Filter categories by transaction applicability: "expense" (expense & both), "income" (income & both), or "all" to retrieve all categories. Defaults to "all".'
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_payment_methods',
      description: 'Get all defined user payment methods (e.g. Cash, Chase Visa, PayPal, Apple Pay).',
      parameters: {
        type: 'object',
        properties: {},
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

  // MANAGEMENT & MUTATION TOOLS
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
          paymentMethodName: { type: 'string', description: 'Optional payment method name (e.g. Cash, Chase Visa, PayPal)' },
          notes: { type: 'string', description: 'Optional additional notes' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Optional tags array' },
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
          paymentMethodName: { type: 'string', description: 'New payment method name' },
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
          paymentMethodName: { type: 'string', description: 'Payment method name' },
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
          icon: {
            type: 'string',
            description: 'Icon identifier. Valid options: utensils, food, coffee, home, car, transit, bus, train, plane, shopping-bag, shopping, heart-pulse, health, clapperboard, entertainment, gamepad-2, zap, utilities, repeat, book-open, education, briefcase, salary, income, laptop, tech, trending-up, investing, plus-circle, circle-ellipsis, wallet, gift, phone, wifi, fuel, camera, dumbbell, tv, music',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_category',
      description: 'Update an existing category: rename it, or change its type (expense/income/both), color, or icon.',
      parameters: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', description: 'Current name of the category to update' },
          newName: { type: 'string', description: 'Optional new name for the category' },
          type: { type: 'string', enum: ['expense', 'income', 'both'], description: 'Optional new type' },
          color: { type: 'string', description: 'Optional new hex color code (e.g. #6366F1)' },
          icon: { type: 'string', description: 'Optional new icon identifier' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_category',
      description: 'Delete a category. Transactions assigned to it will have their category removed.',
      parameters: {
        type: 'object',
        required: ['name'],
        properties: {
          name: { type: 'string', description: 'Name of the category to delete' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_auto_rule',
      description: 'Create an automation rule that runs on every new transaction. Conditions: description keyword, optional amount range and type. Actions: set category, set payment method, add tags, rename. Example: if description contains "Grab" and amount over 20 → category Transport, payment method TNG eWallet, tag #ride.',
      parameters: {
        type: 'object',
        required: ['ruleName', 'matchKeyword'],
        properties: {
          ruleName: { type: 'string', description: 'Name of the rule' },
          matchKeyword: { type: 'string', description: 'Keyword to match in transaction description (e.g. Starbucks, Uber, Gas). Use commas for "any of" (e.g. "uber, grab, lyft").' },
          transactionType: { type: 'string', enum: ['income', 'expense'], description: 'Only match this type' },
          minAmount: { type: 'number', description: 'Only match amounts at or above this' },
          maxAmount: { type: 'number', description: 'Only match amounts at or below this' },
          categoryName: { type: 'string', description: 'Category to assign' },
          paymentMethodName: { type: 'string', description: 'Payment method to assign' },
          autoTags: { type: 'array', items: { type: 'string' }, description: 'Tags to add' },
          renameTo: { type: 'string', description: 'Clean name to give matching transactions' },
          applyToExisting: { type: 'boolean', description: 'Also apply the rule to past transactions' },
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

async function findPaymentMethodByName(userId: string, name: string) {
  const pm = db.select().from(paymentMethods)
    .where(and(eq(paymentMethods.userId, userId), sql`LOWER(${paymentMethods.name}) = LOWER(${name})`))
    .get();
  return pm ? pm.id : null;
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
    if (args.tag) conditions.push(like(transactions.tags, `%"${args.tag}"%`));

    const sortCol = args.sortBy === 'amount' ? transactions.amount : transactions.date;
    const orderFn = args.sortOrder === 'asc' ? sql`${sortCol} ASC` : sql`${sortCol} DESC`;

    let rows = db.select({
      id: transactions.id,
      date: transactions.date,
      type: transactions.type,
      amount: transactions.amount,
      description: transactions.description,
      categoryName: categories.name,
      paymentMethodName: paymentMethods.name,
      notes: transactions.notes,
      tags: transactions.tags,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(and(...conditions))
      .orderBy(orderFn)
      .limit(limit)
      .all();

    if (args.categoryName) {
      const lowerCat = args.categoryName.toLowerCase();
      rows = rows.filter(r => r.categoryName?.toLowerCase().includes(lowerCat));
    }
    if (args.paymentMethodName) {
      const lowerPm = args.paymentMethodName.toLowerCase();
      rows = rows.filter(r => r.paymentMethodName?.toLowerCase().includes(lowerPm));
    }
    return rows;
  }

  if (name === 'get_spending_by_category') {
    const period = args.period || 'monthly';
    const type = args.type || 'expense';

    let start = args.startDate;
    let end = args.endDate;

    if (!start || !end) {
      start = startOfPeriod(period).toISOString().slice(0, 10);
      end = endOfPeriod(period).toISOString().slice(0, 10);
    }

    const conditions = [
      eq(transactions.userId, userId),
      eq(transactions.type, type),
      gte(transactions.date, start),
      lte(transactions.date, end),
    ];

    if (args.paymentMethodName) {
      const pmId = await findPaymentMethodByName(userId, args.paymentMethodName);
      if (pmId) conditions.push(eq(transactions.paymentMethodId, pmId));
    }

    const raw = db.select({
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      amount: transactions.amount,
      currency: transactions.currency,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .where(and(...conditions))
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

  if (name === 'get_spending_by_payment_method') {
    const period = args.period || 'monthly';
    const type = args.type || 'expense';

    let start = args.startDate;
    let end = args.endDate;

    if (!start || !end) {
      start = startOfPeriod(period).toISOString().slice(0, 10);
      end = endOfPeriod(period).toISOString().slice(0, 10);
    }

    const conditions = [
      eq(transactions.userId, userId),
      eq(transactions.type, type),
      gte(transactions.date, start),
      lte(transactions.date, end),
    ];

    if (args.categoryName) {
      const catId = await findCategoryByName(userId, args.categoryName);
      if (catId) conditions.push(eq(transactions.categoryId, catId));
    }

    const raw = db.select({
      paymentMethodId: transactions.paymentMethodId,
      paymentMethodName: paymentMethods.name,
      amount: transactions.amount,
      currency: transactions.currency,
    })
      .from(transactions)
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(and(...conditions))
      .all();

    const userCurrency = await getUserCurrency(userId);
    const byPm = new Map<string | null, typeof raw>();
    for (const r of raw) {
      const list = byPm.get(r.paymentMethodId);
      if (list) list.push(r);
      else byPm.set(r.paymentMethodId, [r]);
    }

    const rows: Array<{ paymentMethodId: string | null; paymentMethodName: string; total: number; count: number }> = [];
    for (const [pmId, list] of byPm.entries()) {
      rows.push({
        paymentMethodId: pmId,
        paymentMethodName: list[0]?.paymentMethodName ?? 'Unspecified / Cash',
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
      paymentMethods: rows.map(r => ({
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
    const conditions = [eq(recurringBills.userId, userId)];

    if (args.frequency) conditions.push(eq(recurringBills.frequency, args.frequency));
    if (args.status === 'active') conditions.push(eq(recurringBills.isActive, true));
    if (args.status === 'inactive') conditions.push(eq(recurringBills.isActive, false));

    let rows = db.select({
      id: recurringBills.id,
      name: recurringBills.name,
      amount: recurringBills.amount,
      frequency: recurringBills.frequency,
      nextDueDate: recurringBills.nextDueDate,
      lastPaidDate: recurringBills.lastPaidDate,
      isActive: recurringBills.isActive,
      categoryName: categories.name,
      paymentMethodName: paymentMethods.name,
    })
      .from(recurringBills)
      .leftJoin(categories, eq(recurringBills.categoryId, categories.id))
      .leftJoin(paymentMethods, eq(recurringBills.paymentMethodId, paymentMethods.id))
      .where(and(...conditions))
      .orderBy(recurringBills.nextDueDate)
      .all();

    if (args.categoryName) {
      const lower = args.categoryName.toLowerCase();
      rows = rows.filter(b => b.categoryName?.toLowerCase().includes(lower));
    }

    if (args.dueWithinDays) {
      const today = new Date().toISOString().slice(0, 10);
      const maxDue = new Date(Date.now() + args.dueWithinDays * 86400000).toISOString().slice(0, 10);
      return rows.filter(b => b.isActive && b.nextDueDate >= today && b.nextDueDate <= maxDue);
    }
    return rows;
  }

  if (name === 'get_budget_analysis') {
    const conditions = [eq(budgets.userId, userId)];
    if (args.period) conditions.push(eq(budgets.period, args.period));

    let rows = db.select({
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
      .where(and(...conditions))
      .all();

    if (args.categoryName) {
      const lower = args.categoryName.toLowerCase();
      rows = rows.filter(b => b.categoryName?.toLowerCase().includes(lower));
    }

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

  if (name === 'get_categories') {
    const rows = db.select({
      id: categories.id,
      name: categories.name,
      type: categories.type,
      color: categories.color,
      icon: categories.icon,
    })
      .from(categories)
      .where(eq(categories.userId, userId))
      .orderBy(categories.name)
      .all();

    const filter = (args.filterType || args.type || 'all').toLowerCase();

    if (filter === 'expense') {
      return rows.filter(c => c.type === 'expense' || c.type === 'both');
    }
    if (filter === 'income') {
      return rows.filter(c => c.type === 'income' || c.type === 'both');
    }
    return rows;
  }

  if (name === 'get_payment_methods') {
    const rows = db.select({
      id: paymentMethods.id,
      name: paymentMethods.name,
      color: paymentMethods.color,
      icon: paymentMethods.icon,
      isDefault: paymentMethods.isDefault,
    })
      .from(paymentMethods)
      .where(eq(paymentMethods.userId, userId))
      .orderBy(paymentMethods.name)
      .all();

    return rows;
  }

  // 2. MUTATION & MANAGEMENT TOOLS
  if (name === 'add_transaction') {
    const id = generateId();
    const ts = now();
    const userSetting = db.select({ currency: settings.currency, timezone: settings.timezone }).from(settings).where(eq(settings.userId, userId)).get();
    const userCurrency = userSetting?.currency || 'USD';
    const txDate = args.date || todayString(userSetting?.timezone);
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
    const paymentMethodId = args.paymentMethodName ? await findPaymentMethodByName(userId, args.paymentMethodName) : null;
    const tags = Array.isArray(args.tags) ? args.tags : [];

    const auto = applyRulesForNewTransaction(userId, {
      description: args.description, notes: args.notes || null, amount: args.amount, type: args.type,
      currency: args.currency || userCurrency, categoryId, paymentMethodId, tags, date: txDate,
    }, { category: !!categoryId, paymentMethod: !!paymentMethodId });
    db.insert(transactions).values({
      id,
      userId,
      type: auto.draft.type,
      amount: args.amount,
      currency: args.currency || userCurrency,
      description: auto.draft.description,
      date: txDate,
      categoryId: auto.draft.categoryId ?? null,
      paymentMethodId: auto.draft.paymentMethodId ?? null,
      notes: auto.draft.notes ?? null,
      tags: JSON.stringify(auto.draft.tags),
      createdAt: ts,
      updatedAt: ts,
    }).run();
    await auto.afterInsert(id);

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
      paymentMethodName: args.paymentMethodName ?? null,
    };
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
    if (args.paymentMethodName) {
      const pmId = await findPaymentMethodByName(userId, args.paymentMethodName);
      if (pmId) updates.paymentMethodId = pmId;
    }

    db.update(transactions).set(updates).where(eq(transactions.id, tx.id)).run();
    const updated = db.select().from(transactions).where(eq(transactions.id, tx.id)).get()!;
    return { success: true, action: 'update_transaction', message: `Updated transaction ID ${updated.id} ("${updated.description}", ${updated.date}) to ${updated.currency || 'USD'} ${updated.amount.toFixed(2)}` };
  }

  if (name === 'delete_transaction') {
    const existing = db.select().from(transactions)
      .where(and(eq(transactions.id, args.transactionId), eq(transactions.userId, userId)))
      .get();
    if (!existing) return { error: 'Transaction not found or unauthorized' };

    db.delete(transactions).where(eq(transactions.id, args.transactionId)).run();
    await triggerWebhooks(userId, 'transaction.deleted', { id: args.transactionId });
    return { success: true, action: 'delete_transaction', message: `Transaction deleted successfully` };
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
    const paymentMethodId = args.paymentMethodName ? await findPaymentMethodByName(userId, args.paymentMethodName) : null;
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
      paymentMethodId,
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

    const txId = generateId();
    const ts = now();
    const auto = applyRulesForNewTransaction(userId, {
      description: `${bill.name} (recurring)`, amount: bill.amount, type: 'expense', currency: bill.currency,
      categoryId: bill.categoryId, paymentMethodId: bill.paymentMethodId, tags: ['recurring', 'bill'], date: payDate,
    }, { category: !!bill.categoryId, paymentMethod: !!bill.paymentMethodId });
    db.insert(transactions).values({
      id: txId,
      userId,
      categoryId: auto.draft.categoryId ?? null,
      paymentMethodId: auto.draft.paymentMethodId ?? null,
      type: auto.draft.type,
      amount: bill.amount,
      currency: bill.currency,
      description: auto.draft.description,
      notes: auto.draft.notes ?? null,
      date: payDate,
      tags: JSON.stringify(auto.draft.tags),
      createdAt: ts,
      updatedAt: ts,
    }).run();
    await auto.afterInsert(txId);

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

    return { success: true, action: 'create_category', message: `Created category "${args.name}"`, id, name: args.name, type: args.type || 'expense', color: args.color || '#6366F1', icon: args.icon || 'circle' };
  }

  if (name === 'update_category') {
    const cat = db.select().from(categories)
      .where(and(eq(categories.userId, userId), sql`LOWER(${categories.name}) = LOWER(${args.name})`))
      .get();
    if (!cat) return { error: `Category "${args.name}" not found` };

    const updates: Record<string, any> = {};
    if (args.newName && String(args.newName).trim()) updates.name = String(args.newName).trim();
    if (args.type) updates.type = args.type;
    if (args.color) updates.color = args.color;
    if (args.icon) updates.icon = args.icon;
    if (Object.keys(updates).length === 0) return { error: 'No changes provided for category' };

    db.update(categories).set(updates).where(eq(categories.id, cat.id)).run();
    const updated = db.select().from(categories).where(eq(categories.id, cat.id)).get()!;
    return { success: true, action: 'update_category', message: `Updated category "${cat.name}"`, id: updated.id, name: updated.name, type: updated.type, color: updated.color, icon: updated.icon };
  }

  if (name === 'delete_category') {
    const cat = db.select().from(categories)
      .where(and(eq(categories.userId, userId), sql`LOWER(${categories.name}) = LOWER(${args.name})`))
      .get();
    if (!cat) return { error: `Category "${args.name}" not found` };

    db.delete(categories).where(eq(categories.id, cat.id)).run();
    return { success: true, action: 'delete_category', message: `Deleted category "${cat.name}"` };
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
    const paymentMethodId = args.paymentMethodName ? await findPaymentMethodByName(userId, args.paymentMethodName) : null;
    const autoTags: string[] = Array.isArray(args.autoTags) ? args.autoTags : [];
    const kw = String(args.matchKeyword ?? '').trim();
    const conditions: Record<string, unknown>[] = [
      kw.includes(',')
        ? { field: 'description', operator: 'contains_any', values: kw.split(',').map((x: string) => x.trim()).filter(Boolean) }
        : { field: 'description', operator: 'contains', value: kw },
    ];
    if (args.transactionType === 'income' || args.transactionType === 'expense') conditions.push({ field: 'type', operator: 'is', value: args.transactionType });
    if (typeof args.minAmount === 'number' && typeof args.maxAmount === 'number') conditions.push({ field: 'amount', operator: 'between', value: args.minAmount, value2: args.maxAmount });
    else if (typeof args.minAmount === 'number') conditions.push({ field: 'amount', operator: 'gte', value: args.minAmount });
    else if (typeof args.maxAmount === 'number') conditions.push({ field: 'amount', operator: 'lte', value: args.maxAmount });
    const actions: Record<string, unknown>[] = [];
    if (categoryId) actions.push({ type: 'set_category', value: categoryId });
    if (paymentMethodId) actions.push({ type: 'set_payment_method', value: paymentMethodId });
    if (autoTags.length) actions.push({ type: 'add_tags', values: autoTags });
    if (args.renameTo) actions.push({ type: 'rename', value: String(args.renameTo) });
    if (actions.length === 0) return { success: false, error: 'A rule needs at least one action (category, payment method, tags or rename).' };

    const maxPri = (sqliteDb.prepare('SELECT max(priority) AS p FROM automation_rules WHERE user_id = ?').get(userId) as { p: number | null })?.p ?? 0;
    db.insert(automationRules).values({
      id,
      userId,
      name: args.ruleName,
      matchKeyword: kw,
      categoryId,
      autoTags: JSON.stringify(autoTags),
      matchMode: 'all',
      conditions: JSON.stringify(conditions),
      actions: JSON.stringify(actions),
      priority: maxPri + 10,
      isActive: true,
      createdAt: now(),
    }).run();

    let applied = '';
    if (args.applyToExisting) {
      const r = applyRulesRetroactively(userId, [id]);
      applied = ` and updated ${r.updatedCount} existing transaction(s)`;
    }
    return { success: true, action: 'create_auto_rule', message: `Created automation rule "${args.ruleName}"${applied}`, id };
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

    const userSettings = db.select().from(settings).where(eq(settings.userId, request.userId)).get();
    if (!userSettings?.aiApiKey || !userSettings?.aiEndpoint || !userSettings?.aiModel) {
      return reply.code(400).send({ error: 'AI is not configured. Please set up your AI provider in Settings.' });
    }

    let aiApiKey: string;
    try {
      aiApiKey = decryptField(userSettings.aiApiKey, aiKeyContext(request.userId))!;
    } catch (err) {
      if (err instanceof FieldDecryptionError) {
        return reply.code(500).send({ error: 'Your saved AI API key could not be decrypted. Please re-enter it in Settings.' });
      }
      throw err;
    }

    const userCurrency = await getUserCurrency(request.userId);
    const systemPrompt = getSystemPrompt(userCurrency, todayString(userSettings.timezone), userSettings.timezone || 'UTC');

    const openai = new OpenAI({
      apiKey: aiApiKey,
      baseURL: userSettings.aiEndpoint,
      // SSRF guard: checks the real IP at connect time (incl. redirects)
      httpAgent: guardedAgent(userSettings.aiEndpoint, userMayReachPrivate(request.userId)),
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
      { role: 'system', content: systemPrompt },
      ...sanitizedHistory,
    ];

    let iterations = 0;
    let finalAssistantMessage = '';
    const executedTools: Array<{ cardId: string; name: string; args: any; result: any }> = [];

    while (iterations < 20) {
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

          const cardId = `card_${fnName}_${generateId().slice(0, 6)}`;
          const rawResult = await executeTool(request.userId, fnName, fnArgs);

          executedTools.push({ cardId, name: fnName, args: fnArgs, result: rawResult });

          const toolResponsePayload = Array.isArray(rawResult)
            ? { cardId, items: rawResult }
            : (typeof rawResult === 'object' && rawResult !== null ? { cardId, ...rawResult } : { cardId, result: rawResult });

          llmMessages.push({
            role: 'tool',
            tool_call_id: toolCall.id,
            content: JSON.stringify(toolResponsePayload),
          });
        }
      } else {
        finalAssistantMessage = responseMessage.content ?? '';
        break;
      }
    }

    if (!finalAssistantMessage && executedTools.length > 0) {
      const synthesis = await openai.chat.completions.create({
        model: userSettings.aiModel,
        messages: llmMessages,
        tool_choice: 'none',
        temperature: 0.5,
        max_tokens: 1200,
      });
      finalAssistantMessage = synthesis.choices[0]?.message?.content ?? '';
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

    let aiApiKey: string;
    try {
      aiApiKey = decryptField(userSettings.aiApiKey, aiKeyContext(request.userId))!;
    } catch (err) {
      if (err instanceof FieldDecryptionError) {
        return reply.code(500).send({ error: 'Your saved AI API key could not be decrypted. Please re-enter it in Settings.' });
      }
      throw err;
    }

    const userCurrency = await getUserCurrency(request.userId);
    const systemPrompt = getSystemPrompt(userCurrency, todayString(userSettings.timezone), userSettings.timezone || 'UTC');

    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('Connection', 'keep-alive');
    reply.raw.setHeader('X-Accel-Buffering', 'no');
    // Take full control of the reply so Fastify never tries to send a second
    // response after headers/SSE data have already been flushed.
    reply.hijack();

    let streamClosed = false;
    const closeStream = () => {
      if (streamClosed) return;
      streamClosed = true;
      try {
        if (!reply.raw.destroyed && !reply.raw.writableEnded) reply.raw.end();
      } catch {}
    };

    const sendSSE = (event: string, data: any) => {
      if (streamClosed || reply.raw.destroyed || reply.raw.writableEnded) return;
      try {
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {}
    };

    try {
      const openai = new OpenAI({
        apiKey: aiApiKey,
        baseURL: userSettings.aiEndpoint,
        // SSRF guard: checks the real IP at connect time (incl. redirects)
        httpAgent: guardedAgent(userSettings.aiEndpoint, userMayReachPrivate(request.userId)),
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
        { role: 'system', content: systemPrompt },
        ...sanitizedHistory,
      ];

      let iterations = 0;
      let finalAssistantMessage = '';
      const executedTools: Array<{ cardId: string; name: string; args: any; result: any }> = [];

      while (iterations < 20) {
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

            const cardId = `card_${fnName}_${generateId().slice(0, 6)}`;

            sendSSE('tool_start', { cardId, name: fnName, args: fnArgs });

            const rawResult = await executeTool(request.userId, fnName, fnArgs);
            const item = { cardId, name: fnName, args: fnArgs, result: rawResult };
            executedTools.push(item);

            sendSSE('tool_done', item);

            const toolResponsePayload = Array.isArray(rawResult)
              ? { cardId, items: rawResult }
              : (typeof rawResult === 'object' && rawResult !== null ? { cardId, ...rawResult } : { cardId, result: rawResult });

            llmMessages.push({
              role: 'tool',
              tool_call_id: toolCall.id,
              content: JSON.stringify(toolResponsePayload),
            });
          }
        } else {
          finalAssistantMessage = responseMessage.content ?? '';

          const chunkSize = 8;
          for (let i = 0; i < finalAssistantMessage.length; i += chunkSize) {
            const delta = finalAssistantMessage.slice(i, i + chunkSize);
            sendSSE('token', { delta });
            await new Promise(r => setTimeout(r, 12));
          }
          break;
        }
      }

      if (!finalAssistantMessage && executedTools.length > 0) {
        const synthesis = await openai.chat.completions.create({
          model: userSettings.aiModel,
          messages: llmMessages,
          tool_choice: 'none',
          temperature: 0.5,
          max_tokens: 1200,
        });
        finalAssistantMessage = synthesis.choices[0]?.message?.content ?? '';

        const chunkSize = 8;
        for (let i = 0; i < finalAssistantMessage.length; i += chunkSize) {
          const delta = finalAssistantMessage.slice(i, i + chunkSize);
          sendSSE('token', { delta });
          await new Promise(r => setTimeout(r, 12));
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
    } catch (err) {
      request.log.error({ err }, 'chat-stream failed');
      sendSSE('error', { message: err instanceof Error ? err.message : String(err) });
    } finally {
      closeStream();
    }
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
