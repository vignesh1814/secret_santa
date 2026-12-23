import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool, withTransaction } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { AppError } from "@/lib/santa-ops";
import { hashJoinCode } from "@/lib/security";
import { parseIstInputToUtcIso } from "@/lib/time";

const configSchema = z.object({
  budget_note: z.string().trim().max(300).nullable().optional(),
  reveal_at_ist: z.string().trim().min(1).nullable().optional(),
  wishlists_frozen: z.boolean().optional(),
  join_open: z.boolean().optional(),
  new_join_code: z.string().trim().min(4).max(64).optional(),
  strategy: z.enum(["auto", "single_cycle", "no_two_cycles"]).optional(),
});

export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = configSchema.parse(await readJsonBody(request));
    let revealAtUtc: string | null | undefined = undefined;
    if (body.reveal_at_ist !== undefined) {
      if (body.reveal_at_ist === null) {
        revealAtUtc = null;
      } else {
        try {
          revealAtUtc = parseIstInputToUtcIso(body.reveal_at_ist);
        } catch {
          throw new AppError(400, "INVALID_REVEAL_TIME", "Invalid IST reveal datetime.");
        }
      }
    }

    const pool = getPool();
    const updated = await withTransaction(pool, async (client) => {
      const sets: string[] = [];
      const values: unknown[] = [];
      let idx = 1;

      if (body.budget_note !== undefined) {
        sets.push(`budget_note = $${idx++}`);
        values.push(body.budget_note);
      }
      if (revealAtUtc !== undefined) {
        sets.push(`reveal_at = $${idx++}::timestamptz`);
        values.push(revealAtUtc);
      }
      if (body.wishlists_frozen !== undefined) {
        sets.push(`wishlists_frozen = $${idx++}`);
        values.push(body.wishlists_frozen);
      }
      if (body.join_open !== undefined) {
        sets.push(`join_open = $${idx++}`);
        values.push(body.join_open);
      }
      if (body.new_join_code !== undefined) {
        sets.push(`join_code_hash = $${idx++}`);
        values.push(hashJoinCode(body.new_join_code));
      }
      if (body.strategy !== undefined) {
        sets.push(`strategy = $${idx++}`);
        values.push(body.strategy);
      }

      if (sets.length === 0) {
        throw new AppError(400, "NO_UPDATES", "No configuration fields provided.");
      }

      const res = await client.query(
        `UPDATE event_state
         SET ${sets.join(", ")}
         WHERE id = 1
         RETURNING status, strategy, mode_used, join_open, wishlists_frozen,
                   reveal_at, budget_note, draw_version`,
        values,
      );
      if (res.rows.length === 0) {
        throw new AppError(500, "EVENT_NOT_INITIALIZED", "Event state is not initialized.");
      }
      return res.rows[0];
    });

    return jsonNoStore({
      event: updated,
      joinCodeRotated: Boolean(body.new_join_code),
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
