import { Pool } from "pg";
import { migrate } from "../services/api/store";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const pool = new Pool({
  connectionString: url,
  max: 2,
  ssl: url.includes("localhost") || url.includes("127.0.0.1") ? undefined : { rejectUnauthorized: true },
});
try {
  await migrate(pool);
  const res = await pool.query(
    "select table_name from information_schema.tables where table_schema='public' order by table_name",
  );
  console.log("Migrated Neon PostgreSQL tables:", res.rows.map((r) => r.table_name).join(", "));
} finally {
  await pool.end();
}
