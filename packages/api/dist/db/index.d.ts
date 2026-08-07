import Database from 'better-sqlite3';
import * as schema from './schema.js';
import type BetterSqlite3 from 'better-sqlite3';
declare const sqlite: BetterSqlite3.Database;
export declare const db: import("drizzle-orm/better-sqlite3").BetterSQLite3Database<typeof schema> & {
    $client: Database.Database;
};
export { sqlite };
//# sourceMappingURL=index.d.ts.map