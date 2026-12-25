import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  email: text('email'),
  displayName: text('display_name').notNull().default('User'),
  role: text('role', { enum: ['admin', 'user'] }).notNull().default('user'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const refreshTokens = sqliteTable('refresh_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

export const apiKeys = sqliteTable('api_keys', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  keyHash: text('key_hash').notNull(),
  lastUsedAt: text('last_used_at'),
  createdAt: text('created_at').notNull(),
});

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon').notNull().default('circle'),
  color: text('color').notNull().default('#6366F1'),
  type: text('type', { enum: ['expense', 'income', 'both'] }).notNull().default('expense'),
  createdAt: text('created_at').notNull(),
});

export const paymentMethods = sqliteTable('payment_methods', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  icon: text('icon').notNull().default('credit-card'),
  color: text('color').notNull().default('#6366F1'),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});

export const transactions = sqliteTable('transactions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
  paymentMethodId: text('payment_method_id').references(() => paymentMethods.id, { onDelete: 'set null' }),
  type: text('type', { enum: ['income', 'expense'] }).notNull(),
  amount: real('amount').notNull(),
  currency: text('currency').notNull().default('USD'),
  description: text('description').notNull(),
  notes: text('notes'),
  importRef: text('import_ref'),
  locationName: text('location_name'),
  locationAddress: text('location_address'),
  latitude: real('latitude'),
  longitude: real('longitude'),
  app: text('app'), // app that sent the notification, e.g. a bank or e-wallet app
  date: text('date').notNull(),
  tags: text('tags').notNull().default('[]'), // JSON array
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const recurringBills = sqliteTable('recurring_bills', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
  paymentMethodId: text('payment_method_id').references(() => paymentMethods.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  amount: real('amount').notNull(),
  currency: text('currency').notNull().default('USD'),
  frequency: text('frequency', { enum: ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'] }).notNull(),
  nextDueDate: text('next_due_date').notNull(),
  lastPaidDate: text('last_paid_date'),
  notes: text('notes'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  autoLog: integer('auto_log', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const budgets = sqliteTable('budgets', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  categoryId: text('category_id').references(() => categories.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  amount: real('amount').notNull(),
  period: text('period', { enum: ['weekly', 'monthly', 'quarterly', 'yearly'] }).notNull().default('monthly'),
  startDate: text('start_date').notNull(),
  endDate: text('end_date'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const webhooks = sqliteTable('webhooks', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  url: text('url').notNull(),
  events: text('events').notNull().default('[]'), // JSON array of event types
  secret: text('secret'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  lastTriggeredAt: text('last_triggered_at'),
  createdAt: text('created_at').notNull(),
});

export const settings = sqliteTable('settings', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  currency: text('currency').notNull().default('USD'),
  locale: text('locale').notNull().default('en-US'),
  theme: text('theme', { enum: ['dark', 'light'] }).notNull().default('dark'),
  aiProvider: text('ai_provider'),
  aiEndpoint: text('ai_endpoint'),
  aiModel: text('ai_model'),
  aiApiKey: text('ai_api_key'),
  timezone: text('timezone').notNull().default('UTC'),
  firstDayOfWeek: integer('first_day_of_week').notNull().default(1),
  notificationsEnabled: integer('notifications_enabled', { mode: 'boolean' }).notNull().default(true),
  updatedAt: text('updated_at').notNull(),
});

export const aiConversations = sqliteTable('ai_conversations', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  messages: text('messages').notNull().default('[]'), // JSON array
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const automationRules = sqliteTable('automation_rules', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  matchKeyword: text('match_keyword').notNull(),
  categoryId: text('category_id').references(() => categories.id, { onDelete: 'set null' }),
  autoTags: text('auto_tags').notNull().default('[]'), // JSON array (legacy)
  matchMode: text('match_mode').notNull().default('all'),
  conditions: text('conditions').notNull().default('[]'), // JSON Condition[]
  actions: text('actions').notNull().default('[]'),       // JSON Action[]
  priority: integer('priority').notNull().default(100),
  overwrite: integer('overwrite', { mode: 'boolean' }).notNull().default(false),
  stopProcessing: integer('stop_processing', { mode: 'boolean' }).notNull().default(false),
  matchCount: integer('match_count').notNull().default(0),
  lastMatchedAt: text('last_matched_at'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').notNull(),
});

/** Employment income for tax: one row per payslip or EA form, amounts in RM */
export const taxIncome = sqliteTable('tax_income', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  year: integer('year').notNull(),
  month: integer('month'), // 1-12 for payslips, null for EA forms
  employer: text('employer').notNull(),
  source: text('source', { enum: ['payslip', 'ea_form', 'other'] }).notNull(),
  gross: real('gross').notNull(),
  epf: real('epf').notNull().default(0),
  socso: real('socso').notNull().default(0),
  pcb: real('pcb').notNull().default(0),
  zakat: real('zakat').notNull().default(0),
  notes: text('notes'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Tax relief claims, amounts in RM. Eligibility is worked out from the answers, never stored. */
export const taxClaims = sqliteTable('tax_claims', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  year: integer('year').notNull(),
  reliefId: text('relief_id').notNull(),
  transactionId: text('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  description: text('description').notNull(),
  amount: real('amount').notNull(),
  date: text('date'),
  answers: text('answers').notNull().default('{}'), // JSON { conditionId: 'yes' | 'no' }
  dismissed: integer('dismissed', { mode: 'boolean' }).notNull().default(false), // "not a tax item"
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Files kept as proof, stored under DATA_DIR/receipts */
export const receipts = sqliteTable('receipts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  transactionId: text('transaction_id').references(() => transactions.id, { onDelete: 'set null' }),
  claimId: text('claim_id').references(() => taxClaims.id, { onDelete: 'set null' }),
  incomeId: text('income_id').references(() => taxIncome.id, { onDelete: 'set null' }),
  name: text('name').notNull(),
  mime: text('mime').notNull(),
  size: integer('size').notNull(),
  createdAt: text('created_at').notNull(),
});
