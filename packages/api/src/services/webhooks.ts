import { db } from '../db/index.js';
import { webhooks } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { signWebhookPayload, now, safeJsonParse } from '../utils/helpers.js';
import { guardedPost, userMayReachPrivate } from './outbound.js';
import { decryptField, webhookSecretContext } from './fieldCrypto.js';

type WebhookEvent = 'transaction.created' | 'transaction.updated' | 'transaction.deleted' | 'bill.created' | 'bill.updated' | 'bill.deleted' | 'bill.paid' | 'rule.matched' | 'webhook.test';

export async function sendWebhook(
  hook: { id: string; userId: string; url: string; secret?: string | null; isActive: boolean | number },
  event: WebhookEvent,
  data: unknown
): Promise<boolean> {
  if (!hook.isActive) return false;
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

  try {
    const secret = decryptField(hook.secret, webhookSecretContext(hook.id));
    if (secret) {
      headers['X-Finance-Tracker-Signature'] = `sha256=${signWebhookPayload(payload, secret)}`;
    }

    // Connect-time SSRF guard: blocks metadata/link-local always, private/local
    // networks unless the hook owner is an admin. Redirects are not followed.
    const status = await guardedPost(hook.url, headers, payload, {
      allowPrivate: userMayReachPrivate(hook.userId),
      timeoutMs: 10000,
    });

    db.update(webhooks).set({ lastTriggeredAt: now() }).where(eq(webhooks.id, hook.id)).run();
    return status >= 200 && status < 300;
  } catch (err) {
    console.error(`Webhook ${hook.id} delivery failed:`, err instanceof Error ? err.message : err);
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
