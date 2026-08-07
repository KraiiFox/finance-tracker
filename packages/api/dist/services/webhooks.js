import { db } from '../db/index.js';
import { webhooks } from '../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { signWebhookPayload, now } from '../utils/helpers.js';
export async function sendWebhook(hook, event, data) {
    if (!hook.isActive)
        return false;
    const payload = JSON.stringify({
        event,
        data,
        timestamp: new Date().toISOString(),
    });
    const headers = {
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
    }
    catch (err) {
        console.error(`Webhook ${hook.id} delivery failed:`, err);
        return false;
    }
}
export async function triggerWebhooks(userId, event, data) {
    const hooks = db.select().from(webhooks)
        .where(and(eq(webhooks.userId, userId), eq(webhooks.isActive, true)))
        .all();
    const eligible = hooks.filter(h => {
        const events = JSON.parse(h.events);
        return events.includes(event) || events.includes('*');
    });
    // Fire all in parallel, don't await (best-effort delivery)
    for (const hook of eligible) {
        sendWebhook(hook, event, data).catch(() => { });
    }
}
//# sourceMappingURL=webhooks.js.map