import { z } from "zod";
import { jsonNoStore, requireSession } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { AppError } from "@/lib/santa-ops";

const seenSchema = z.object({
  version: z.number().int().positive(),
});

export async function POST(request: Request) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = seenSchema.parse(await readJsonBody(request));
    const pool = getPool();

    // GREATEST guard prevents a stale request from regressing seen_version
    // and marking a newer assignment version as seen out of order.
    const res = await pool.query<{
      seen_version: number;
      assignment_version: number;
    }>(
      `UPDATE participants
       SET seen_version = GREATEST(seen_version, LEAST($1::int, assignment_version))
       WHERE user_id = $2
       RETURNING seen_version, assignment_version`,
      [body.version, auth.user.id],
    );

    if (res.rows.length === 0) {
      throw new AppError(404, "NOT_JOINED", "Participant record not found.");
    }

    return jsonNoStore({
      seenVersion: res.rows[0].seen_version,
      assignmentVersion: res.rows[0].assignment_version,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
