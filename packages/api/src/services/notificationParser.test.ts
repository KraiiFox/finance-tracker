// Run: npm test -w packages/api
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNotification } from './notificationParser.js';

// Sample notifications in each provider's wording. All names, merchants, numbers and amounts are made up.
const parsed: Array<[string, string, number, 'income' | 'expense']> = [
  ['CIMB:RM 9.50 was charged to your Debit Card on 15-03-26 at 7012-KEDAI-ABC12/. Pls call the no. at the back of your card for any enquiry', 'KEDAI ABC12', 9.5, 'expense'],
  ['Boost Bank: Transaction Notice\nYour QR Pay of MYR 13.50 to JOHN DOE TAN BI is successful.', 'JOHN DOE TAN', 13.5, 'expense'],
  ["Transaction Successful\nYou have just spent MYR 41.35 at JOE'S BURGER CORNER using your Debit Card ending 1234.\n\nIf you did not perform this transaction, please contact us at +603 0000 0000 immediately.", "JOE'S BURGER CORNER", 41.35, 'expense'],
  ['Payment To: 7-ELEVEN MALAYSIA SDN BHD\n7-ELEVEN MALAYSIA SDN BHD: RM2.20 has been deducted from your TNG eWallet. Merchant Reference No. 0000000000', '7-ELEVEN', 2.2, 'expense'],
  ['DuitNow Payment\nYou have paid RM8.00 to Kedai Kopi Contoh.', 'Kedai Kopi Contoh', 8, 'expense'],
  // Representative wording for other cases
  ["You've received RM50.00 from ALI BIN ABU via DuitNow.", 'ALI BIN ABU', 50, 'income'],
  ['Refund of RM8.90 from SHOPEE has been credited to your eWallet. Balance: RM45.00', 'SHOPEE', 8.9, 'income'],
  ['Reload of RM50.00 successful. Your balance is RM62.30', 'eWallet reload', 50, 'expense'],
  ['Payment of RM 23.40 to GRAB*FOOD 8X2KQ successful', 'GRAB FOOD', 23.4, 'expense'],
];

for (const [text, description, amount, type] of parsed) {
  test(`parses: ${text.slice(0, 50)}`, () => {
    const r = parseNotification(text);
    assert.equal(r.kind, 'transaction');
    if (r.kind !== 'transaction') return;
    assert.equal(r.description, description);
    assert.equal(r.amount, amount);
    assert.equal(r.type, type);
  });
}

const ignored = [
  'Get RM5 cashback when you pay with Boost this weekend! T&C apply.',
  'Your TAC for transfer of RM200.00 is 123456. Do not share.',
  'Transaction of RM12.00 at SHELL was declined due to insufficient funds.',
  'Your account balance is RM 1,234.56',
  'Alex requested RM15.00 from you',
];
for (const text of ignored) {
  test(`ignores: ${text.slice(0, 50)}`, () => assert.equal(parseNotification(text).kind, 'ignored'));
}

test('reads day-first dates', () => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yy = String(d.getFullYear()).slice(2);
  const r = parseNotification(`CIMB:RM 9.50 was charged to your Debit Card on ${dd}-${mm}-${yy} at 7012-KEDAI-ABC12/.`);
  assert.equal(r.kind === 'transaction' && r.date, `${d.getFullYear()}-${mm}-${dd}`);
});
