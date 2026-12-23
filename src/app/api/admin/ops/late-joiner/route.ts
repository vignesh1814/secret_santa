import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { spliceLateJoinerOp } from "@/lib/santa-ops";

const lateJoinerSchema = z.object({
  expectedDrawVersion: z.number().int().min(0),
  participantId: z.string().min(1),
  strategy: z.enum(["auto", "single_cycle", "no_two_cycles"]).optional(),
});

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = lateJoinerSchema.parse(await readJsonBody(request));
    const result = await spliceLateJoinerOp(getPool(), body);
    return jsonNoStore(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
