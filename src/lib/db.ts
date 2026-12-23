import { Pool } from "@neondatabase/serverless";

export interface QueryResultRow {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [column: string]: any;
}

export interface QueryResultLike<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number | null;
}

export interface DbClientLike {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResultLike<T>>;
  release?: () => void;
}

export interface DbPoolLike {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: unknown[],
  ): Promise<QueryResultLike<T>>;
  connect(): Promise<DbClientLike>;
}

let poolInstance: Pool | null = null;

export function getPool(): Pool {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not set.");
    }
    poolInstance = new Pool({ connectionString });
  }
  return poolInstance;
}

/**
 * Execute a callback inside an interactive SQL transaction using a dedicated
 * client (`BEGIN` -> callback -> `COMMIT`, or `ROLLBACK` on throw).
 * Works with both `@neondatabase/serverless` WebSocket `Pool` and `pg.Pool`.
 */
export async function withTransaction<T>(
  pool: DbPoolLike,
  fn: (client: DbClientLike) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Preserve original error
    }
    throw err;
  } finally {
    client.release?.();
  }
}
