import type { TaxClaimStatus } from '$lib/api/client';

/** Tax is always worked out in ringgit, whatever currency the app displays */
export function rm(n: number, decimals = 2): string {
  const abs = Math.abs(n).toLocaleString('en-MY', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return `${n < 0 ? '−' : ''}RM${abs}`;
}

export const STATUS_LABEL: Record<TaxClaimStatus, string> = {
  qualifies: 'Qualifies',
  needs_info: 'Needs information',
  does_not_qualify: 'Does not qualify',
};

export const STATUS_BADGE: Record<TaxClaimStatus, string> = {
  qualifies: 'badge-income',
  needs_info: 'badge-warning',
  does_not_qualify: 'badge-default',
};

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
