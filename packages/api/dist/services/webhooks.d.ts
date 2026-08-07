type WebhookEvent = 'transaction.created' | 'transaction.updated' | 'transaction.deleted' | 'bill.created' | 'bill.paid' | 'webhook.test';
export declare function sendWebhook(hook: {
    id: string;
    url: string;
    secret?: string | null;
    isActive: boolean | number;
}, event: WebhookEvent, data: unknown): Promise<boolean>;
export declare function triggerWebhooks(userId: string, event: WebhookEvent, data: unknown): Promise<void>;
export {};
//# sourceMappingURL=webhooks.d.ts.map