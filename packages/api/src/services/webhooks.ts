import { db } from '../db/index.js';
import { webhooks } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { signWebhookPayload, now, safeJsonParse } from '../utils/helpers.js';

type WebhookEvent = 'transaction.created' | 'transaction.updated' | 'transaction.deleted' | 'bill.created' | 'bill.updated' | 'bill.deleted' | 'bill.paid' | 'rule.matched' | 'webhook.test';

function isAllowedWebhookUrl(targetUrl: string): boolean {
  try {
    const u = new URL(targetUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;

    // Disallow cloud metadata endpoints & local credentials services
    const host = u.hostname.toLowerCase();
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata.internal' ||
      host.endsWith('.metadata.google.internal') ||
      host === 'instance-data'
    ) {
      return false;
    }

    return true;
  } catch {
    return false;
  }
}

export async function sendWebhook(
  hook: { id: string; url: string; secret?: string | null; isActive: boolean | number },
  event: WebhookEvent,
  data: unknown
): Promise<boolean> {
  if (!hook.isActive) return false;
  if (!isAllowedWebhookUrl(hook.url)) {
    console.warn(`Webhook ${hook.id} blocked: forbidden destination (${hook.url})`);
    return false;
  }

  const payload = JSON.stringify({
    event,
    data,
    timestamp: new Date().toISOString(),
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Finance-Tracker-Event': event,
    'User-Agent': 'FinanceTracker-Webhook/1.0',
  };

  if (hook.secret) {
    headers['X-Finance-Tracker-Signature'] = `sha256=${signWebhookPayload(payload, hook.secret)}`;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(hook.url, {
      method: 'POST',
      headers,
      body: payload,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    db.update(webhooks).set({ lastTriggeredAt: now() }).where(eq(webhooks.id, hook.id)).run();
    return response.ok;
  } catch (err) {
    console.error(`Webhook ${hook.id} delivery failed:`, err);
    return false;
  }
}

export async function triggerWebhooks(userId: string, event: WebhookEvent, data: unknown) {
  const hooks = db.select().from(webhooks)
    .where(and(eq(webhooks.userId, userId), eq(webhooks.isActive, true)))
    .all();

  const eligible = hooks.filter(h => {
    const events = safeJsonParse<string[]>(h.events, []);
    return events.includes(event) || events.includes('*');
  });

  // Fire all in parallel, don't await (best-effort delivery)
  for (const hook of eligible) {
    sendWebhook(hook, event, data).catch(() => {});
  }
}
