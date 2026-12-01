/**
 * Turns a bank / e-wallet push notification into a transaction draft without an LLM.
 *
 * Tuned for Malaysian banks and wallets (CIMB, Maybank MAE, Touch 'n Go, Boost, DuitNow…)
 * but written around generic wording ("charged", "paid … to", "received … from"), so it
 * degrades gracefully for other senders. Anything it can't read confidently is reported
 * as low confidence so the caller can fall back to an AI provider.
 */

export interface ParsedNotification {
  kind: 'transaction';
  amount: number;
  currency: string;
  type: 'income' | 'expense';
  /** Merchant / counterparty, or null when the text doesn't name one. */
  description: string | null;
  /** YYYY-MM-DD when the notification states the date. */
  date: string | null;
  confidence: 'high' | 'low';
}

export interface IgnoredNotification {
  kind: 'ignored';
  reason: string;
}

export type NotificationParseResult = ParsedNotification | IgnoredNotification | { kind: 'unknown' };

// ── Signals ────────────────────────────────────────────────────────────────

const OTP = /\b(otp|tac|one[- ]?time (?:pin|password|code)|verification code|security code|authori[sz]ation code|do not share|never share|login|log in|sign[- ]?in)\b/i;
const FAILED = /\b(unsuccessful|failed|declined|rejected|insufficient|cancell?ed|not successful|could not be processed)\b/i;
const REQUEST = /\brequest(?:ed|s|ing)?\s+(?:for\s+)?(?:rm|myr)|\brequested\s+(?:money|payment)\b|\bpayment request\b|\bis requesting\b/i;
const PENDING = /\b(pending|processing|scheduled|will be (?:charged|debited|deducted)|due (?:on|by)|reminder|upcoming)\b/i;
// Completed money movement. "Charged", "paid" etc. in past tense.
const DONE = /\b(charged|paid|spent|debited|deducted|purchased?|withdrawn|withdrawal|sent|transferred|received|credited|refunded|deposited|reloaded|topped[- ]?up|successful(?:ly)?|approved)\b/i;
const PROMO = /\b(promo(?:tion)?|voucher|stand a chance|win\b|limited[- ]time|offer|deals?|% ?off|sale\b|enjoy|get up to|earn up to|free\b|claim|redeem|exclusive|hurry|t&c|this weekend|when you (?:pay|spend|shop|top[- ]?up|reload))\b|\bget\s+(?:rm|myr|up to)/i;

const INCOME = /\b(been paid|received|credited|refund(?:ed)?|cash ?back|deposited|incoming|transferred to you|sent you|salary|money in)\b/i;
const INCOME_FALSE_POSITIVE = /\b(received your (?:payment|order|request|bill)|we(?:'ve| have) received)\b/i;

// RM 11.90 · RM11.90 · MYR 1,250.00 · RM -5.00
const AMOUNT = /\b(?:RM|MYR)\s?-?\s?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)/gi;

// Where a merchant / counterparty phrase ends.
const STOP = String.raw`(?=\s+(?:on|via|using|with|for|ref(?:erence)?|pls|please|from your|to your|at\s+\d|is|has|was|thank|successful(?:ly)?|completed|approved)\b|\s*[.;!|](?:\s|$)|,\s|\s*\(|\s*$)`;
const AT = new RegExp(String.raw`\bat\s+(.+?)` + STOP, 'i');
const TO = new RegExp(String.raw`\b(?:paid|payment|pay|transferred|transfer|sent|spent)\b.{0,40}?\bto\s+(.+?)` + STOP, 'i');
const LABEL_TO = new RegExp(String.raw`\b(?:payment|paid|pay|transfer(?:red)?|sent|merchant)(?:\s+to)?\s*:\s*(.+?)(?=\s*[:|]|` + STOP.slice(3), 'i');
const LABEL_FROM = new RegExp(String.raw`\b(?:received\s+from|from|sender)\s*:\s*(.+?)(?=\s*[:|]|` + STOP.slice(3), 'i');
const FROM = new RegExp(String.raw`\bfrom\s+(.+?)` + STOP, 'i');
const BY = new RegExp(String.raw`\b(?:paid|sent|transferred)\s+by\s+(.+?)` + STOP, 'i');

const NOT_A_NAME = /^(?:(?:your|you|the|a|an|this|that|account|acct|card|debit|credit|wallet|ewallet|e-wallet|bank|\d{1,2}[:.]\d{2})\b|(?:rm|myr)\s?\d)/i;

// ── Helpers ────────────────────────────────────────────────────────────────

function pickAmount(text: string): number | null {
  AMOUNT.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = AMOUNT.exec(text))) {
    // Skip balances: "Bal RM20.00", "Available balance: RM 5.00"
    const before = text.slice(Math.max(0, m.index - 28), m.index).toLowerCase();
    if (/\b(bal(?:ance)?|limit|remaining)\b[^a-z]*$/.test(before)) continue;
    const n = Number(m[1].replace(/,/g, ''));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 100) / 100;
  }
  return null;
}

function pickDate(text: string): string | null {
  // Malaysian banks write day-first: 01-12-26, 01/12/2026, 1.12.26
  const m = text.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})\b/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  let year = Number(m[3]);
  if (year < 100) year += 2000;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1) return null; // e.g. 31-02
  const iso = d.toISOString().slice(0, 10);
  // Reject obviously wrong dates (card expiry, far future, ancient)
  const diffDays = (d.getTime() - Date.now()) / 86_400_000;
  if (diffDays > 2 || diffDays < -60) return null;
  return iso;
}

export function cleanMerchant(raw: string): string | null {
  let s = raw.trim();
  // "7-ELEVEN MALAYSIA SDN BHD 7-ELEVEN MALAYSIA SDN BHD" → once
  const twice = s.match(/^(.{3,}?)\s+\1$/i);
  if (twice) s = twice[1];
  s = s.replace(/^[\s:'"“”]+|[\s/\\:'"“”,*#-]+$/g, '');
  s = s.replace(/^\d{2,}[-\s*#/]+/, ''); // leading terminal / store id: "7012-KEDAI" → "KEDAI"
  s = s.replace(/[-\s*#/]+\d{5,}$/, ''); // trailing reference number
  s = s.replace(/\s+(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{5,}$/, ''); // trailing mixed ref code: "GRAB*FOOD 8X2KQ"
  const corporate = /\s*\b(?:sdn\.?\s*bhd\.?|bhd\.?|berhad|plt|ltd\.?)$/i;
  if (corporate.test(s)) s = s.replace(corporate, '').replace(/\s+(?:\(?m\)?|malaysia)$/i, '');
  // Names cut off by the bank mid-patronymic: "… DANIAL BI" (BIN/BINTI), "… A/" (A/L, A/P)
  s = s.replace(/\s+(?:b|bi|bin|bint|binti|bt|a\/?|a\/[lp])$/i, '');
  s = s.replace(/[*_]+/g, ' ').replace(/\s*\/\s*/g, ' ');
  // Hyphens: keep short brand prefixes ("7-ELEVEN", "K-MART"), split store codes ("KEDAI-ABC12")
  s = s.replace(/(\S+?)\s*-\s*(?=\S)/g, (_m, left: string) => (left.length <= 2 ? `${left}-` : `${left} `));
  s = s.replace(/\s{2,}/g, ' ').trim();
  if (!s || s.length < 2 || NOT_A_NAME.test(s) || /^\d+$/.test(s)) return null;
  return s.slice(0, 80);
}

function pickCounterparty(text: string, type: 'income' | 'expense'): string | null {
  const order = type === 'income' ? [LABEL_FROM, FROM, BY, AT] : [LABEL_TO, AT, TO];
  for (const re of order) {
    const m = text.match(re);
    if (m) {
      const name = cleanMerchant(m[1]);
      if (name) return name;
    }
  }
  return null;
}

/** Sensible label when the text names no merchant, e.g. a wallet reload. */
function genericDescription(text: string, type: 'income' | 'expense'): string | null {
  if (/\b(reload(?:ed)?|top[- ]?up|topped[- ]?up)\b/i.test(text)) return 'eWallet reload';
  if (/\b(atm|cash withdrawal|withdrawn|withdrawal)\b/i.test(text)) return 'Cash withdrawal';
  if (/\bcash ?back\b/i.test(text) && type === 'income') return 'Cashback';
  if (/\binterest\b/i.test(text) && type === 'income') return 'Interest';
  if (/\bduitnow\b/i.test(text)) return type === 'income' ? 'DuitNow received' : 'DuitNow transfer';
  return null;
}

// ── Main ───────────────────────────────────────────────────────────────────

export function parseNotification(input: string): NotificationParseResult {
  // Line breaks end a phrase (titles, labelled fields) — keep them as " | " separators
  const text = input.replace(/\s*[\r\n]+\s*/g, ' | ').replace(/[ \t]+/g, ' ').trim();
  if (!text) return { kind: 'ignored', reason: 'empty notification' };

  if (OTP.test(text)) return { kind: 'ignored', reason: 'security / OTP message' };
  if (FAILED.test(text)) return { kind: 'ignored', reason: 'failed or declined transaction' };
  if (REQUEST.test(text)) return { kind: 'ignored', reason: 'payment request, not a payment' };

  const amount = pickAmount(text);
  const done = DONE.test(text);

  if (!done && PENDING.test(text)) return { kind: 'ignored', reason: 'pending or upcoming payment' };
  if (!done && PROMO.test(text)) return { kind: 'ignored', reason: 'promotion' };
  if (amount === null) {
    // No RM amount: either not a transaction, or a format we don't know (other currency…)
    return done ? { kind: 'unknown' } : { kind: 'ignored', reason: 'no transaction amount found' };
  }
  if (!done) {
    // "Your balance is RM 20" and similar
    if (/\bbal(?:ance)?\b/i.test(text)) return { kind: 'ignored', reason: 'balance update' };
    return { kind: 'unknown' };
  }

  const type: 'income' | 'expense' =
    INCOME.test(text) && !INCOME_FALSE_POSITIVE.test(text) ? 'income' : 'expense';
  const counterparty = pickCounterparty(text, type);
  const description = counterparty ?? genericDescription(text, type);

  return {
    kind: 'transaction',
    amount,
    currency: 'MYR',
    type,
    description,
    date: pickDate(text),
    confidence: description ? 'high' : 'low',
  };
}

/** "CIMB: RM 9.50 was charged…" → "CIMB". Used for fallback descriptions. */
export function senderPrefix(text: string): string | null {
  const m = text.trim().match(/^([A-Za-z][A-Za-z0-9 '&]{1,20}?)\s*:/);
  return m ? m[1].trim() : null;
}
