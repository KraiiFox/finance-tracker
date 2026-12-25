/** Receipt files, kept on this machine under DATA_DIR/receipts/<userId>/<receiptId>. */
import fs from 'node:fs';
import path from 'node:path';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/index.js';
import { receipts, taxClaims } from '../db/schema.js';

const ROOT = path.join(process.env.DATA_DIR ?? path.join(process.cwd(), 'data'), 'receipts');

export type Receipt = typeof receipts.$inferSelect;

/** Go by the file's contents, not the name or type the client claims. */
export function sniffMime(b: Buffer): string | null {
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

export function receiptPath(r: Pick<Receipt, 'id' | 'userId'>): string {
  return path.join(ROOT, r.userId, r.id);
}

/** Save the file first, so a row never points at a file that was not written. */
export function saveReceipt(row: Receipt, data: Buffer): void {
  const file = receiptPath(row);
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, data, { mode: 0o600 });
  try {
    db.insert(receipts).values(row).run();
  } catch (err) {
    fs.rmSync(file, { force: true });
    throw err;
  }
}

export function deleteReceipt(r: Receipt): void {
  db.delete(receipts).where(eq(receipts.id, r.id)).run();
  fs.rmSync(receiptPath(r), { force: true });
}

/** A receipt on a transaction also belongs to that transaction's tax claim, so it outlives the transaction. */
export function linkReceiptsToClaim(claimId: string, transactionId: string): void {
  db.update(receipts).set({ claimId }).where(eq(receipts.transactionId, transactionId)).run();
}

export function claimForTransaction(transactionId: string): string | null {
  return db.select({ id: taxClaims.id }).from(taxClaims).where(eq(taxClaims.transactionId, transactionId)).get()?.id ?? null;
}

/** Remove receipts whose transaction, claim and income record have all been deleted. */
export function deleteOrphanedReceipts(userId: string): void {
  const orphans = db.select().from(receipts)
    .where(and(eq(receipts.userId, userId), isNull(receipts.transactionId), isNull(receipts.claimId), isNull(receipts.incomeId)))
    .all();
  for (const r of orphans) deleteReceipt(r);
}

export function deleteAllReceiptFiles(userId: string): void {
  if (userId) fs.rmSync(path.join(ROOT, userId), { recursive: true, force: true });
}
