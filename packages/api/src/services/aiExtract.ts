/**
 * Turn free text, a receipt photo or a statement into draft transactions using
 * the user's own AI provider. Nothing is saved here: callers show the drafts
 * for review first.
 */
import OpenAI from 'openai';
import { db } from '../db/index.js';
import { settings, categories, paymentMethods } from '../db/schema.js';
import { eq } from 'drizzle-orm';
import { todayString } from '../utils/helpers.js';
import { getUserCurrency } from './currency.js';
import { guardedAgent, userMayReachPrivate } from './outbound.js';
import { decryptField, aiKeyContext, FieldDecryptionError } from './fieldCrypto.js';

export type AiClient =
  | { ok: true; client: OpenAI; model: string; timezone: string }
  | { ok: false; code: number; error: string };

/** The user's configured AI provider, behind the same SSRF guard as the assistant. */
export function getAiClient(userId: string, timeoutMs = 60_000): AiClient {
  const s = db.select().from(settings).where(eq(settings.userId, userId)).get();
  if (!s?.aiApiKey || !s.aiEndpoint || !s.aiModel) {
    return { ok: false, code: 400, error: 'AI is not configured. Set up your AI provider in Settings.' };
  }
  let apiKey: string;
  try {
    apiKey = decryptField(s.aiApiKey, aiKeyContext(userId))!;
  } catch (err) {
    if (err instanceof FieldDecryptionError) {
      return { ok: false, code: 500, error: 'Your saved AI API key could not be decrypted. Please re-enter it in Settings.' };
    }
    throw err;
  }
  const client = new OpenAI({
    apiKey,
    baseURL: s.aiEndpoint,
    httpAgent: guardedAgent(s.aiEndpoint, userMayReachPrivate(userId)),
    timeout: timeoutMs,
    maxRetries: 1,
  });
  return { ok: true, client, model: s.aiModel, timezone: s.timezone || 'UTC' };
}

export interface DraftTransaction {
  date: string;
  type: 'income' | 'expense';
  amount: number;
  currency: string;
  description: string;
  notes: string | null;
  tags: string[];
  categoryId: string | null;
  categoryName: string | null;
  paymentMethodId: string | null;
  paymentMethodName: string | null;
}

export type ExtractInput =
  /** A short note typed by the user about one transaction, e.g. "lunch 12.50 grab" */
  | { mode: 'note'; text: string }
  /** Text from a receipt, statement or export: may hold many transactions */
  | { mode: 'document'; text: string; sourceName?: string }
  /** A photo or screenshot of a receipt or statement */
  | { mode: 'image'; mime: string; base64: string };

export type ExtractResult =
  | { ok: true; transactions: DraftTransaction[]; currency: string }
  | { ok: false; code: number; error: string };

const MAX_DOCUMENT_CHARS = 40_000;

function buildPrompt(mode: ExtractInput['mode'], today: string, currency: string, cats: { name: string; type: string }[], pms: { name: string }[]) {
  const lines = [
    'You extract financial transactions and reply with ONLY a JSON object, no code fences, no commentary:',
    '{"transactions": [{"date": "YYYY-MM-DD", "type": "expense" | "income", "amount": number, "currency": "ISO code", "description": string, "categoryName": string | null, "paymentMethodName": string | null, "notes": string | null}]}',
    '',
    `Today is ${today}. Resolve relative dates ("yesterday", "last Friday") from today. If a document shows dates without a year, use the most recent past date.`,
    `The user's main currency is ${currency}. "RM" means MYR, "$" means USD unless the text says otherwise. Use ${currency} when no currency is shown.`,
    'amount: a plain positive number. type: "income" for money received, otherwise "expense".',
    'description: the merchant, payee or what it was for, 1-6 words, Title Case. Never include amounts, dates, card numbers or reference IDs.',
    `categoryName: the best match from this list, or null if none fits: ${cats.map((c) => `${c.name} (${c.type})`).join(', ') || '(no categories)'}.`,
    `paymentMethodName: only if clearly stated, from this list, else null: ${pms.map((p) => p.name).join(', ') || '(none)'}.`,
    'notes: a short useful detail (e.g. items bought), or null.',
    '',
  ];
  if (mode === 'note') {
    lines.push(
      'The input is a quick note the user typed about ONE transaction. Return exactly one transaction.',
      'Words like "grab", "cash" or a card name may be the payment method if they match the list; otherwise treat them as the merchant.',
    );
  } else {
    lines.push(
      'The input is a receipt, invoice, bank or e-wallet statement, or a list.',
      'A receipt or invoice is ONE transaction: use the final total actually paid (after tax, discounts and tips), not the line items. Mention the main items in notes.',
      'A statement holds many transactions: return every completed one, in order.',
      'Skip opening/closing balances, running balances, subtotals, pending, failed, reversed or declined entries, and anything that is not money moving.',
      'If there are no transactions, return {"transactions": []}.',
    );
  }
  return lines.join('\n');
}

function parseAmount(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

/** Ask the user's AI model for draft transactions. */
export async function extractTransactions(userId: string, input: ExtractInput): Promise<ExtractResult> {
  const ai = getAiClient(userId, input.mode === 'note' ? 30_000 : 120_000);
  if (!ai.ok) return ai;

  const currency = await getUserCurrency(userId);
  const today = todayString(ai.timezone);
  const cats = db.select({ id: categories.id, name: categories.name, type: categories.type }).from(categories).where(eq(categories.userId, userId)).all();
  const pms = db.select({ id: paymentMethods.id, name: paymentMethods.name }).from(paymentMethods).where(eq(paymentMethods.userId, userId)).all();

  let userContent: OpenAI.ChatCompletionUserMessageParam['content'];
  if (input.mode === 'image') {
    userContent = [
      { type: 'text', text: 'Extract the transactions from this image.' },
      { type: 'image_url', image_url: { url: `data:${input.mime};base64,${input.base64}` } },
    ];
  } else {
    const text = input.text.slice(0, MAX_DOCUMENT_CHARS);
    userContent = input.mode === 'note'
      ? `Note: ${text}`
      : `${input.sourceName ? `File: ${input.sourceName}\n` : ''}Content:\n${text}`;
  }

  let raw = '';
  try {
    const res = await ai.client.chat.completions.create({
      model: ai.model,
      temperature: 0,
      max_tokens: input.mode === 'note' ? 400 : 6000,
      messages: [
        { role: 'system', content: buildPrompt(input.mode, today, currency, cats, pms) },
        { role: 'user', content: userContent },
      ],
    });
    raw = res.choices[0]?.message?.content ?? '';
  } catch (err) {
    if (input.mode === 'image' && err instanceof OpenAI.APIError && err.status && err.status >= 400 && err.status < 500) {
      return { ok: false, code: 422, error: 'Your AI model could not read this image. Use a model that supports images, or upload a PDF or paste the text instead.' };
    }
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, code: 502, error: `The AI provider failed: ${msg}` };
  }

  const json = raw.match(/\{[\s\S]*\}/)?.[0];
  let parsed: any;
  try { parsed = json ? JSON.parse(json) : null; } catch { parsed = null; }
  const list: any[] = Array.isArray(parsed?.transactions) ? parsed.transactions : Array.isArray(parsed) ? parsed : [];
  if (!parsed) return { ok: false, code: 502, error: 'The AI reply could not be read. Try again, or try a different model.' };

  const findCat = (name: unknown) => {
    if (typeof name !== 'string' || !name.trim()) return null;
    const n = name.trim().toLowerCase();
    return cats.find((c) => c.name.toLowerCase() === n) ?? null;
  };
  const findPm = (name: unknown) => {
    if (typeof name !== 'string' || !name.trim()) return null;
    const n = name.trim().toLowerCase();
    return pms.find((p) => p.name.toLowerCase() === n) ?? null;
  };

  const drafts: DraftTransaction[] = [];
  for (const t of list.slice(0, 500)) {
    const amount = parseAmount(t?.amount);
    const description = typeof t?.description === 'string' ? t.description.trim().slice(0, 120) : '';
    if (amount <= 0 || !description) continue;
    const date = typeof t?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date) ? t.date : today;
    const cur = typeof t?.currency === 'string' && /^[A-Za-z]{3}$/.test(t.currency) ? t.currency.toUpperCase() : currency;
    const cat = findCat(t?.categoryName);
    const pm = findPm(t?.paymentMethodName);
    drafts.push({
      date,
      type: t?.type === 'income' ? 'income' : 'expense',
      amount,
      currency: cur,
      description,
      notes: typeof t?.notes === 'string' && t.notes.trim() ? t.notes.trim().slice(0, 500) : null,
      tags: [],
      categoryId: cat?.id ?? null,
      categoryName: cat?.name ?? null,
      paymentMethodId: pm?.id ?? null,
      paymentMethodName: pm?.name ?? null,
    });
  }
  return { ok: true, transactions: input.mode === 'note' ? drafts.slice(0, 1) : drafts, currency };
}

/** Text from a PDF (statements, e-receipts). Scanned PDFs have no text and return ''. */
export async function pdfToText(data: Buffer, maxPages = 30): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false, useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = '';
    const lines: string[] = [];
    for (const item of content.items as Array<{ str?: string; hasEOL?: boolean }>) {
      line += item.str ?? '';
      if (item.hasEOL) { lines.push(line); line = ''; } else line += ' ';
    }
    if (line.trim()) lines.push(line);
    pages.push(lines.map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n'));
  }
  await doc.destroy();
  return pages.join('\n\n').trim();
}
