import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { getAuth } from "./auth";
import { ANTI_SPOILER_HEADERS } from "./security";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: "member" | "admin";
  emailVerified: boolean;
}

export function jsonNoStore(
  body: unknown,
  init?: ResponseInit,
): NextResponse {
  const response = NextResponse.json(body, init);
  for (const [k, v] of Object.entries(ANTI_SPOILER_HEADERS)) {
    response.headers.set(k, v);
  }
  return response;
}

/**
 * Resolve the current verified session from Better Auth using server headers.
 * Never trusts cookie presence alone.
 */
export async function getServerSession(
  reqHeaders?: Headers,
): Promise<{ user: AuthenticatedUser } | null> {
  const hdrs = reqHeaders ?? (await headers());
  const session = await getAuth().api.getSession({ headers: hdrs });
  if (!session?.user) return null;

  const rawRole = (session.user as { role?: string }).role;
  const role: "member" | "admin" = rawRole === "admin" ? "admin" : "member";

  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      role,
      emailVerified: Boolean(session.user.emailVerified),
    },
  };
}

export async function requireSession(
  req?: Request,
): Promise<
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> {
  const session = await getServerSession(req?.headers);
  if (!session) {
    return {
      ok: false,
      response: jsonNoStore({ error: "UNAUTHORIZED" }, { status: 401 }),
    };
  }
  return { ok: true, user: session.user };
}

export async function requireAdmin(
  req?: Request,
): Promise<
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse }
> {
  const auth = await requireSession(req);
  if (!auth.ok) return auth;
  if (auth.user.role !== "admin") {
    return {
      ok: false,
      response: jsonNoStore({ error: "FORBIDDEN" }, { status: 403 }),
    };
  }
  return auth;
}
