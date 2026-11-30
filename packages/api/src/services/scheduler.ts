import { applyRulesForNewTransaction } from './automation.js';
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
      .where(and(
        eq(recurringBills.isActive, true),
        eq(recurringBills.autoLog, true),
        lte(recurringBills.nextDueDate, today),
      ))
      .all();

    for (const bill of dueBills) {
      try {
        // Create transaction
        const txId = generateId();
        const ts = now();
        const auto = applyRulesForNewTransaction(bill.userId, {
          description: `${bill.name} (auto-logged)`, amount: bill.amount, type: 'expense', currency: bill.currency,
          categoryId: bill.categoryId, paymentMethodId: bill.paymentMethodId ?? null,
          tags: ['recurring', 'auto-logged'], date: today,
        }, { category: !!bill.categoryId, paymentMethod: !!bill.paymentMethodId });
        db.insert(transactions).values({
          id: txId,
          userId: bill.userId,
          categoryId: auto.draft.categoryId ?? null,
          paymentMethodId: auto.draft.paymentMethodId ?? null,
          type: auto.draft.type,
          amount: bill.amount,
          currency: bill.currency,
          description: auto.draft.description,
          notes: auto.draft.notes ?? null,
          date: today,
          tags: JSON.stringify(auto.draft.tags),
          createdAt: ts,
          updatedAt: ts,
        }).run();
        void auto.afterInsert(txId);

        // Advance next due date
        const nextDue = addPeriod(new Date(bill.nextDueDate), bill.frequency);
        db.update(recurringBills).set({
          nextDueDate: nextDue.toISOString().slice(0, 10),
          lastPaidDate: today,
          updatedAt: now(),
        }).where(eq(recurringBills.id, bill.id)).run();

        console.log(`[Scheduler] Auto-logged bill: ${bill.name}`);
      } catch (err) {
        console.error(`[Scheduler] Failed to auto-log bill ${bill.id}:`, err);
      }
    }
  });

  console.log('✓ Scheduler started');
}
