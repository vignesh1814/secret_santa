import { randomUUID } from "node:crypto";
import { z } from "zod";
import { jsonNoStore, requireSession } from "@/lib/auth-guards";
import { getPool, withTransaction } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { AppError } from "@/lib/santa-ops";
import { verifyJoinCode } from "@/lib/security";

const joinSchema = z.object({
  join_code: z.string().min(1).max(128),
  name: z.string().trim().min(1).max(100).optional(),
  branch_year: z.string().trim().max(80).optional(),
});

export async function POST(request: Request) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = joinSchema.parse(await readJsonBody(request));
    const pool = getPool();

    const result = await withTransaction(pool, async (client) => {
      const stateRes = await client.query<{
        status: "open" | "drawn" | "archived";
        join_code_hash: string;
        join_open: boolean;
      }>(`SELECT status, join_code_hash, join_open FROM event_state WHERE id = 1 FOR SHARE`);

      if (stateRes.rows.length === 0) {
        throw new AppError(500, "EVENT_NOT_INITIALIZED", "Event is not initialized.");
      }

      const state = stateRes.rows[0];
      if (state.status === "archived" || !state.join_open) {
        throw new AppError(403, "JOIN_CLOSED", "Joining is currently closed.");
      }
      if (!verifyJoinCode(body.join_code, state.join_code_hash)) {
        throw new AppError(403, "INVALID_JOIN_CODE", "Invalid club join code.");
      }

      const existing = await client.query<{ id: string; active: boolean }>(
        `SELECT id, active FROM participants WHERE user_id = $1`,
        [auth.user.id],
      );
      if (existing.rows.length > 0) {
        return {
          participantId: existing.rows[0].id,
          active: existing.rows[0].active,
          pendingLateJoiner: state.status === "drawn" && !existing.rows[0].active,
          alreadyJoined: true,
        };
      }

      // Post-draw join behavior locked: active = FALSE (pending late joiner)
      const isActive = state.status === "open";
      const participantId = randomUUID();
      const displayName = body.name ?? auth.user.name ?? "Club Member";

      await client.query(
        `INSERT INTO participants (id, user_id, name, branch_year, active)
         VALUES ($1, $2, $3, $4, $5)`,
        [participantId, auth.user.id, displayName, body.branch_year ?? null, isActive],
      );

      return {
        participantId,
        active: isActive,
        pendingLateJoiner: !isActive,
        alreadyJoined: false,
      };
    });

    return jsonNoStore(result, { status: result.alreadyJoined ? 200 : 201 });
  } catch (err) {
    return handleRouteError(err);
  }
}
