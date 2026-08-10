import { db } from '../db/index.js';
import { automationRules, transactions } from '../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { now } from '../utils/helpers.js';

export interface RuleEvaluationResult {
  categoryId?: string | null;
  tags: string[];
  matchedRuleNames: string[];
}

/**
 * Evaluate active automation rules against a transaction's description and notes.
 */
export function evaluateAutomationRules(
  userId: string,
  description: string,
  notes?: string | null,
  currentCategoryId?: string | null,
  currentTags: string[] = [],
): RuleEvaluationResult {
  const activeRules = db.select()
    .from(automationRules)
    .where(and(eq(automationRules.userId, userId), eq(automationRules.isActive, true)))
    .all();

  let assignedCategoryId = currentCategoryId;
  const tagsSet = new Set<string>(currentTags || []);
  const matchedRuleNames: string[] = [];

  const textToMatch = `${description || ''} ${notes || ''}`.toLowerCase();

  for (const rule of activeRules) {
    if (!rule.matchKeyword) continue;
    const keyword = rule.matchKeyword.trim().toLowerCase();
    if (!keyword) continue;

    if (textToMatch.includes(keyword)) {
      matchedRuleNames.push(rule.name);

      // Auto-assign category if rule defines one and category is not explicitly overridden
      if (rule.categoryId && (!assignedCategoryId || assignedCategoryId === '')) {
        assignedCategoryId = rule.categoryId;
      }

      // Merge autoTags
      try {
        const autoTags: string[] = JSON.parse((rule.autoTags as string) || '[]');
        for (const tag of autoTags) {
          if (tag && tag.trim()) tagsSet.add(tag.trim());
        }
      } catch {}
    }
  }

  return {
    categoryId: assignedCategoryId,
    tags: Array.from(tagsSet),
    matchedRuleNames,
  };
}

/**
 * Apply all active automation rules retroactively to existing transactions.
 * Returns the count of transactions that were updated.
 */
export function applyRulesRetroactively(userId: string): { updatedCount: number; matchedRulesCount: number } {
  const activeRules = db.select()
    .from(automationRules)
    .where(and(eq(automationRules.userId, userId), eq(automationRules.isActive, true)))
    .all();

  if (activeRules.length === 0) {
    return { updatedCount: 0, matchedRulesCount: 0 };
  }

  const allTx = db.select()
    .from(transactions)
    .where(eq(transactions.userId, userId))
    .all();

  let updatedCount = 0;
  let matchedRulesCount = 0;

  for (const tx of allTx) {
    let existingTags: string[] = [];
    try {
      existingTags = JSON.parse(tx.tags as string || '[]');
    } catch {}

    const res = evaluateAutomationRules(userId, tx.description, tx.notes, tx.categoryId, existingTags);

    const categoryChanged = res.categoryId && res.categoryId !== tx.categoryId;
    const tagsChanged = JSON.stringify(res.tags) !== JSON.stringify(existingTags);

    if (categoryChanged || tagsChanged) {
      db.update(transactions)
        .set({
          ...(res.categoryId ? { categoryId: res.categoryId } : {}),
          tags: JSON.stringify(res.tags),
          updatedAt: now(),
        })
        .where(eq(transactions.id, tx.id))
        .run();

      updatedCount++;
      matchedRulesCount += res.matchedRuleNames.length;
    }
  }

  return { updatedCount, matchedRulesCount };
}
