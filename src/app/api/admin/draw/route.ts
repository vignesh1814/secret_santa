import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { runDrawOp } from "@/lib/santa-ops";

const drawSchema = z.object({
  expectedDrawVersion: z.number().int().min(0),
  confirmRedraw: z.boolean().optional(),
  strategy: z.enum(["auto", "single_cycle", "no_two_cycles"]).optional(),
});

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = drawSchema.parse(await readJsonBody(request));
    const result = await runDrawOp(getPool(), body);
    return jsonNoStore(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
