import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { wipeEventOp } from "@/lib/santa-ops";

const wipeSchema = z.object({
  expectedDrawVersion: z.number().int().min(0),
  confirmWipe: z.literal(true),
});

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const body = wipeSchema.parse(await readJsonBody(request));
    const result = await wipeEventOp(getPool(), {
      expectedDrawVersion: body.expectedDrawVersion,
    });
    return jsonNoStore(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
