import { z } from "zod";
import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError } from "@/lib/route-utils";
import { AppError, removeOrDeleteUserOp } from "@/lib/santa-ops";

const deleteBodySchema = z.object({
  expectedDrawVersion: z.number().int().min(0),
  revealLockedGiver: z.boolean().optional(),
  strategy: z.enum(["auto", "single_cycle", "no_two_cycles"]).optional(),
});

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const url = new URL(request.url);

    let parsedInput: unknown;
    const rawText = await request.text();
    if (rawText.trim().length > 0) {
      try {
        parsedInput = JSON.parse(rawText);
      } catch {
        throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON.");
      }
    } else {
      const qVersion = url.searchParams.get("expectedDrawVersion");
      const qReveal = url.searchParams.get("revealLockedGiver");
      const qStrategy = url.searchParams.get("strategy");
      parsedInput = {
        expectedDrawVersion: qVersion !== null ? Number(qVersion) : undefined,
        revealLockedGiver: qReveal === "true" ? true : undefined,
        strategy: qStrategy ?? undefined,
      };
    }

    const body = deleteBodySchema.parse(parsedInput);
    const result = await removeOrDeleteUserOp(getPool(), {
      participantId: id,
      expectedDrawVersion: body.expectedDrawVersion,
      revealLockedGiver: body.revealLockedGiver,
      strategy: body.strategy,
    });
    return jsonNoStore(result);
  } catch (err) {
    return handleRouteError(err);
  }
}
