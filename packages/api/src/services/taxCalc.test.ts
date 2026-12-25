// Run: npm test -w packages/api
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateTax, claimStatus, suggestRelief, taxOnBands, type ClaimInput, type IncomeInput } from './taxCalc.js';
import { getRelief, getTaxYear, TAX_YEARS } from './taxRules.js';

const ya = getTaxYear(2026)!;
const pay = (gross: number, extra: Partial<IncomeInput> = {}): IncomeInput =>
  ({ employer: 'Example Sdn Bhd', source: 'ea_form', gross, epf: 0, socso: 0, pcb: 0, zakat: 0, ...extra });
const claim = (reliefId: string, amount: number, status: ClaimInput['status'] = 'qualifies'): ClaimInput => ({ reliefId, amount, status });
const usage = (r: ReturnType<typeof calculateTax>, id: string) => r.reliefs.find((u) => u.id === id)!;

test('tax at the top of each published band', () => {
  const published: [number, number][] = [[5000, 0], [20000, 150], [35000, 600], [50000, 1500], [70000, 3700], [100000, 9400], [400000, 84400], [600000, 136400], [2000000, 528400]];
  for (const [income, tax] of published) assert.equal(taxOnBands(income, ya.bands), tax, `RM${income}`);
  assert.equal(taxOnBands(0, ya.bands), 0);
});

test('the RM400 rebate wipes out tax on low income and stops above RM35,000', () => {
  assert.equal(calculateTax(ya, [pay(30000)], []).tax, 0);
  const at = calculateTax(ya, [pay(44000)], []); // chargeable 35,000
  assert.equal(at.tax, 200);
  const above = calculateTax(ya, [pay(44100)], []);
  assert.equal(above.rebate, 0);
  assert.equal(above.tax, 606);
});

test('a RM6,000 laptop only counts up to the RM2,500 lifestyle limit', () => {
  const r = calculateTax(ya, [pay(60000)], [claim('lifestyle', 6000)]);
  assert.equal(usage(r, 'lifestyle').allowed, 2500);
  assert.equal(usage(r, 'lifestyle').remaining, 0);
  assert.equal(r.totalRelief, 11500);
});

test('only confirmed claims count', () => {
  const r = calculateTax(ya, [pay(60000)], [claim('lifestyle', 1000, 'needs_info'), claim('sports', 500, 'does_not_qualify')]);
  assert.equal(r.totalRelief, 9000);
  assert.equal(r.savedByClaims, 0);
});

test('sub-limits apply inside the wider medical limit', () => {
  const r = calculateTax(ya, [pay(90000)], [claim('dental', 3000), claim('medical', 9500)]);
  assert.equal(usage(r, 'dental').allowed, 1000);
  assert.equal(usage(r, 'medical').allowed, 10000);
  assert.equal(usage(r, 'checkup').remaining, 0); // no room left in the wider limit
  assert.equal(r.totalRelief, 19000);
});

test('EPF and SOCSO come from income records and are capped', () => {
  const r = calculateTax(ya, [pay(60000, { epf: 6600, socso: 400 })], []);
  assert.equal(usage(r, 'epf').allowed, 4000);
  assert.equal(usage(r, 'socso').allowed, 350);
});

test('an EA form replaces that employer\'s payslips but not another employer\'s', () => {
  const r = calculateTax(ya, [
    pay(2000, { source: 'payslip' }), pay(24000, { employer: ' example  sdn bhd' }), pay(1500, { source: 'payslip', employer: 'Other' }),
  ], []);
  assert.equal(r.gross, 25500);
});

test('PCB already deducted gives a refund when more than the tax', () => {
  const r = calculateTax(ya, [pay(36000, { pcb: 250 })], []);
  assert.equal(r.tax, 0);
  assert.equal(r.balance, -250);
});

test('zakat reduces tax but never below zero', () => {
  assert.equal(calculateTax(ya, [pay(44000, { zakat: 500 })], []).tax, 0);
  assert.equal(calculateTax(ya, [pay(60000, { zakat: 100 })], []).tax, 1510);
});

test('child relief is per child, and spouse relief doubles the rebate', () => {
  const r = calculateTax(ya, [pay(48000)], [claim('child', 0), claim('child', 0), claim('spouse', 0)]);
  assert.equal(usage(r, 'child').allowed, 4000);
  assert.equal(r.chargeable, 31000);
  assert.equal(r.tax, 0);
});

test('YA 2027 uses the proposed RM12,000 relief', () => {
  assert.equal(calculateTax(getTaxYear(2027)!, [pay(50000)], []).totalRelief, 12000);
});

test('eligibility follows the answers', () => {
  const relief = getRelief(2026, 'lifestyle')!;
  const yes = Object.fromEntries(relief.conditions.map((c) => [c.id, 'yes' as const]));
  assert.equal(claimStatus(relief, {}), 'needs_info');
  assert.equal(claimStatus(relief, yes), 'qualifies');
  assert.equal(claimStatus(relief, { personal: 'no' }), 'does_not_qualify');
});

test('suggestions pick out likely reliefs and ignore everyday spending', () => {
  const id = (t: string) => suggestRelief(ya, t)?.id ?? null;
  assert.equal(id('ACER LAPTOP - ALL IT'), 'lifestyle');
  assert.equal(id('Klinik Pergigian Example'), 'dental');
  assert.equal(id('AIA medical card'), 'medical_insurance');
  for (const t of ['7-ELEVEN', 'Petronas petrol', 'Nasi lemak', 'Grab ride', 'Klinik Example', 'Malaysia Airlines', 'Vending machines']) assert.equal(id(t), null, t);
});

test('every year is well formed', () => {
  for (const y of TAX_YEARS) {
    const ids = y.reliefs.map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length);
    for (const r of y.reliefs) {
      if (r.parent) assert.ok(ids.includes(r.parent));
      assert.equal(new Set(r.conditions.map((c) => c.id)).size, r.conditions.length, `${y.year} ${r.id}`);
      assert.ok(r.automatic || r.conditions.length > 0);
    }
  }
});
