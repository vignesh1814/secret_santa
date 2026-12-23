import { readFileSync } from "node:fs";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";

async function main() {
  const connectionString =
    process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL (or DATABASE_URL_UNPOOLED) is required.");
  }

  const schemaPath = path.resolve(process.cwd(), "db/schema.sql");
  const sql = readFileSync(schemaPath, "utf8");

  const pool = new Pool({ connectionString });
  try {
    await pool.query(sql);
    const tables = await pool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
       ORDER BY table_name`,
    );
    console.log(
      "Schema applied. Public tables:",
      tables.rows.map((r) => r.table_name).join(", "),
    );
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
