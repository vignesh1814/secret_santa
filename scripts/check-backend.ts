import { Pool } from "@neondatabase/serverless";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set.");
  }

  const pool = new Pool({ connectionString });
  try {
    const start = performance.now();
    await pool.query("SELECT 1");
    const pingMs = performance.now() - start;

    const tablesRes = await pool.query<{ table_name: string }>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = 'public'
       ORDER BY table_name`,
    );

    const stateRes = await pool.query<{
      id: number;
      status: string;
      strategy: string;
      mode_used: string | null;
      join_open: boolean;
      wishlists_frozen: boolean;
      reveal_at: string | null;
      draw_version: number;
    }>(
      `SELECT id, status, strategy, mode_used, join_open, wishlists_frozen, reveal_at, draw_version
       FROM event_state`,
    );

    const countsRes = await pool.query<{
      users: number;
      sessions: number;
      participants: number;
      active_participants: number;
      exclusions: number;
      assignments: number;
      history: number;
      rate_limits: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM "user") AS users,
         (SELECT COUNT(*)::int FROM session) AS sessions,
         (SELECT COUNT(*)::int FROM participants) AS participants,
         (SELECT COUNT(*)::int FROM participants WHERE active = TRUE) AS active_participants,
         (SELECT COUNT(*)::int FROM exclusions) AS exclusions,
         (SELECT COUNT(*)::int FROM assignments) AS assignments,
         (SELECT COUNT(*)::int FROM assignment_history) AS history,
         (SELECT COUNT(*)::int FROM "rateLimit") AS rate_limits`,
    );

    console.log(JSON.stringify({
      dbPingMs: Number(pingMs.toFixed(1)),
      tables: tablesRes.rows.map((r) => r.table_name),
      eventState: stateRes.rows,
      counts: countsRes.rows[0],
    }, null, 2));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Backend DB check failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
