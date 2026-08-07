import cron from 'node-cron';
import { db } from '../db/index.js';
import { recurringBills, transactions } from '../db/schema.js';
import { eq, and, lte } from 'drizzle-orm';
import { generateId, now, addPeriod } from '../utils/helpers.js';
export function startScheduler() {
    // Check recurring bills every hour
    cron.schedule('0 * * * *', () => {
        console.log('[Scheduler] Checking auto-log recurring bills...');
        const today = new Date().toISOString().slice(0, 10);
        const dueBills = db.select().from(recurringBills)
            .where(and(eq(recurringBills.isActive, true), eq(recurringBills.autoLog, true), lte(recurringBills.nextDueDate, today)))
            .all();
        for (const bill of dueBills) {
            try {
                // Create transaction
                const txId = generateId();
                const ts = now();
                db.insert(transactions).values({
                    id: txId,
                    userId: bill.userId,
                    categoryId: bill.categoryId,
                    type: 'expense',
                    amount: bill.amount,
                    currency: bill.currency,
                    description: `${bill.name} (auto-logged)`,
                    date: today,
                    tags: JSON.stringify(['recurring', 'auto-logged']),
                    createdAt: ts,
                    updatedAt: ts,
                }).run();
                // Advance next due date
                const nextDue = addPeriod(new Date(bill.nextDueDate), bill.frequency);
                db.update(recurringBills).set({
                    nextDueDate: nextDue.toISOString().slice(0, 10),
                    lastPaidDate: today,
                    updatedAt: now(),
                }).where(eq(recurringBills.id, bill.id)).run();
                console.log(`[Scheduler] Auto-logged bill: ${bill.name}`);
            }
            catch (err) {
                console.error(`[Scheduler] Failed to auto-log bill ${bill.id}:`, err);
            }
        }
    });
    console.log('✓ Scheduler started');
}
//# sourceMappingURL=scheduler.js.map