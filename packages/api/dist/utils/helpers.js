import { nanoid } from 'nanoid';
import crypto from 'crypto';
export function generateId() {
    return nanoid();
}
export function now() {
    return new Date().toISOString();
}
export function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}
export function generateApiKey() {
    return `ftk_${nanoid(32)}`;
}
export function generateWebhookSecret() {
    return crypto.randomBytes(32).toString('hex');
}
export function signWebhookPayload(payload, secret) {
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
}
export function addPeriod(date, frequency) {
    const d = new Date(date);
    switch (frequency) {
        case 'daily':
            d.setDate(d.getDate() + 1);
            break;
        case 'weekly':
            d.setDate(d.getDate() + 7);
            break;
        case 'biweekly':
            d.setDate(d.getDate() + 14);
            break;
        case 'monthly':
            d.setMonth(d.getMonth() + 1);
            break;
        case 'quarterly':
            d.setMonth(d.getMonth() + 3);
            break;
        case 'yearly':
            d.setFullYear(d.getFullYear() + 1);
            break;
    }
    return d;
}
export function formatCurrency(amount, currency = 'USD', locale = 'en-US') {
    return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
}
export function startOfPeriod(period, date = new Date()) {
    const d = new Date(date);
    switch (period) {
        case 'weekly': {
            const day = d.getDay();
            d.setDate(d.getDate() - day);
            break;
        }
        case 'monthly':
            d.setDate(1);
            break;
        case 'quarterly': {
            const q = Math.floor(d.getMonth() / 3);
            d.setMonth(q * 3, 1);
            break;
        }
        case 'yearly':
            d.setMonth(0, 1);
            break;
    }
    d.setHours(0, 0, 0, 0);
    return d;
}
export function endOfPeriod(period, date = new Date()) {
    const start = startOfPeriod(period, date);
    const d = new Date(start);
    switch (period) {
        case 'weekly':
            d.setDate(d.getDate() + 7);
            break;
        case 'monthly':
            d.setMonth(d.getMonth() + 1);
            break;
        case 'quarterly':
            d.setMonth(d.getMonth() + 3);
            break;
        case 'yearly':
            d.setFullYear(d.getFullYear() + 1);
            break;
    }
    d.setMilliseconds(-1);
    return d;
}
//# sourceMappingURL=helpers.js.map