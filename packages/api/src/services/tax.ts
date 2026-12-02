/**
 * Whether an expense counts as tax-deductible. Shared by the Tax Center
 * report and the AI assistant so both give the same totals.
 */
export function isDeductibleExpense(t: { tags: string[] | null | undefined; categoryName: string | null | undefined }): boolean {
  const hasTaxTag = (t.tags ?? []).some((tag) => {
    const l = tag.toLowerCase();
    return l.includes('tax') || l.includes('business') || l.includes('work') || l.includes('deductible');
  });
  const cat = t.categoryName?.toLowerCase() ?? '';
  const isDeductibleCat = cat.includes('business') || cat.includes('health') || cat.includes('education') || cat.includes('services') || cat.includes('electronics');
  return hasTaxTag || isDeductibleCat;
}
