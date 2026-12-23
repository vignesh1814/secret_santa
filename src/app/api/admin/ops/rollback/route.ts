import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { rollbackOp } from "@/lib/santa-ops";

const rollbackSchema = z.object({
  expectedDrawVersion: z.number().int().min(0),
  targetDrawVersion: z.number().int().positive().optional(),
});

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = rollbackSchema.parse(await readJsonBody(request));
    const result = await rollbackOp(getPool(), body);
    return jsonNoStore(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
