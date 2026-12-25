/** Tax arithmetic. No AI and no database access, so every figure can be tested. */
import type { Relief, TaxBand, TaxYear } from './taxRules.js';

export type ClaimStatus = 'qualifies' | 'needs_info' | 'does_not_qualify';
export type Answers = Record<string, 'yes' | 'no'>;

export interface IncomeInput {
  employer: string;
  source: 'payslip' | 'ea_form' | 'other';
  gross: number;
  epf: number;
  socso: number;
  pcb: number;
  zakat: number;
}

export interface ClaimInput { reliefId: string; amount: number; status: ClaimStatus }

const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

/** Any "no" rules it out; it only qualifies once every condition is confirmed. */
export function claimStatus(relief: Relief, answers: Answers): ClaimStatus {
  if (relief.conditions.some((c) => answers[c.id] === 'no')) return 'does_not_qualify';
  return relief.conditions.every((c) => answers[c.id] === 'yes') ? 'qualifies' : 'needs_info';
}

export function taxOnBands(chargeable: number, bands: TaxBand[]): number {
  let tax = 0;
  let from = 0;
  for (const b of bands) {
    const to = b.upTo ?? Infinity;
    if (chargeable > from) tax += (Math.min(chargeable, to) - from) * (b.rate / 100);
    from = to;
  }
  return round(tax);
}

const employerKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

/** An EA form covers the whole year, so it replaces that employer's payslips. */
export function countedIncome<T extends Pick<IncomeInput, 'employer' | 'source'>>(rows: T[]): T[] {
  const withEa = new Set(rows.filter((r) => r.source === 'ea_form').map((r) => employerKey(r.employer)));
  return rows.filter((r) => r.source !== 'payslip' || !withEa.has(employerKey(r.employer)));
}

export interface ReliefUsage {
  id: string;
  /** Total of confirmed claims, before limits */
  claimed: number;
  /** What counts after this relief's own limit */
  allowed: number;
  /** null when each claim has its own limit */
  remaining: number | null;
}

function reliefUsage(rules: TaxYear, claims: ClaimInput[], epf: number, socso: number): ReliefUsage[] {
  const own = (r: Relief) => {
    const mine = claims.filter((c) => c.reliefId === r.id && c.status === 'qualifies');
    const amounts = r.fixed ? mine.map(() => r.limit) : mine.map((c) => c.amount);
    return sum(amounts) + (r.automatic ? r.limit : 0)
      + (r.fromIncome === 'epf' ? epf : 0) + (r.fromIncome === 'socso' ? socso : 0);
  };
  const cap = (r: Relief, n: number) => (r.perClaim ? n : Math.min(n, r.limit));
  const usage = new Map<string, ReliefUsage>();
  // Sub-limits first, since they feed into the wider limit
  for (const r of [...rules.reliefs].sort((a, b) => Number(!a.parent) - Number(!b.parent))) {
    const children = rules.reliefs.filter((x) => x.parent === r.id);
    const claimed = own(r) + sum(children.map((x) => usage.get(x.id)!.allowed));
    const allowed = cap(r, claimed);
    usage.set(r.id, { id: r.id, claimed: round(claimed), allowed: round(allowed), remaining: r.perClaim ? null : round(r.limit - allowed) });
  }
  // A sub-limit can't have more room than the wider limit it sits in
  for (const r of rules.reliefs) {
    if (!r.parent) continue;
    const u = usage.get(r.id)!;
    u.remaining = Math.min(u.remaining!, usage.get(r.parent)!.remaining!);
  }
  return rules.reliefs.map((r) => usage.get(r.id)!);
}

export function calculateTax(rules: TaxYear, incomeRows: IncomeInput[], claims: ClaimInput[]) {
  const rows = countedIncome(incomeRows);
  const total = (k: 'gross' | 'epf' | 'socso' | 'pcb' | 'zakat') => round(sum(rows.map((r) => r[k])));
  const gross = total('gross');
  const epf = total('epf');
  const socso = total('socso');
  const pcb = total('pcb');
  const zakat = total('zakat');

  const assess = (cs: ClaimInput[]) => {
    const reliefs = reliefUsage(rules, cs, epf, socso);
    const top = new Set(rules.reliefs.filter((r) => !r.parent).map((r) => r.id));
    const totalRelief = round(sum(reliefs.filter((u) => top.has(u.id)).map((u) => u.allowed)));
    const chargeable = round(Math.max(0, gross - totalRelief));
    const taxBeforeRebate = taxOnBands(chargeable, rules.bands);
    const spouse = cs.some((x) => x.reliefId === 'spouse' && x.status === 'qualifies');
    const rebateDue = chargeable <= rules.rebate.maxChargeable ? rules.rebate.amount * (spouse ? 2 : 1) : 0;
    // Rebates can bring tax down to zero but are never paid out
    const rebate = Math.min(taxBeforeRebate, rebateDue);
    const zakatRebate = Math.min(round(taxBeforeRebate - rebate), zakat);
    return { reliefs, totalRelief, chargeable, taxBeforeRebate, rebate: round(rebate), zakatRebate: round(zakatRebate), tax: round(taxBeforeRebate - rebate - zakatRebate) };
  };

  const result = assess(claims);
  const withoutClaims = assess([]);
  return {
    gross, epf, socso, pcb, zakat, ...result,
    /** Positive: still to pay. Negative: refund due. */
    balance: round(result.tax - pcb),
    savedByClaims: round(withoutClaims.tax - result.tax),
  };
}

/** The relief a purchase might fall under, going by its description, or null. */
export function suggestRelief(rules: TaxYear, text: string): Relief | null {
  const hay = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  let best: { relief: Relief; length: number } | null = null;
  for (const relief of rules.reliefs) {
    for (const k of relief.keywords ?? []) {
      // Longest match wins, so "medical insurance" beats a shorter word
      if (hay.includes(` ${k} `) && k.length > (best?.length ?? 0)) best = { relief, length: k.length };
    }
  }
  return best?.relief ?? null;
}
