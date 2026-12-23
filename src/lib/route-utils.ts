import { ZodError } from "zod";
import { jsonNoStore } from "./auth-guards";
import { AppError } from "./santa-ops";

export function handleRouteError(err: unknown) {
  if (err instanceof AppError) {
    return jsonNoStore(
      {
        error: err.code,
        message: err.message,
        ...(err.details ? err.details : {}),
      },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    return jsonNoStore(
      {
        error: "INVALID_REQUEST",
        issues: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 },
    );
  }
  return jsonNoStore({ error: "INTERNAL_ERROR" }, { status: 500 });
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}
