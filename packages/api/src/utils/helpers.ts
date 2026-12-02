import { nanoid } from 'nanoid';
import crypto from 'crypto';

export function generateId(): string {
  return nanoid();
}

export function now(): string {
  return new Date().toISOString();
}

export function todayString(timezone?: string): string {
  const d = new Date();
  if (timezone) {
    try {
      const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone });
      return formatter.format(d);
    } catch {}
  }
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function generateApiKey(): string {
  return `ftk_${nanoid(32)}`;
}

export function generateWebhookSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function signWebhookPayload(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}

export function addPeriod(date: Date, frequency: string): Date {
  const d = new Date(date);
  switch (frequency) {
    case 'daily': d.setDate(d.getDate() + 1); break;
    case 'weekly': d.setDate(d.getDate() + 7); break;
    case 'biweekly': d.setDate(d.getDate() + 14); break;
    case 'monthly': d.setMonth(d.getMonth() + 1); break;
    case 'quarterly': d.setMonth(d.getMonth() + 3); break;
    case 'yearly': d.setFullYear(d.getFullYear() + 1); break;
  }
  return d;
}

export function formatCurrency(amount: number, currency = 'USD', locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
}

export function startOfPeriod(period: string, date = new Date()): Date {
  const d = new Date(date);
  switch (period) {
    case 'weekly': {
      const day = d.getDay();
      d.setDate(d.getDate() - day);
      break;
    }
    case 'monthly': d.setDate(1); break;
    case 'quarterly': {
      const q = Math.floor(d.getMonth() / 3);
      d.setMonth(q * 3, 1);
      break;
    }
    case 'yearly': d.setMonth(0, 1); break;
  }
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfPeriod(period: string, date = new Date()): Date {
  const start = startOfPeriod(period, date);
  const d = new Date(start);
  switch (period) {
    case 'weekly': d.setDate(d.getDate() + 7); break;
    case 'monthly': d.setMonth(d.getMonth() + 1); break;
    case 'quarterly': d.setMonth(d.getMonth() + 3); break;
    case 'yearly': d.setFullYear(d.getFullYear() + 1); break;
  }
  d.setMilliseconds(-1);
  return d;
}

export function safeJsonParse<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined || val === '') return fallback;
  if (typeof val === 'object') return val as T;
  if (typeof val !== 'string') return fallback;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

/**
 * Start/end dates (YYYY-MM-DD, inclusive) of the period containing `today`.
 * Works on calendar dates only, so the result never shifts a day because of
 * the server's UTC offset (unlike `startOfPeriod(...).toISOString()`).
 * Weeks start on Sunday, matching startOfPeriod.
 */
export function periodBounds(period: string, today: string = todayString()): { start: string; end: string } {
  const [y, m, d] = today.split('-').map(Number);
  const fmt = (dt: Date) => dt.toISOString().slice(0, 10);
  const utc = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm, dd));
  switch (period) {
    case 'weekly': {
      const start = utc(y, m - 1, d);
      start.setUTCDate(start.getUTCDate() - start.getUTCDay());
      const end = new Date(start);
      end.setUTCDate(end.getUTCDate() + 6);
      return { start: fmt(start), end: fmt(end) };
    }
    case 'quarterly': {
      const q = Math.floor((m - 1) / 3) * 3;
      return { start: fmt(utc(y, q, 1)), end: fmt(utc(y, q + 3, 0)) };
    }
    case 'yearly':
      return { start: `${y}-01-01`, end: `${y}-12-31` };
    case 'monthly':
    default:
      return { start: fmt(utc(y, m - 1, 1)), end: fmt(utc(y, m, 0)) };
  }
}
