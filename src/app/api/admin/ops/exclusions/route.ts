import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { updateExclusionsOp } from "@/lib/santa-ops";

const exclusionMutationSchema = z.object({
  expectedDrawVersion: z.number().int().min(0),
  action: z.enum(["add", "remove"]),
  fromId: z.string().min(1),
  toId: z.string().min(1),
  mutual: z.boolean().default(true),
  strategy: z.enum(["auto", "single_cycle", "no_two_cycles"]).optional(),
});

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const pool = getPool();
    const res = await pool.query<{
      from_id: string;
      from_name: string;
      to_id: string;
      to_name: string;
      mutual: boolean;
    }>(
      `SELECT e.from_id, f.name AS from_name, e.to_id, t.name AS to_name, e.mutual
       FROM exclusions e
       INNER JOIN participants f ON f.id = e.from_id
       INNER JOIN participants t ON t.id = e.to_id
       ORDER BY f.name ASC, t.name ASC`,
    );
    return jsonNoStore({ exclusions: res.rows });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = exclusionMutationSchema.parse(await readJsonBody(request));
    const result = await updateExclusionsOp(getPool(), body);
    return jsonNoStore(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
