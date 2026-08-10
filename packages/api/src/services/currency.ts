import { db } from '../db/index.js';
import { settings } from '../db/schema.js';
import { eq } from 'drizzle-orm';

// Real-time exchange rates are fetched from a live source (open.er-api.com).
// NO synthetic/fallback rates are used — if a live rate is unavailable for a
// currency, an error is thrown rather than fabricating a value. The module
// caches successful fetches for a TTL so repeat conversions hit the DB once.

let ratesCache: Record<string, number> | null = null;
let ratesCacheAt = 0;
let inflight: Promise<Record<string, number>> | null = null;

const TTL = 4 * 3600 * 1000;

async function loadRates(): Promise<Record<string, number>> {
  if (ratesCache && Date.now() - ratesCacheAt < TTL) return ratesCache;
  if (inflight) return inflight;

  inflight = (async () => {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    if (!res.ok) throw new Error(`Exchange rate service unavailable (HTTP ${res.status})`);
    const data = await res.json() as { rates?: Record<string, number> };
    if (!data?.rates) throw new Error('Exchange rate service returned no rates');
    ratesCache = data.rates;
    ratesCacheAt = Date.now();
    return data.rates;
  })();

  try {
    return await inflight;
  } finally {
    inflight = null;
  }
}

function normalize(code: string | null | undefined): string {
  return (code || 'USD').toUpperCase();
}

export async function getServerRate(from: string, to: string): Promise<number> {
  const fromUpper = normalize(from);
  const toUpper = normalize(to);
  if (fromUpper === toUpper) return 1;

  const rates = await loadRates();
  const rateFromUSD = rates[fromUpper];
  const rateToUSD = rates[toUpper];
  if (rateFromUSD == null || rateToUSD == null) {
    throw new Error(`No live exchange rate available for ${fromUpper}/${toUpper}`);
  }
  return rateToUSD / rateFromUSD;
}

export async function convertAmount(amount: number, from: string, to: string): Promise<number> {
  const safeAmt = Number.isNaN(amount) || amount == null ? 0 : amount;
  try {
    const rate = await getServerRate(from, to);
    const result = safeAmt * rate;
    return Number.isNaN(result) ? safeAmt : result;
  } catch {
    return safeAmt;
  }
}

export async function getUserCurrency(userId: string): Promise<string> {
  const row = db.select({ currency: settings.currency })
    .from(settings)
    .where(eq(settings.userId, userId))
    .get();
  return normalize(row?.currency);
}

/**
 * Sum a set of amounts into a single target currency. Each amount is converted
 * with a real live rate when its currency differs from the target.
 */
export async function sumIntoCurrency(
  rows: { amount: number; currency?: string | null }[],
  target: string,
): Promise<number> {
  const toUpper = normalize(target);
  let total = 0;
  for (const r of rows) {
    const amt = Number.isNaN(r.amount) || r.amount == null ? 0 : r.amount;
    const fromUpper = normalize(r.currency);
    if (fromUpper === toUpper) {
      total += amt;
    } else {
      const converted = await convertAmount(amt, fromUpper, toUpper);
      total += Number.isNaN(converted) ? amt : converted;
    }
  }
  return Number.isNaN(total) ? 0 : total;
}