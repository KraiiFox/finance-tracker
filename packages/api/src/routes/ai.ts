import { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import { aiConversations, settings, transactions, categories, paymentMethods, recurringBills, budgets, automationRules } from '../db/schema.js';
import { applyRulesForNewTransaction, applyRulesRetroactively, previewRule, type RuleDef, type Condition, type Action } from '../services/automation.js';
import { sqlite as sqliteDb } from '../db/index.js';
import { eq, and, or, gte, lte, sql, desc, like } from 'drizzle-orm';
import { generateId, now, addPeriod, todayString, periodBounds, safeJsonParse } from '../utils/helpers.js';
import { triggerWebhooks } from '../services/webhooks.js';
import { getUserCurrency, sumIntoCurrency } from '../services/currency.js';
import { deleteOrphanedReceipts } from '../services/receipts.js';
import { buildTaxSummary, lookUpReliefs, proposeClaim } from '../services/taxService.js';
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
- Data Queries: search_transactions, get_spending_by_category, get_spending_by_payment_method, get_monthly_trends, get_recurring_bills_status, get_budget_analysis, get_categories, get_payment_methods, generate_tax_report, check_tax_relief.
- Management / Mutations: add_transaction, update_transaction, delete_transaction, create_budget, add_recurring_bill, mark_bill_paid, create_category, update_category, delete_category, create_auto_rule, propose_tax_claim.

INLINE CARD WIDGET PRESENTATION INSTRUCTIONS:
1. Every tool execution result returns a unique 'cardId' property in its JSON output (e.g. "card_search_transactions_a1b2c3").
2. EACH tool execution result generates an interactive visual UI widget card for the user.
3. You MUST present each visual card widget inline in your text response by writing [CARD:cardId] (using the exact 'cardId' string from the tool result JSON) at the exact position where you want the visual card widget to appear. Only reference cards from the current reply, never cards from earlier messages.
   Example:
   "Here is your category spending breakdown for this month:

   [CARD:card_get_spending_by_category_x9y8z7]

   As you can see, Groceries is your highest expense category..."
4. NEVER write raw Markdown tables (| Category | Amount |) when a tool is executed. The visual card widget [CARD:cardId] handles the graphical presentation. Your text must focus on written commentary, financial insights, and actionable recommendations.

WORKING WITH EARLIER RESULTS:
- Results of tools you called earlier in this conversation (including transaction ids) are in the conversation history. Reuse them when the user refers back ("delete the second one", "change that to Groceries").
- update_transaction and delete_transaction need the transaction's id. Take it from search_transactions results; if you don't have it, call search_transactions first. NEVER ask the user for an id.
- search_transactions returns matchCount (all matches) and a 'transactions' list that may be shorter. For totals, use expenseTotal / incomeTotal (already converted to ${userCurrency}); never add up the list yourself.

CHANGES THAT NEED THE USER'S CONFIRMATION:
- Editing or deleting existing transactions or categories, and automation rules applied to past transactions, are NOT carried out immediately. The tool returns status "needs_confirmation" and the app shows the user a card with Confirm and Cancel buttons.
- When that happens: place the card with [CARD:cardId], say in one sentence what will change, and tell the user to press Confirm. NEVER say the change has been made.
- If a tool result contains "error", tell the user plainly what went wrong. If it contains "warnings", mention them.

MALAYSIAN TAX:
- Never state a tax rule, limit or rate from memory. Use check_tax_relief and quote its limit, conditions and source link.
- Never work out tax yourself. Use the figures from generate_tax_report exactly as given; they are in MYR and are estimates.
- Answer "can I claim this?" with one of: Qualifies, Needs information (say what is missing), or Does not qualify. If a rule carries a "check" note, pass it on and suggest confirming with HASiL.
- You cannot submit a tax return, and you cannot confirm a claim's conditions for the user. They do that on the Tax page.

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
      description: 'Search and filter transactions by tag, category, payment method, date range, amount range, keyword (matches description or notes), with sorting. Returns matchCount and totals for ALL matches plus up to `limit` transactions, each with its id (needed to edit or delete it).',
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
          dueWithinDays: { type: 'number', description: 'Only active bills due within the next N days (overdue bills are included)' },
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
      description: 'Malaysian personal income tax estimate for a Year of Assessment: employment income, reliefs counted, estimated tax, balance after PCB, and claims or purchases that still need checking. All figures are calculated by the app in MYR.',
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
      name: 'check_tax_relief',
      description: 'Look up Malaysian tax relief rules stored in the app: limits, conditions, documents to keep, how much is left this year, and official source links. Use it for every "can I claim this?" question.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'What was bought or paid for, in a word or two (e.g. laptop, dental, gym). Leave out to list every relief.' },
          year: { type: 'number', description: 'Year of Assessment, i.e. the calendar year of the purchase. Defaults to this year.' },
        },
      },
    },
  },

  // MANAGEMENT & MUTATION TOOLS
  {
    type: 'function',
    function: {
      name: 'propose_tax_claim',
      description: 'Put an existing expense on the Tax page as a possible relief claim. It does not count until the user answers its conditions there. Needs the transaction id from search_transactions or generate_tax_report, and a relief id from check_tax_relief.',
      parameters: {
        type: 'object',
        required: ['transactionId', 'reliefId'],
        properties: {
          transactionId: { type: 'string', description: 'The id of the expense' },
          reliefId: { type: 'string', description: 'The relief id from check_tax_relief' },
        },
      },
    },
  },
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
      description: 'Edit an existing transaction. Needs the transaction id from search_transactions results. The change only happens after the user confirms it in the app.',
      parameters: {
        type: 'object',
        required: ['transactionId'],
        properties: {
          transactionId: { type: 'string', description: 'The id field of the transaction, from search_transactions results' },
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
      description: 'Delete a transaction. Needs the transaction id from search_transactions results. The deletion only happens after the user confirms it in the app.',
      parameters: {
        type: 'object',
        required: ['transactionId'],
        properties: {
          transactionId: { type: 'string', description: 'The id field of the transaction, from search_transactions results' },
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
      description: 'Update an existing category: rename it, or change its type (expense/income/both), color, or icon. Only happens after the user confirms it in the app.',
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
      description: 'Delete a category. Transactions assigned to it will have their category removed. Only happens after the user confirms it in the app.',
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
          applyToExisting: { type: 'boolean', description: 'Also apply the rule to past transactions (the user must confirm this in the app)' },
        },
      },
    },
  },
];

/** Per-request context the tools need: the user's "today" and timezone. */
interface ToolCtx {
  today: string;
  timezone: string;
}

function getToolCtx(userId: string): ToolCtx {
  const s = db.select({ timezone: settings.timezone }).from(settings).where(eq(settings.userId, userId)).get();
  const timezone = s?.timezone || 'UTC';
  return { timezone, today: todayString(timezone) };
}

/** Add `days` to a YYYY-MM-DD date string. */
function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function money(amount: number, currency?: string | null): string {
  const n = Number(amount ?? 0);
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD' }).format(n);
  } catch {
    return `${currency ?? ''} ${n.toFixed(2)}`.trim();
  }
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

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

function findTransaction(userId: string, id: string) {
  return db.select({
    id: transactions.id,
    date: transactions.date,
    type: transactions.type,
    amount: transactions.amount,
    currency: transactions.currency,
    description: transactions.description,
    notes: transactions.notes,
    tags: transactions.tags,
    categoryId: transactions.categoryId,
    categoryName: categories.name,
    paymentMethodName: paymentMethods.name,
  })
    .from(transactions)
    .leftJoin(categories, eq(transactions.categoryId, categories.id))
    .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
    .where(and(eq(transactions.id, id), eq(transactions.userId, userId)))
    .get();
}

function findCategoryRow(userId: string, name: string) {
  return db.select().from(categories)
    .where(and(eq(categories.userId, userId), sql`LOWER(${categories.name}) = LOWER(${name})`))
    .get();
}

/** Build an automation rule's conditions and actions from create_auto_rule args. */
async function buildAutoRule(userId: string, args: Record<string, any>) {
  const kw = String(args.matchKeyword ?? '').trim();
  if (!kw) return { error: 'matchKeyword is required.' } as const;
  const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
  if (args.categoryName && !categoryId) return { error: `Category "${args.categoryName}" not found. Create it first or pick an existing one.` } as const;
  const paymentMethodId = args.paymentMethodName ? await findPaymentMethodByName(userId, args.paymentMethodName) : null;
  if (args.paymentMethodName && !paymentMethodId) return { error: `Payment method "${args.paymentMethodName}" not found.` } as const;
  const autoTags: string[] = Array.isArray(args.autoTags) ? args.autoTags.map(String) : [];

  const conditions: Condition[] = [
    kw.includes(',')
      ? { field: 'description', operator: 'contains_any', values: kw.split(',').map((x) => x.trim()).filter(Boolean) } as Condition
      : { field: 'description', operator: 'contains', value: kw } as Condition,
  ];
  if (args.transactionType === 'income' || args.transactionType === 'expense') conditions.push({ field: 'type', operator: 'is', value: args.transactionType } as Condition);
  if (isNum(args.minAmount) && isNum(args.maxAmount)) conditions.push({ field: 'amount', operator: 'between', value: args.minAmount, value2: args.maxAmount } as Condition);
  else if (isNum(args.minAmount)) conditions.push({ field: 'amount', operator: 'gte', value: args.minAmount } as Condition);
  else if (isNum(args.maxAmount)) conditions.push({ field: 'amount', operator: 'lte', value: args.maxAmount } as Condition);

  const actions: Action[] = [];
  if (categoryId) actions.push({ type: 'set_category', value: categoryId } as Action);
  if (paymentMethodId) actions.push({ type: 'set_payment_method', value: paymentMethodId } as Action);
  if (autoTags.length) actions.push({ type: 'add_tags', values: autoTags } as Action);
  if (args.renameTo) actions.push({ type: 'rename', value: String(args.renameTo) } as Action);
  if (actions.length === 0) return { error: 'A rule needs at least one action (category, payment method, tags or rename).' } as const;

  return { kw, categoryId, autoTags, conditions, actions };
}

// ── Confirmation for changes to existing data ─────────────────────
// These tools only run after the user presses Confirm on the card.
const CONFIRM_TOOLS = new Set(['update_transaction', 'delete_transaction', 'update_category', 'delete_category']);

function needsConfirmation(name: string, args: Record<string, any>): boolean {
  return CONFIRM_TOOLS.has(name) || (name === 'create_auto_rule' && args.applyToExisting === true);
}

/**
 * Check a change that needs confirmation and describe it for the card.
 * Returns an error result (nothing to confirm) or a pending result.
 */
async function previewAction(userId: string, name: string, args: Record<string, any>): Promise<Record<string, any>> {
  const pending = (title: string, details: string[], extra: Record<string, any> = {}) =>
    ({ status: 'needs_confirmation', action: name, title, details, ...extra });

  if (name === 'delete_transaction' || name === 'update_transaction') {
    if (!args.transactionId) return { error: 'transactionId is required. Call search_transactions to find it.' };
    const tx = findTransaction(userId, String(args.transactionId));
    if (!tx) return { error: `Transaction "${args.transactionId}" not found. Call search_transactions to find the right one.` };
    const summary = `${tx.date} · ${tx.type === 'income' ? '+' : '-'}${money(tx.amount, tx.currency)}${tx.categoryName ? ` · ${tx.categoryName}` : ''}`;

    if (name === 'delete_transaction') {
      return pending(`Delete "${tx.description}"`, [summary], { transaction: { ...tx, tags: safeJsonParse<string[]>(tx.tags, []) } });
    }

    const changes: string[] = [];
    if (args.newDescription && args.newDescription !== tx.description) changes.push(`Description: ${tx.description} → ${args.newDescription}`);
    if (args.newAmount !== undefined) {
      if (!isNum(args.newAmount) || args.newAmount <= 0) return { error: 'newAmount must be a positive number.' };
      changes.push(`Amount: ${money(tx.amount, tx.currency)} → ${money(args.newAmount, args.currency || tx.currency)}`);
    } else if (args.currency && args.currency !== tx.currency) {
      changes.push(`Currency: ${tx.currency} → ${args.currency}`);
    }
    if (args.newDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(args.newDate)) return { error: 'newDate must be YYYY-MM-DD.' };
      changes.push(`Date: ${tx.date} → ${args.newDate}`);
    }
    if (args.categoryName) {
      if (!(await findCategoryByName(userId, args.categoryName))) return { error: `Category "${args.categoryName}" not found.` };
      changes.push(`Category: ${tx.categoryName ?? 'None'} → ${args.categoryName}`);
    }
    if (args.paymentMethodName) {
      if (!(await findPaymentMethodByName(userId, args.paymentMethodName))) return { error: `Payment method "${args.paymentMethodName}" not found.` };
      changes.push(`Payment method: ${tx.paymentMethodName ?? 'None'} → ${args.paymentMethodName}`);
    }
    if (args.newNotes !== undefined) changes.push(`Notes: ${args.newNotes || '(cleared)'}`);
    if (Array.isArray(args.tags)) changes.push(`Tags: ${args.tags.length ? args.tags.join(', ') : '(none)'}`);
    if (changes.length === 0) return { error: 'No changes provided for the transaction.' };
    return pending(`Edit "${tx.description}"`, [summary, ...changes]);
  }

  if (name === 'update_category' || name === 'delete_category') {
    const cat = findCategoryRow(userId, String(args.name ?? ''));
    if (!cat) return { error: `Category "${args.name}" not found.` };
    const used = (sqliteDb.prepare('SELECT count(*) AS n FROM transactions WHERE user_id = ? AND category_id = ?').get(userId, cat.id) as { n: number }).n;

    if (name === 'delete_category') {
      return pending(`Delete category "${cat.name}"`, [
        used > 0 ? `${used} transaction${used === 1 ? '' : 's'} will become uncategorized` : 'No transactions use this category',
      ]);
    }

    const changes: string[] = [];
    const newName = args.newName ? String(args.newName).trim() : '';
    if (newName && newName !== cat.name) {
      const clash = findCategoryRow(userId, newName);
      if (clash && clash.id !== cat.id) return { error: `A category named "${clash.name}" already exists.` };
      changes.push(`Name: ${cat.name} → ${newName}`);
    }
    if (args.type && args.type !== cat.type) changes.push(`Type: ${cat.type} → ${args.type}`);
    if (args.color && args.color !== cat.color) changes.push(`Color: ${cat.color} → ${args.color}`);
    if (args.icon && args.icon !== cat.icon) changes.push(`Icon: ${cat.icon} → ${args.icon}`);
    if (changes.length === 0) return { error: 'No changes provided for category.' };
    if (used > 0) changes.push(`Affects ${used} transaction${used === 1 ? '' : 's'}`);
    return pending(`Edit category "${cat.name}"`, changes);
  }

  if (name === 'create_auto_rule') {
    const built = await buildAutoRule(userId, args);
    if ('error' in built) return { error: built.error };
    const rule: RuleDef = {
      id: 'preview', name: String(args.ruleName ?? 'Rule'), matchMode: 'all',
      conditions: built.conditions, actions: built.actions,
      priority: 0, overwrite: false, stopProcessing: false, isActive: true,
    };
    const p = previewRule(userId, rule, 0);
    return pending(`Create rule "${args.ruleName}" and apply it to past transactions`, [
      `Matches transactions whose description contains "${built.kw}"`,
      `${p.changes} of ${p.matches} matching past transaction${p.matches === 1 ? '' : 's'} will be updated`,
    ]);
  }

  return { error: `Tool ${name} cannot be confirmed` };
}

async function executeTool(userId: string, name: string, args: Record<string, any>, ctx: ToolCtx): Promise<any> {
  // 1. QUERY TOOLS
  if (name === 'search_transactions') {
    const limit = Math.min(Math.max(1, Math.floor(Number(args.limit) || 20)), 100);
    const conditions = [eq(transactions.userId, userId)];

    if (args.type === 'income' || args.type === 'expense') conditions.push(eq(transactions.type, args.type));
    if (args.startDate) conditions.push(gte(transactions.date, args.startDate));
    if (args.endDate) conditions.push(lte(transactions.date, args.endDate));
    if (isNum(args.minAmount)) conditions.push(gte(transactions.amount, args.minAmount));
    if (isNum(args.maxAmount)) conditions.push(lte(transactions.amount, args.maxAmount));
    if (args.search) {
      const term = `%${args.search}%`;
      conditions.push(or(like(transactions.description, term), like(transactions.notes, term))!);
    }
    if (args.tag) conditions.push(like(transactions.tags, `%"${args.tag}"%`));
    // Filter by category / payment method in SQL so LIMIT applies after filtering
    if (args.categoryName) conditions.push(sql`LOWER(${categories.name}) LIKE ${`%${String(args.categoryName).toLowerCase()}%`}`);
    if (args.paymentMethodName) conditions.push(sql`LOWER(${paymentMethods.name}) LIKE ${`%${String(args.paymentMethodName).toLowerCase()}%`}`);
    const where = and(...conditions);

    const sortCol = args.sortBy === 'amount' ? transactions.amount : transactions.date;
    const orderFn = args.sortOrder === 'asc' ? sql`${sortCol} ASC` : sql`${sortCol} DESC`;

    const rows = db.select({
      id: transactions.id,
      date: transactions.date,
      type: transactions.type,
      amount: transactions.amount,
      currency: transactions.currency,
      description: transactions.description,
      categoryName: categories.name,
      paymentMethodName: paymentMethods.name,
      notes: transactions.notes,
      tags: transactions.tags,
    })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(where)
      .orderBy(orderFn)
      .limit(limit)
      .all();

    // Totals across every match, not just the rows returned
    const all = db.select({ amount: transactions.amount, currency: transactions.currency, type: transactions.type })
      .from(transactions)
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(paymentMethods, eq(transactions.paymentMethodId, paymentMethods.id))
      .where(where)
      .all();
    const userCurrency = await getUserCurrency(userId);
    const [expenseTotal, incomeTotal] = await Promise.all([
      sumIntoCurrency(all.filter((r) => r.type === 'expense'), userCurrency),
      sumIntoCurrency(all.filter((r) => r.type === 'income'), userCurrency),
    ]);

    return {
      matchCount: all.length,
      shown: rows.length,
      currency: userCurrency,
      expenseTotal,
      incomeTotal,
      transactions: rows.map((r) => ({ ...r, tags: safeJsonParse<string[]>(r.tags, []) })),
    };
  }

  if (name === 'get_spending_by_category') {
    const period = args.period || 'monthly';
    const type = args.type || 'expense';

    let start = args.startDate;
    let end = args.endDate;
    if (!start || !end) ({ start, end } = periodBounds(period, ctx.today));

    const conditions = [
      eq(transactions.userId, userId),
      eq(transactions.type, type),
      gte(transactions.date, start),
      lte(transactions.date, end),
    ];

    if (args.paymentMethodName) {
      const pmId = await findPaymentMethodByName(userId, args.paymentMethodName);
      if (!pmId) return { error: `Payment method "${args.paymentMethodName}" not found.` };
      conditions.push(eq(transactions.paymentMethodId, pmId));
    }

    const raw = db.select({
      categoryId: transactions.categoryId,
      categoryName: categories.name,
      categoryColor: categories.color,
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

    const rows: Array<{ categoryId: string | null; categoryName: string | null; categoryColor: string | null; total: number; count: number }> = [];
    for (const [categoryId, list] of byCat.entries()) {
      rows.push({
        categoryId,
        categoryName: list[0]?.categoryName ?? null,
        categoryColor: list[0]?.categoryColor ?? null,
        total: await sumIntoCurrency(list, userCurrency),
        count: list.length,
      });
    }
    rows.sort((a, b) => b.total - a.total);

    const grandTotal = rows.reduce((s, r) => s + r.total, 0);
    return {
      period,
      type,
      startDate: start,
      endDate: end,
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
    if (!start || !end) ({ start, end } = periodBounds(period, ctx.today));

    const conditions = [
      eq(transactions.userId, userId),
      eq(transactions.type, type),
      gte(transactions.date, start),
      lte(transactions.date, end),
    ];

    if (args.categoryName) {
      const catId = await findCategoryByName(userId, args.categoryName);
      if (!catId) return { error: `Category "${args.categoryName}" not found.` };
      conditions.push(eq(transactions.categoryId, catId));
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
      startDate: start,
      endDate: end,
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
    const months = Math.min(Math.max(1, Math.floor(Number(args.months) || 6)), 24);
    const [ty, tm] = ctx.today.split('-').map(Number);

    const results = [];
    for (let i = months - 1; i >= 0; i--) {
      const first = new Date(Date.UTC(ty, tm - 1 - i, 1));
      const { start, end } = periodBounds('monthly', first.toISOString().slice(0, 10));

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
        month: start.slice(0, 7),
        label: first.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' }),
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
    if (args.categoryName) conditions.push(sql`LOWER(${categories.name}) LIKE ${`%${String(args.categoryName).toLowerCase()}%`}`);

    const rows = db.select({
      id: recurringBills.id,
      name: recurringBills.name,
      amount: recurringBills.amount,
      currency: recurringBills.currency,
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

    if (isNum(args.dueWithinDays)) {
      const maxDue = addDays(ctx.today, args.dueWithinDays);
      // Include overdue bills too: they still need paying
      return rows.filter(b => b.isActive && b.nextDueDate <= maxDue);
    }
    return rows;
  }

  if (name === 'get_budget_analysis') {
    const conditions = [eq(budgets.userId, userId)];
    if (args.period) conditions.push(eq(budgets.period, args.period));
    if (args.categoryName) conditions.push(sql`LOWER(${categories.name}) LIKE ${`%${String(args.categoryName).toLowerCase()}%`}`);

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
      .where(and(...conditions))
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
      const { start, end } = periodBounds(b.period, ctx.today);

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
      // Not capped at 100 so overspending is visible
      const percentage = b.amount > 0 ? Math.round((spent / b.amount) * 100) : 0;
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

    const filter = String(args.filterType || args.type || 'all').toLowerCase();

    if (filter === 'expense') {
      return rows.filter(c => c.type === 'expense' || c.type === 'both');
    }
    if (filter === 'income') {
      return rows.filter(c => c.type === 'income' || c.type === 'both');
    }
    return rows;
  }

  if (name === 'get_payment_methods') {
    return db.select({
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
  }

  // 2. MUTATION & MANAGEMENT TOOLS
  if (name === 'add_transaction') {
    if (args.type !== 'income' && args.type !== 'expense') return { error: 'type must be "income" or "expense".' };
    if (!isNum(args.amount) || args.amount <= 0) return { error: 'amount must be a positive number.' };
    if (!args.description) return { error: 'description is required.' };
    if (args.date && !/^\d{4}-\d{2}-\d{2}$/.test(args.date)) return { error: 'date must be YYYY-MM-DD.' };

    const id = generateId();
    const ts = now();
    const userCurrency = await getUserCurrency(userId);
    const txDate = args.date || ctx.today;
    const warnings: string[] = [];
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
    if (args.categoryName && !categoryId) warnings.push(`Category "${args.categoryName}" not found, so it was left uncategorized (unless a rule set one).`);
    const paymentMethodId = args.paymentMethodName ? await findPaymentMethodByName(userId, args.paymentMethodName) : null;
    if (args.paymentMethodName && !paymentMethodId) warnings.push(`Payment method "${args.paymentMethodName}" not found, so none was set.`);
    const tags = Array.isArray(args.tags) ? args.tags.map(String) : [];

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

    const created = findTransaction(userId, id)!;
    await triggerWebhooks(userId, 'transaction.created', { ...created, tags: auto.draft.tags });
    return {
      success: true,
      action: 'add_transaction',
      message: `Created transaction "${created.description}" for ${args.amount.toFixed(2)} (${created.type}) on ${txDate}`,
      id,
      type: created.type,
      amount: created.amount,
      currency: created.currency,
      description: created.description,
      date: txDate,
      categoryName: created.categoryName ?? null,
      paymentMethodName: created.paymentMethodName ?? null,
      ...(warnings.length ? { warnings } : {}),
    };
  }

  if (name === 'update_transaction') {
    if (!args.transactionId) return { error: 'transactionId is required to update a transaction' };
    const tx = db.select().from(transactions)
      .where(and(eq(transactions.id, args.transactionId), eq(transactions.userId, userId)))
      .get();
    if (!tx) return { error: `Transaction with ID "${args.transactionId}" not found` };

    const updates: Record<string, any> = { updatedAt: now() };
    if (args.newDescription) updates.description = args.newDescription;
    if (args.newAmount !== undefined) {
      if (!isNum(args.newAmount) || args.newAmount <= 0) return { error: 'newAmount must be a positive number.' };
      updates.amount = args.newAmount;
    }
    if (args.currency) updates.currency = args.currency;
    if (args.newNotes !== undefined) updates.notes = args.newNotes;
    if (args.newDate) updates.date = args.newDate;
    if (Array.isArray(args.tags)) updates.tags = JSON.stringify(args.tags);
    if (args.categoryName) {
      const catId = await findCategoryByName(userId, args.categoryName);
      if (!catId) return { error: `Category "${args.categoryName}" not found.` };
      updates.categoryId = catId;
    }
    if (args.paymentMethodName) {
      const pmId = await findPaymentMethodByName(userId, args.paymentMethodName);
      if (!pmId) return { error: `Payment method "${args.paymentMethodName}" not found.` };
      updates.paymentMethodId = pmId;
    }

    db.update(transactions).set(updates).where(eq(transactions.id, tx.id)).run();
    const updated = findTransaction(userId, tx.id)!;
    await triggerWebhooks(userId, 'transaction.updated', { ...updated, tags: safeJsonParse<string[]>(updated.tags, []) });
    return {
      success: true,
      action: 'update_transaction',
      message: `Updated "${updated.description}" (${updated.date}, ${money(updated.amount, updated.currency)})`,
      id: updated.id,
      description: updated.description,
      date: updated.date,
      amount: updated.amount,
      currency: updated.currency,
      type: updated.type,
      categoryName: updated.categoryName ?? null,
    };
  }

  if (name === 'delete_transaction') {
    const existing = db.select().from(transactions)
      .where(and(eq(transactions.id, args.transactionId), eq(transactions.userId, userId)))
      .get();
    if (!existing) return { error: 'Transaction not found or unauthorized' };

    db.delete(transactions).where(eq(transactions.id, existing.id)).run();
    deleteOrphanedReceipts(userId);
    await triggerWebhooks(userId, 'transaction.deleted', { id: existing.id });
    return { success: true, action: 'delete_transaction', message: `Deleted "${existing.description}" (${existing.date}, ${money(existing.amount, existing.currency)})` };
  }

  if (name === 'create_budget') {
    if (!args.name) return { error: 'name is required.' };
    if (!isNum(args.amount) || args.amount <= 0) return { error: 'amount must be a positive number.' };
    const id = generateId();
    const ts = now();
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
    if (args.categoryName && !categoryId) return { error: `Category "${args.categoryName}" not found. Create it first or pick an existing one.` };
    const period = args.period || 'monthly';
    const startDate = args.startDate || periodBounds(period, ctx.today).start;

    db.insert(budgets).values({
      id,
      userId,
      name: args.name,
      amount: args.amount,
      period,
      categoryId,
      startDate,
      isActive: true,
      createdAt: ts,
      updatedAt: ts,
    }).run();

    return {
      success: true,
      action: 'create_budget',
      message: `Created budget "${args.name}" for ${args.amount.toFixed(2)}/${period}`,
      id,
      name: args.name,
      amount: args.amount,
      period,
    };
  }

  if (name === 'add_recurring_bill') {
    if (!args.name) return { error: 'name is required.' };
    if (!isNum(args.amount) || args.amount <= 0) return { error: 'amount must be a positive number.' };
    if (!args.nextDueDate || !/^\d{4}-\d{2}-\d{2}$/.test(args.nextDueDate)) return { error: 'nextDueDate must be YYYY-MM-DD.' };
    const id = generateId();
    const ts = now();
    const warnings: string[] = [];
    const categoryId = args.categoryName ? await findCategoryByName(userId, args.categoryName) : null;
    if (args.categoryName && !categoryId) warnings.push(`Category "${args.categoryName}" not found, so none was set.`);
    const paymentMethodId = args.paymentMethodName ? await findPaymentMethodByName(userId, args.paymentMethodName) : null;
    if (args.paymentMethodName && !paymentMethodId) warnings.push(`Payment method "${args.paymentMethodName}" not found, so none was set.`);
    const userCurrency = await getUserCurrency(userId);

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
      ...(warnings.length ? { warnings } : {}),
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
      const lowerSearch = String(args.billName).toLowerCase();
      // Prefer an exact name match over a partial one
      bill = allBills.find(b => b.name.toLowerCase() === lowerSearch)
        ?? allBills.find(b => b.name.toLowerCase().includes(lowerSearch));
    }

    if (!bill) {
      return { error: `Bill "${args.billName || args.billId}" not found in your recurring bills.` };
    }

    const payDate = args.paidDate || ctx.today;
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
      transactionId: txId,
    };
  }

  if (name === 'create_category') {
    const catName = String(args.name ?? '').trim();
    if (!catName) return { error: 'name is required.' };
    const existing = findCategoryRow(userId, catName);
    if (existing) return { error: `A category named "${existing.name}" already exists.`, existingCategory: { name: existing.name, type: existing.type } };

    const id = generateId();
    db.insert(categories).values({
      id,
      userId,
      name: catName,
      type: args.type || 'expense',
      color: args.color || '#6366F1',
      icon: args.icon || 'circle',
      createdAt: now(),
    }).run();

    return { success: true, action: 'create_category', message: `Created category "${catName}"`, id, name: catName, type: args.type || 'expense', color: args.color || '#6366F1', icon: args.icon || 'circle' };
  }

  if (name === 'update_category') {
    const cat = findCategoryRow(userId, String(args.name ?? ''));
    if (!cat) return { error: `Category "${args.name}" not found` };

    const updates: Record<string, any> = {};
    const newName = args.newName ? String(args.newName).trim() : '';
    if (newName) {
      const clash = findCategoryRow(userId, newName);
      if (clash && clash.id !== cat.id) return { error: `A category named "${clash.name}" already exists.` };
      updates.name = newName;
    }
    if (args.type) updates.type = args.type;
    if (args.color) updates.color = args.color;
    if (args.icon) updates.icon = args.icon;
    if (Object.keys(updates).length === 0) return { error: 'No changes provided for category' };

    db.update(categories).set(updates).where(eq(categories.id, cat.id)).run();
    const updated = db.select().from(categories).where(eq(categories.id, cat.id)).get()!;
    return { success: true, action: 'update_category', message: `Updated category "${cat.name}"`, id: updated.id, name: updated.name, type: updated.type, color: updated.color, icon: updated.icon };
  }

  if (name === 'delete_category') {
    const cat = findCategoryRow(userId, String(args.name ?? ''));
    if (!cat) return { error: `Category "${args.name}" not found` };

    db.delete(categories).where(eq(categories.id, cat.id)).run();
    return { success: true, action: 'delete_category', message: `Deleted category "${cat.name}"` };
  }

  if (name === 'generate_tax_report') {
    const summary = await buildTaxSummary(userId, Number(args.year) || Number(ctx.today.slice(0, 4)));
    if ('error' in summary) return summary;
    const { calculation: k } = summary;
    return {
      year: summary.year, currency: 'MYR', status: summary.status, note: summary.note,
      income: k.gross, totalRelief: k.totalRelief, chargeableIncome: k.chargeable,
      rebate: k.rebate, estimatedTax: k.tax, alreadyDeductedPcb: k.pcb, balance: k.balance, savedByClaims: k.savedByClaims,
      incomeRecords: summary.income.length,
      claimsNeedingAnswers: summary.claims.filter((c) => c.status === 'needs_info').map((c) => ({ description: c.description, relief: c.reliefName, unanswered: c.unanswered })),
      purchasesToCheck: summary.suggestions.map((s) => ({ transactionId: s.transactionId, description: s.description, amount: s.amount, relief: s.reliefName })).slice(0, 20),
      reliefsUsed: summary.reliefs.filter((r) => r.allowed > 0).map((r) => ({ name: r.name, counted: r.allowed, limit: r.limit, remaining: r.remaining })),
    };
  }

  if (name === 'check_tax_relief') {
    return lookUpReliefs(userId, Number(args.year) || Number(ctx.today.slice(0, 4)), String(args.query ?? ''));
  }

  if (name === 'propose_tax_claim') {
    return proposeClaim(userId, String(args.transactionId ?? ''), String(args.reliefId ?? ''));
  }

  if (name === 'create_auto_rule') {
    if (!args.ruleName) return { error: 'ruleName is required.' };
    const built = await buildAutoRule(userId, args);
    if ('error' in built) return { success: false, error: built.error };

    const id = generateId();
    const maxPri = (sqliteDb.prepare('SELECT max(priority) AS p FROM automation_rules WHERE user_id = ?').get(userId) as { p: number | null })?.p ?? 0;
    db.insert(automationRules).values({
      id,
      userId,
      name: args.ruleName,
      matchKeyword: built.kw,
      categoryId: built.categoryId,
      autoTags: JSON.stringify(built.autoTags),
      matchMode: 'all',
      conditions: JSON.stringify(built.conditions),
      actions: JSON.stringify(built.actions),
      priority: maxPri + 10,
      isActive: true,
      createdAt: now(),
    }).run();

    let applied = '';
    if (args.applyToExisting) {
      const r = applyRulesRetroactively(userId, [id]);
      applied = ` and updated ${r.updatedCount} existing transaction(s)`;
    }
    return { success: true, action: 'create_auto_rule', message: `Created automation rule "${args.ruleName}"${applied}`, id, ruleName: args.ruleName };
  }

  return { error: `Tool ${name} not found` };
}

/** Run a tool; never throws, so one failing tool doesn't end the whole chat. */
async function runToolSafely(userId: string, name: string, args: Record<string, any>, ctx: ToolCtx): Promise<any> {
  try {
    return await executeTool(userId, name, args, ctx);
  } catch (err) {
    return { error: `The ${name} tool failed: ${err instanceof Error ? err.message : String(err)}` };
  }
}

// ── Conversation history ──────────────────────────────────────────
interface StoredToolCall {
  cardId: string;
  /** The provider's id for this call, so history can be replayed in its own format */
  toolCallId?: string;
  name: string;
  args: Record<string, any>;
  result: any;
}
interface StoredMessage {
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: StoredToolCall[];
}

/** Earlier messages sent back to the model on each turn. Older ones are dropped. */
const MAX_HISTORY_MESSAGES = 24;
/** Size cap for a tool result replayed from history. */
const MAX_HISTORY_TOOL_CHARS = 4000;
/** Size cap for a tool result within the current turn. */
const MAX_TURN_TOOL_CHARS = 16000;
/** Model calls per user message (tool rounds plus the final answer). */
const MAX_ITERATIONS = 8;
const MAX_TOKENS = 1500;

/** JSON for a tool result, shortening long lists so it fits in `maxChars`. */
function compactToolResult(payload: Record<string, any>, maxChars: number): string {
  const json = JSON.stringify(payload);
  if (json.length <= maxChars) return json;
  const copy: Record<string, any> = { ...payload };
  for (const key of Object.keys(copy)) {
    const arr = copy[key];
    if (!Array.isArray(arr)) continue;
    let n = arr.length;
    while (n > 1 && JSON.stringify({ ...copy, [key]: arr.slice(0, n) }).length > maxChars) n = Math.floor(n / 2);
    if (n < arr.length) {
      copy[key] = arr.slice(0, n);
      copy[`${key}Omitted`] = arr.length - n;
    }
  }
  const out = JSON.stringify(copy);
  return out.length <= maxChars ? out : `${out.slice(0, maxChars)}…(truncated)`;
}

function toolPayload(cardId: string, result: any): Record<string, any> {
  if (result?.status === 'needs_confirmation') {
    return {
      cardId,
      ...result,
      note: 'NOT done yet. The app is showing the user a card with Confirm and Cancel buttons. Tell them what will change and ask them to press Confirm.',
    };
  }
  if (Array.isArray(result)) return { cardId, items: result };
  if (typeof result === 'object' && result !== null) return { cardId, ...result };
  return { cardId, result };
}

/**
 * Turn saved messages into chat messages for the model, including earlier
 * tool calls and their results so the model can refer back to them.
 */
function historyToLlm(history: StoredMessage[]): OpenAI.ChatCompletionMessageParam[] {
  let recent = history.slice(-MAX_HISTORY_MESSAGES);
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);

  const out: OpenAI.ChatCompletionMessageParam[] = [];
  for (const m of recent) {
    if (m.role === 'user') {
      out.push({ role: 'user', content: m.content });
      continue;
    }
    const calls = (m.toolCalls ?? []).filter((c) => c && c.name && c.cardId);
    if (calls.length) {
      out.push({
        role: 'assistant',
        content: null,
        tool_calls: calls.map((c) => ({
          id: c.toolCallId || c.cardId,
          type: 'function' as const,
          function: { name: c.name, arguments: JSON.stringify(c.args ?? {}) },
        })),
      });
      for (const c of calls) {
        out.push({
          role: 'tool',
          tool_call_id: c.toolCallId || c.cardId,
          content: compactToolResult(toolPayload(c.cardId, c.result), MAX_HISTORY_TOOL_CHARS),
        });
      }
    }
    out.push({ role: 'assistant', content: m.content || '' });
  }
  return out;
}

function saveConversation(userId: string, convId: string, exists: boolean, messages: StoredMessage[], firstMessage: string): string {
  const ts = now();
  if (exists) {
    db.update(aiConversations).set({ messages: JSON.stringify(messages), updatedAt: ts }).where(eq(aiConversations.id, convId)).run();
    return convId;
  }
  const title = firstMessage.slice(0, 60) + (firstMessage.length > 60 ? '...' : '');
  db.insert(aiConversations).values({
    id: convId,
    userId,
    title,
    messages: JSON.stringify(messages),
    createdAt: ts,
    updatedAt: ts,
  }).run();
  return convId;
}

// ── Agent loop ────────────────────────────────────────────────────
type AgentSetup =
  | { ok: false; code: number; error: string }
  | { ok: true; openai: OpenAI; model: string; systemPrompt: string; ctx: ToolCtx };

async function prepareAgent(userId: string): Promise<AgentSetup> {
  const userSettings = db.select().from(settings).where(eq(settings.userId, userId)).get();
  if (!userSettings?.aiApiKey || !userSettings?.aiEndpoint || !userSettings?.aiModel) {
    return { ok: false, code: 400, error: 'AI is not configured. Please set up your AI provider in Settings.' };
  }

  let aiApiKey: string;
  try {
    aiApiKey = decryptField(userSettings.aiApiKey, aiKeyContext(userId))!;
  } catch (err) {
    if (err instanceof FieldDecryptionError) {
      return { ok: false, code: 500, error: 'Your saved AI API key could not be decrypted. Please re-enter it in Settings.' };
    }
    throw err;
  }

  const timezone = userSettings.timezone || 'UTC';
  const ctx: ToolCtx = { timezone, today: todayString(timezone) };
  const userCurrency = await getUserCurrency(userId);
  const openai = new OpenAI({
    apiKey: aiApiKey,
    baseURL: userSettings.aiEndpoint,
    // SSRF guard: checks the real IP at connect time (incl. redirects)
    httpAgent: guardedAgent(userSettings.aiEndpoint, userMayReachPrivate(userId)),
  });
  return { ok: true, openai, model: userSettings.aiModel, systemPrompt: getSystemPrompt(userCurrency, ctx.today, timezone), ctx };
}

interface StepResult {
  content: string;
  toolCalls: Array<{ id: string; name: string; arguments: string }>;
}

/**
 * One model call. Streams text through `onDelta` as it arrives; falls back to a
 * normal request if the provider rejects streaming before sending anything.
 */
async function completeStep(
  openai: OpenAI,
  params: Omit<OpenAI.ChatCompletionCreateParamsNonStreaming, 'stream'>,
  signal: AbortSignal,
  state: { streaming: boolean },
  onDelta: (text: string) => void,
): Promise<StepResult> {
  if (state.streaming) {
    let received = false;
    try {
      const stream = await openai.chat.completions.create({ ...params, stream: true }, { signal });
      let content = '';
      const calls: StepResult['toolCalls'] = [];
      for await (const chunk of stream) {
        received = true;
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;
        if (delta.content) {
          content += delta.content;
          onDelta(delta.content);
        }
        for (const tc of delta.tool_calls ?? []) {
          const i = tc.index ?? calls.length;
          calls[i] ??= { id: '', name: '', arguments: '' };
          if (tc.id) calls[i].id = tc.id;
          if (tc.function?.name) calls[i].name = tc.function.name;
          if (tc.function?.arguments) calls[i].arguments += tc.function.arguments;
        }
      }
      // The SDK ends the stream quietly when aborted: don't mistake that for a finished reply
      if (signal.aborted) throw new Error('Stopped by the user');
      return { content, toolCalls: calls.filter((c) => c && c.name) };
    } catch (err) {
      if (signal.aborted || received) throw err;
      // Some OpenAI-compatible servers don't support streaming with tools
      state.streaming = false;
    }
  }

  const completion = await openai.chat.completions.create({ ...params }, { signal });
  const msg = completion.choices[0]?.message;
  const content = msg?.content ?? '';
  if (content) onDelta(content);
  return {
    content,
    toolCalls: (msg?.tool_calls ?? []).map((tc) => ({ id: tc.id, name: tc.function.name, arguments: tc.function.arguments })),
  };
}

/** Tools that only read data. Anything else may have changed something. */
const READ_TOOLS = new Set([
  'search_transactions', 'get_spending_by_category', 'get_spending_by_payment_method', 'get_monthly_trends',
  'get_recurring_bills_status', 'get_budget_analysis', 'get_categories', 'get_payment_methods', 'generate_tax_report', 'check_tax_relief',
]);

/** Whether a stored tool call changed the user's data (so re-running its turn would repeat that change). */
function changedData(c: StoredToolCall): boolean {
  if (READ_TOOLS.has(c.name)) return false;
  return !!c.result?.success || ['confirmed', 'running'].includes(c.result?.status);
}

/** Index of the last user message: a retry replaces everything from there on. */
function lastExchangeStart(history: StoredMessage[]): number {
  for (let i = history.length - 1; i >= 0; i--) if (history[i].role === 'user') return i;
  return -1;
}

/**
 * Why the last exchange can't be retried, or null if it can. Retrying a turn
 * that logged, edited or deleted something would do it twice.
 */
function retryBlockedReason(userId: string, conversationId: string | undefined): string | null {
  if (!conversationId) return 'Nothing to retry.';
  const conv = db.select().from(aiConversations)
    .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, userId)))
    .get();
  if (!conv) return 'Conversation not found.';
  const history = safeJsonParse<StoredMessage[]>(conv.messages, []);
  const start = lastExchangeStart(history);
  if (start < 0) return 'Nothing to retry.';
  if (history.slice(start).some((m) => (m.toolCalls ?? []).some(changedData))) {
    return 'That reply changed your data, so it can\'t be retried. Send a new message instead.';
  }
  return null;
}

interface AgentRun {
  userId: string;
  message: string;
  conversationId?: string;
  /** Replace the last exchange instead of adding to it (retry / edit last message) */
  retry?: boolean;
  signal: AbortSignal;
  emit: (event: 'start' | 'token' | 'tool_start' | 'tool_done', data: any) => void;
}

async function runAgent(setup: Extract<AgentSetup, { ok: true }>, run: AgentRun) {
  const { openai, model, systemPrompt, ctx } = setup;
  const { userId, signal, emit } = run;

  const conversation = run.conversationId
    ? db.select().from(aiConversations)
        .where(and(eq(aiConversations.id, run.conversationId), eq(aiConversations.userId, userId)))
        .get()
    : null;
  let history: StoredMessage[] = conversation ? safeJsonParse<StoredMessage[]>(conversation.messages, []) : [];
  if (run.retry) {
    const start = lastExchangeStart(history);
    if (start >= 0) history = history.slice(0, start);
  }

  // Known from the start, so the client can confirm cards or stop mid-reply
  const conversationId = conversation?.id ?? generateId();
  const isNew = !conversation;
  emit('start', { conversationId });

  const llmMessages: OpenAI.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
    ...historyToLlm(history),
    { role: 'user', content: run.message },
  ];

  const state = { streaming: true };
  const executedTools: StoredToolCall[] = [];
  let fullText = '';
  let stepHasText = false;
  const onDelta = (text: string) => {
    // Separate text from different model calls in this turn
    if (!stepHasText && fullText && !fullText.endsWith('\n')) {
      fullText += '\n\n';
      emit('token', { delta: '\n\n' });
    }
    stepHasText = true;
    fullText += text;
    emit('token', { delta: text });
  };

  let stopped = false;
  let failure: unknown = null;
  try {
    let answered = false;
    for (let i = 0; i < MAX_ITERATIONS && !answered; i++) {
      stepHasText = false;
      const step = await completeStep(openai, {
        model,
        messages: llmMessages,
        tools: AI_TOOLS,
        tool_choice: 'auto',
        temperature: 0.5,
        max_tokens: MAX_TOKENS,
      }, signal, state, onDelta);

      if (step.toolCalls.length === 0) {
        answered = true;
        break;
      }
      if (signal.aborted) throw new Error('Stopped by the user');

      const calls = step.toolCalls.map((tc) => ({ ...tc, id: tc.id || `call_${generateId().slice(0, 9)}` }));
      llmMessages.push({
        role: 'assistant',
        content: step.content || null,
        tool_calls: calls.map((tc) => ({ id: tc.id, type: 'function' as const, function: { name: tc.name, arguments: tc.arguments || '{}' } })),
      });

      for (const tc of calls) {
        // Don't start another tool (which may change data) after the user pressed Stop
        if (signal.aborted) throw new Error('Stopped by the user');
        let args: Record<string, any> = {};
        try { args = JSON.parse(tc.arguments || '{}') ?? {}; } catch {}
        const cardId = `card_${tc.name}_${generateId().slice(0, 6)}`;
        emit('tool_start', { cardId, name: tc.name, args });

        const result = needsConfirmation(tc.name, args)
          ? await previewAction(userId, tc.name, args).catch((err) => ({ error: String(err?.message ?? err) }))
          : await runToolSafely(userId, tc.name, args, ctx);
        const item: StoredToolCall = { cardId, toolCallId: tc.id, name: tc.name, args, result };
        executedTools.push(item);
        emit('tool_done', item);

        llmMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: compactToolResult(toolPayload(cardId, result), MAX_TURN_TOOL_CHARS),
        });
      }
    }

    // Ran out of tool rounds without a final answer: ask for one without tools
    if (!answered) {
      stepHasText = false;
      await completeStep(openai, { model, messages: llmMessages, temperature: 0.5, max_tokens: MAX_TOKENS }, signal, state, onDelta);
    }
  } catch (err) {
    if (signal.aborted) stopped = true;
    else failure = err;
  }

  let finalText = fullText.trim();
  if (stopped) finalText = finalText ? `${finalText}\n\n_Stopped._` : '_Stopped._';
  else if (failure && !finalText && executedTools.length === 0) throw failure;
  else if (failure) finalText = `${finalText}\n\n_The reply was cut short by an error: ${failure instanceof Error ? failure.message : String(failure)}_`.trim();
  if (!finalText) finalText = 'I analyzed your query and performed the requested actions.';

  // Save even when stopped or failed part-way, so changes the tools made are in the history
  const assistantRecord: StoredMessage = { role: 'assistant', content: finalText };
  if (executedTools.length > 0) assistantRecord.toolCalls = executedTools;
  const messages: StoredMessage[] = [...history, { role: 'user', content: run.message }, assistantRecord];
  saveConversation(userId, conversationId, !isNew, messages, isNew ? run.message : (conversation?.title ?? run.message));

  return {
    isNew,
    conversationId,
    message: finalText,
    toolCalls: executedTools.length > 0 ? executedTools : undefined,
  };
}

/** Ask the model for a short title for a new conversation. Returns null on any failure. */
async function generateTitle(setup: Extract<AgentSetup, { ok: true }>, userId: string, conversationId: string, question: string, answer: string) {
  try {
    const completion = await setup.openai.chat.completions.create({
      model: setup.model,
      messages: [
        { role: 'system', content: 'Write a short title of at most 6 words for this conversation. Reply with the title only: no quotes, no trailing punctuation, no emojis.' },
        { role: 'user', content: `User: ${question.slice(0, 500)}\n\nAssistant: ${answer.replace(/\[CARD:[\w-]+\]/g, '').slice(0, 800)}` },
      ],
      temperature: 0.3,
      max_tokens: 24,
    }, { signal: AbortSignal.timeout(10000) });
    const title = (completion.choices[0]?.message?.content ?? '')
      .split('\n')[0].replace(/^["'*#\s]+|["'*.\s]+$/g, '').slice(0, 60).trim();
    if (!title) return null;
    db.update(aiConversations).set({ title })
      .where(and(eq(aiConversations.id, conversationId), eq(aiConversations.userId, userId))).run();
    return title;
  } catch {
    return null;
  }
}

/** Abort the model call if the client goes away before the reply is sent. */
function abortOnDisconnect(raw: import('http').ServerResponse) {
  const controller = new AbortController();
  raw.on('close', () => {
    if (!raw.writableEnded) controller.abort();
  });
  return controller.signal;
}

const chatBody = z.object({
  message: z.string().min(1).max(2000),
  conversationId: z.string().optional(),
  retry: z.boolean().optional(),
});

const aiRoutes: FastifyPluginAsync = async (fastify) => {
  // POST /api/ai/chat
  fastify.post('/chat', async (request, reply) => {
    const body = chatBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    if (body.data.retry) {
      const blocked = retryBlockedReason(request.userId, body.data.conversationId);
      if (blocked) return reply.code(409).send({ error: blocked });
    }
    const setup = await prepareAgent(request.userId);
    if (!setup.ok) return reply.code(setup.code).send({ error: setup.error });

    const result = await runAgent(setup, {
      userId: request.userId,
      message: body.data.message,
      conversationId: body.data.conversationId,
      retry: body.data.retry,
      signal: abortOnDisconnect(reply.raw),
      emit: () => {},
    });
    const title = result.isNew ? await generateTitle(setup, request.userId, result.conversationId, body.data.message, result.message) : null;
    return reply.send({ ...result, ...(title ? { title } : {}), role: 'assistant' });
  });

  // POST /api/ai/chat-stream — Server-Sent Events: tool_start, tool_done, token, done, error
  fastify.post('/chat-stream', async (request, reply) => {
    const body = chatBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    if (body.data.retry) {
      const blocked = retryBlockedReason(request.userId, body.data.conversationId);
      if (blocked) return reply.code(409).send({ error: blocked });
    }
    const setup = await prepareAgent(request.userId);
    if (!setup.ok) return reply.code(setup.code).send({ error: setup.error });

    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('Connection', 'keep-alive');
    reply.raw.setHeader('X-Accel-Buffering', 'no');
    // Take full control of the reply so Fastify never tries to send a second
    // response after headers/SSE data have already been flushed.
    reply.hijack();

    const sendSSE = (event: string, data: any) => {
      if (reply.raw.destroyed || reply.raw.writableEnded) return;
      try {
        reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {}
    };

    try {
      const result = await runAgent(setup, {
        userId: request.userId,
        message: body.data.message,
        conversationId: body.data.conversationId,
        retry: body.data.retry,
        signal: abortOnDisconnect(reply.raw),
        emit: sendSSE,
      });
      sendSSE('done', result);
      // Name new chats after the reply is shown, so it doesn't hold up the answer
      if (result.isNew && !reply.raw.destroyed) {
        const title = await generateTitle(setup, request.userId, result.conversationId, body.data.message, result.message);
        if (title) sendSSE('title', { conversationId: result.conversationId, title });
      }
    } catch (err) {
      request.log.error({ err }, 'chat-stream failed');
      sendSSE('error', { message: err instanceof Error ? err.message : String(err) });
    } finally {
      try {
        if (!reply.raw.destroyed && !reply.raw.writableEnded) reply.raw.end();
      } catch {}
    }
  });

  // POST /api/ai/conversations/:id/actions/:cardId — confirm or cancel a pending change
  fastify.post('/conversations/:id/actions/:cardId', async (request, reply) => {
    const { id, cardId } = request.params as { id: string; cardId: string };
    const body = z.object({ decision: z.enum(['confirm', 'cancel']) }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Invalid input' });

    const load = () => {
      const conv = db.select().from(aiConversations)
        .where(and(eq(aiConversations.id, id), eq(aiConversations.userId, request.userId)))
        .get();
      if (!conv) return null;
      const messages = safeJsonParse<StoredMessage[]>(conv.messages, []);
      const call = messages.flatMap((m) => m.toolCalls ?? []).find((c) => c.cardId === cardId);
      return { messages, call };
    };
    const save = (messages: StoredMessage[]) =>
      db.update(aiConversations).set({ messages: JSON.stringify(messages), updatedAt: now() }).where(eq(aiConversations.id, id)).run();

    const loaded = load();
    if (!loaded?.call) return reply.code(404).send({ error: 'Not found' });
    const { messages, call } = loaded;
    if (call.result?.status !== 'needs_confirmation') {
      return reply.code(409).send({ error: 'This change was already handled.', toolCall: call });
    }
    const pending = call.result;

    if (body.data.decision === 'cancel') {
      call.result = { status: 'cancelled', action: call.name, title: pending.title, details: pending.details, message: 'Cancelled by the user. Nothing was changed.' };
      save(messages);
      return reply.send({ toolCall: call });
    }

    // Mark it running before doing anything async, so a double click can't run it twice
    call.result = { ...pending, status: 'running' };
    save(messages);

    const result = await runToolSafely(request.userId, call.name, call.args, getToolCtx(request.userId));
    const finalResult = result?.error
      ? { ...result, status: 'failed', action: call.name, title: pending.title, details: pending.details }
      : { ...result, status: 'confirmed', title: pending.title, details: pending.details };

    // Re-read in case the conversation changed while the tool ran
    const fresh = load();
    const target = fresh?.call ?? call;
    target.result = finalResult;
    save(fresh?.messages ?? messages);
    return reply.send({ toolCall: target });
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
    return reply.send({ ...conv, messages: safeJsonParse<StoredMessage[]>(conv.messages, []) });
  });

  // PATCH /api/ai/conversations/:id — rename
  fastify.patch('/conversations/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = z.object({ title: z.string().trim().min(1).max(80) }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: 'Title must be 1–80 characters' });
    const res = db.update(aiConversations).set({ title: body.data.title })
      .where(and(eq(aiConversations.id, id), eq(aiConversations.userId, request.userId))).run();
    if (res.changes === 0) return reply.code(404).send({ error: 'Not found' });
    return reply.send({ id, title: body.data.title });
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
