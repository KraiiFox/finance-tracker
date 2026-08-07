export declare function generateId(): string;
export declare function now(): string;
export declare function hashToken(token: string): string;
export declare function generateApiKey(): string;
export declare function generateWebhookSecret(): string;
export declare function signWebhookPayload(payload: string, secret: string): string;
export declare function addPeriod(date: Date, frequency: string): Date;
export declare function formatCurrency(amount: number, currency?: string, locale?: string): string;
export declare function startOfPeriod(period: string, date?: Date): Date;
export declare function endOfPeriod(period: string, date?: Date): Date;
//# sourceMappingURL=helpers.d.ts.map