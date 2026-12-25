import { sqlite } from './index.js';

export function runMigrations() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      email TEXT,
      display_name TEXT NOT NULL DEFAULT 'User',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      key_hash TEXT NOT NULL,
      last_used_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'circle',
      color TEXT NOT NULL DEFAULT '#6366F1',
      type TEXT NOT NULL DEFAULT 'expense' CHECK(type IN ('expense','income','both')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'credit-card',
      color TEXT NOT NULL DEFAULT '#6366F1',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      payment_method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL,
      type TEXT NOT NULL CHECK(type IN ('income','expense')),
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      description TEXT NOT NULL,
      notes TEXT,
      date TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recurring_bills (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      payment_method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      frequency TEXT NOT NULL CHECK(frequency IN ('daily','weekly','biweekly','monthly','quarterly','yearly')),
      next_due_date TEXT NOT NULL,
      last_paid_date TEXT,
      notes TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      auto_log INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category_id TEXT REFERENCES categories(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      amount REAL NOT NULL,
      period TEXT NOT NULL DEFAULT 'monthly' CHECK(period IN ('weekly','monthly','quarterly','yearly')),
      start_date TEXT NOT NULL,
      end_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS webhooks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      events TEXT NOT NULL DEFAULT '[]',
      secret TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      last_triggered_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      currency TEXT NOT NULL DEFAULT 'USD',
      locale TEXT NOT NULL DEFAULT 'en-US',
      theme TEXT NOT NULL DEFAULT 'dark',
      ai_provider TEXT,
      ai_endpoint TEXT,
      ai_model TEXT,
      ai_api_key TEXT,
      timezone TEXT NOT NULL DEFAULT 'UTC',
      first_day_of_week INTEGER NOT NULL DEFAULT 1,
      notifications_enabled INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      messages TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS automation_rules (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      match_keyword TEXT NOT NULL,
      category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
      auto_tags TEXT NOT NULL DEFAULT '[]',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_transactions_user_date ON transactions(user_id, date);
    CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id);
    CREATE INDEX IF NOT EXISTS idx_payment_methods_user ON payment_methods(user_id);
    CREATE INDEX IF NOT EXISTS idx_bills_user ON recurring_bills(user_id);
    CREATE INDEX IF NOT EXISTS idx_budgets_user ON budgets(user_id);
    CREATE INDEX IF NOT EXISTS idx_automation_rules_user ON automation_rules(user_id);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_hash ON refresh_tokens(token_hash);
    CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
  `);

  // ---- Idempotent column additions (SQLite lacks ADD COLUMN IF NOT EXISTS) ----
  const userCols = (sqlite.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!userCols.includes('role')) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`);
  }
  if (!userCols.includes('is_active')) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1`);
  }

  const txCols = (sqlite.prepare('PRAGMA table_info(transactions)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!txCols.includes('payment_method_id')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL`);
  }
  if (!txCols.includes('import_ref')) {
    sqlite.exec(`ALTER TABLE transactions ADD COLUMN import_ref TEXT`);
  }
  if (!txCols.includes('location_name')) sqlite.exec(`ALTER TABLE transactions ADD COLUMN location_name TEXT`);
  if (!txCols.includes('location_address')) sqlite.exec(`ALTER TABLE transactions ADD COLUMN location_address TEXT`);
  if (!txCols.includes('latitude')) sqlite.exec(`ALTER TABLE transactions ADD COLUMN latitude REAL`);
  if (!txCols.includes('longitude')) sqlite.exec(`ALTER TABLE transactions ADD COLUMN longitude REAL`);
  if (!txCols.includes('app')) sqlite.exec(`ALTER TABLE transactions ADD COLUMN app TEXT`);
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_transactions_import_ref ON transactions(user_id, import_ref)`);

  const billCols = (sqlite.prepare('PRAGMA table_info(recurring_bills)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!billCols.includes('payment_method_id')) {
    sqlite.exec(`ALTER TABLE recurring_bills ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id) ON DELETE SET NULL`);
  }

  // Automation rules v2: conditions/actions engine
  const ruleCols = (sqlite.prepare('PRAGMA table_info(automation_rules)').all() as Array<{ name: string }>).map((c) => c.name);
  const addRuleCol = (name: string, ddl: string) => { if (!ruleCols.includes(name)) sqlite.exec(`ALTER TABLE automation_rules ADD COLUMN ${ddl}`); };
  addRuleCol('match_mode', `match_mode TEXT NOT NULL DEFAULT 'all'`);
  addRuleCol('conditions', `conditions TEXT NOT NULL DEFAULT '[]'`);
  addRuleCol('actions', `actions TEXT NOT NULL DEFAULT '[]'`);
  addRuleCol('priority', `priority INTEGER NOT NULL DEFAULT 100`);
  addRuleCol('overwrite', `overwrite INTEGER NOT NULL DEFAULT 0`);
  addRuleCol('stop_processing', `stop_processing INTEGER NOT NULL DEFAULT 0`);
  addRuleCol('match_count', `match_count INTEGER NOT NULL DEFAULT 0`);
  addRuleCol('last_matched_at', `last_matched_at TEXT`);
  // Convert legacy keyword rules into conditions/actions once
  sqlite.exec(`
    UPDATE automation_rules
    SET conditions = json_array(json_object('field', 'description', 'operator', 'contains', 'value', match_keyword))
    WHERE (conditions IS NULL OR conditions = '[]') AND coalesce(match_keyword, '') <> '';
    UPDATE automation_rules
    SET actions = (
      SELECT json_group_array(json(a)) FROM (
        SELECT json_object('type', 'set_category', 'value', category_id) AS a WHERE category_id IS NOT NULL
        UNION ALL
        SELECT json_object('type', 'add_tags', 'values', json(auto_tags)) WHERE json_array_length(auto_tags) > 0
      )
    )
    WHERE (actions IS NULL OR actions = '[]');
  `);

  // Malaysian tax: income records, relief claims and stored receipts
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS tax_income (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      month INTEGER,
      employer TEXT NOT NULL,
      source TEXT NOT NULL CHECK(source IN ('payslip','ea_form','other')),
      gross REAL NOT NULL,
      epf REAL NOT NULL DEFAULT 0,
      socso REAL NOT NULL DEFAULT 0,
      pcb REAL NOT NULL DEFAULT 0,
      zakat REAL NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS tax_claims (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      relief_id TEXT NOT NULL,
      transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      description TEXT NOT NULL,
      amount REAL NOT NULL,
      date TEXT,
      answers TEXT NOT NULL DEFAULT '{}',
      dismissed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS receipts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
      claim_id TEXT REFERENCES tax_claims(id) ON DELETE SET NULL,
      income_id TEXT REFERENCES tax_income(id) ON DELETE SET NULL,
      name TEXT NOT NULL,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_tax_income_user ON tax_income(user_id, year);
    CREATE INDEX IF NOT EXISTS idx_tax_claims_user ON tax_claims(user_id, year);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_tax_claims_tx ON tax_claims(transaction_id) WHERE transaction_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_receipts_user ON receipts(user_id);
    CREATE INDEX IF NOT EXISTS idx_receipts_tx ON receipts(transaction_id);
    CREATE INDEX IF NOT EXISTS idx_receipts_claim ON receipts(claim_id);
  `);

  // Global (non-per-user) settings — e.g. allow_registration
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
    INSERT OR IGNORE INTO app_settings (key, value) VALUES ('allow_registration', 'true');
  `);

  // Backfill: ensure at least one admin exists (promote the oldest account)
  sqlite.exec(`
    UPDATE users SET role = 'admin'
    WHERE id = (SELECT id FROM users ORDER BY created_at ASC LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM users WHERE role = 'admin');
  `);

  console.log('✓ Database migrations complete');
}
