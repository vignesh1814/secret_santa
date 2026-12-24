import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { AppError } from "@/lib/santa-ops";

const checkinSchema = z.object({
  participantId: z.string().min(1),
  checkedIn: z.boolean(),
});

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = checkinSchema.parse(await readJsonBody(request));
    const pool = getPool();
    const res = await pool.query<{ id: string; checked_in: boolean }>(
      `UPDATE participants
       SET checked_in = $1
       WHERE id = $2
       RETURNING id, checked_in`,
      [body.checkedIn, body.participantId],
    );
    if (res.rows.length === 0) {
      throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Participant not found.");
    }
    return jsonNoStore({
      participantId: res.rows[0].id,
      checkedIn: res.rows[0].checked_in,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export { POST as PATCH };
