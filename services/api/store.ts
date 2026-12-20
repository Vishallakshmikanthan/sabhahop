import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import type { Pool } from "pg";
export type Row = Record<string, any>;
export type Query = (sql: string, args?: unknown[]) => Promise<Row[]>;
export type Store = <T>(f: (q: Query) => Promise<T>) => Promise<T>;
export function schemaSql() {
  return (
    readFileSync("db/001.sql", "utf8") +
    "\n" +
    readFileSync("db/002.sql", "utf8")
  );
}
export async function migrate(pool: Pool) {
  await pool.query(schemaSql());
}
export async function embedded(db: PGlite): Promise<Store> {
  await db.exec(schemaSql());
  return async (f) =>
    db.transaction((tx) =>
      f(async (sql, args) => (await tx.query<Row>(sql, args)).rows),
    );
}
export function postgres(pool: Pool): Store {
  return async (f) => {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      const value = await f(
        async (sql, args) => (await c.query(sql, args)).rows,
      );
      await c.query("COMMIT");
      return value;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  };
}
