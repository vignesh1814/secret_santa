import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";

const peekSchema = z.object({
  confirmSpoilerPeek: z.literal(true),
});

/**
 * On-demand Emergency Peek.
 * STRICTLY authenticated POST behind explicit double-confirm press-and-hold guard.
 * Never fetched in SSR props and never logged.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    peekSchema.parse(await readJsonBody(request));
    const pool = getPool();
    const res = await pool.query<{
      giver_id: string;
      giver_name: string;
      receiver_id: string;
      receiver_name: string;
      gift_bought: boolean;
    }>(
      `SELECT
         a.giver_id,
         g.name AS giver_name,
         a.receiver_id,
         r.name AS receiver_name,
         g.gift_bought
       FROM assignments a
       INNER JOIN participants g ON g.id = a.giver_id
       INNER JOIN participants r ON r.id = a.receiver_id
       ORDER BY g.name ASC`,
    );

    return jsonNoStore({ pairings: res.rows });
  } catch (err) {
    return handleRouteError(err);
  }
}
