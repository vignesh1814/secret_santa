import { Pool } from "@neondatabase/serverless";
import { hashJoinCode } from "../src/lib/security";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  const initialJoinCode = process.env.INITIAL_JOIN_CODE;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to run db:seed");
  }
  if (!initialJoinCode || initialJoinCode.trim().length < 4) {
    throw new Error("INITIAL_JOIN_CODE (min 4 chars) is required to run db:seed");
  }

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const joinCodeHash = hashJoinCode(initialJoinCode.trim());
    const result = await pool.query(
      `INSERT INTO event_state (id, join_code_hash)
       VALUES (1, $1)
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [joinCodeHash],
    );
    if (result.rowCount && result.rowCount > 0) {
      console.log("Seeded event_state (id=1).");
    } else {
      console.log("event_state (id=1) already exists; no changes made.");
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
