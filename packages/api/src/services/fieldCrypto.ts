/**
 * Application-level encryption for sensitive database fields (AI provider API
 * key, webhook signing secrets) using AES-256-GCM.
 *
 * Stored format: enc:v1:<iv b64>:<auth tag b64>:<ciphertext b64>
 *
 * Each value is bound to its location (e.g. "settings.ai_api_key:<userId>") via
 * GCM associated data, so a ciphertext copied into another row or user will not
 * decrypt.
 *
 * Key: DATA_ENCRYPTION_KEY (required in production; generate with
 * `openssl rand -base64 48`). In development, if unset, a key is generated once
 * and stored at <DATA_DIR>/.field-key with 0600 permissions.
 *
 * Losing the key means losing these values (users would re-enter their AI key
 * and recreate webhooks); the rest of the database is unaffected.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { sqlite } from '../db/index.js';

const PREFIX = 'enc:v1:';
const HKDF_INFO = 'finance-tracker field encryption v1';

let key: Buffer | null = null;

function deriveKey(secret: string): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', secret, Buffer.alloc(0), HKDF_INFO, 32));
}

function loadOrCreateDevKey(): string {
  const dataDir = process.env.DATA_DIR ?? path.join(process.cwd(), 'data');
  const keyPath = path.join(dataDir, '.field-key');
  if (fs.existsSync(keyPath)) return fs.readFileSync(keyPath, 'utf8').trim();
  const generated = crypto.randomBytes(48).toString('base64');
  fs.writeFileSync(keyPath, generated + '\n', { mode: 0o600 });
  console.warn(
    `WARNING: DATA_ENCRYPTION_KEY is not set — generated a development key at ${keyPath}. ` +
    'Set DATA_ENCRYPTION_KEY in .env (and keep it out of the data directory) before relying on this.'
  );
  return generated;
}

/** Must be called once at startup, before any field is read or written. */
export function initFieldCrypto() {
  let secret = process.env.DATA_ENCRYPTION_KEY ?? '';
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      console.error('FATAL ERROR: DATA_ENCRYPTION_KEY is missing. Generate one with: openssl rand -base64 48');
      process.exit(1);
    }
    secret = loadOrCreateDevKey();
  }
  if (secret.length < 32) {
    console.error('FATAL ERROR: DATA_ENCRYPTION_KEY must be at least 32 characters.');
    process.exit(1);
  }
  key = deriveKey(secret);
}

function requireKey(): Buffer {
  if (!key) throw new Error('Field encryption not initialised (call initFieldCrypto at startup)');
  return key;
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptField(plaintext: string, context: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', requireKey(), iv);
  cipher.setAAD(Buffer.from(context, 'utf8'));
  const ct = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${ct.toString('base64')}`;
}

export class FieldDecryptionError extends Error {
  constructor(context: string) {
    super(`Could not decrypt ${context.split(':')[0]} — was DATA_ENCRYPTION_KEY changed?`);
    this.name = 'FieldDecryptionError';
  }
}

/** Decrypts a stored value. Legacy plaintext (not yet migrated) is returned as-is. */
export function decryptField(stored: string | null | undefined, context: string): string | null {
  if (stored === null || stored === undefined || stored === '') return null;
  if (!isEncrypted(stored)) return stored;
  const [ivB64, tagB64, ctB64] = stored.slice(PREFIX.length).split(':');
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', requireKey(), Buffer.from(ivB64, 'base64'));
    decipher.setAAD(Buffer.from(context, 'utf8'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw new FieldDecryptionError(context);
  }
}

// Context strings — one per encrypted column, bound to the owning row.
export const aiKeyContext = (userId: string) => `settings.ai_api_key:${userId}`;
export const webhookSecretContext = (webhookId: string) => `webhooks.secret:${webhookId}`;

/** Encrypts any values still stored in plaintext. Idempotent; runs at startup. */
export function encryptLegacyPlaintext() {
  let count = 0;
  const tx = sqlite.transaction(() => {
    const settingsRows = sqlite
      .prepare(`SELECT user_id, ai_api_key FROM settings WHERE ai_api_key IS NOT NULL AND ai_api_key != '' AND ai_api_key NOT LIKE '${PREFIX}%'`)
      .all() as { user_id: string; ai_api_key: string }[];
    const updSettings = sqlite.prepare('UPDATE settings SET ai_api_key = ? WHERE user_id = ?');
    for (const r of settingsRows) {
      updSettings.run(encryptField(r.ai_api_key, aiKeyContext(r.user_id)), r.user_id);
      count++;
    }

    const hookRows = sqlite
      .prepare(`SELECT id, secret FROM webhooks WHERE secret IS NOT NULL AND secret != '' AND secret NOT LIKE '${PREFIX}%'`)
      .all() as { id: string; secret: string }[];
    const updHook = sqlite.prepare('UPDATE webhooks SET secret = ? WHERE id = ?');
    for (const r of hookRows) {
      updHook.run(encryptField(r.secret, webhookSecretContext(r.id)), r.id);
      count++;
    }
  });
  tx();
  if (count > 0) console.log(`✓ Encrypted ${count} sensitive field(s) that were stored in plaintext`);
}
