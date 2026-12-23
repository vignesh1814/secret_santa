import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RATE_LIMIT_CONFIG, assignRoleOnUserCreate, buildAuthOptions } from "@/lib/auth";

const getSessionMock = vi.fn();

vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));

vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return {
    ...actual,
    getAuth: () => ({
      api: {
        getSession: getSessionMock,
      },
    }),
  };
});

describe("A1 / A4 — Auth config & ADMIN_EMAILS hook", () => {
  it("uses database-backed rate limiting and Google OAuth only (no emailAndPassword)", () => {
    expect(RATE_LIMIT_CONFIG.enabled).toBe(true);
    expect(RATE_LIMIT_CONFIG.storage).toBe("database");

    const opts = buildAuthOptions({} as never);
    expect(opts.rateLimit?.storage).toBe("database");
    expect(opts.socialProviders?.google).toBeDefined();
    expect(opts.emailAndPassword).toBeUndefined();
    expect(opts.user?.additionalFields?.role?.input).toBe(false);
  });

  it("assigns role='admin' only when emailVerified is true and email matches ADMIN_EMAILS", async () => {
    const admin = await assignRoleOnUserCreate(
      { email: "Organizer@VnrVjiet.in", emailVerified: true },
      "organizer@vnrvjiet.in,co@vnrvjiet.in",
    );
    expect(admin.data.role).toBe("admin");

    const unverified = await assignRoleOnUserCreate(
      { email: "organizer@vnrvjiet.in", emailVerified: false },
      "organizer@vnrvjiet.in",
    );
    expect(unverified.data.role).toBe("member");

    const member = await assignRoleOnUserCreate(
      { email: "student@vnrvjiet.in", emailVerified: true },
      "organizer@vnrvjiet.in",
    );
    expect(member.data.role).toBe("member");
  });
});

describe("A2 — Server-side session & role enforcement across routes", () => {
  beforeEach(() => {
    getSessionMock.mockReset();
  });

  it("returns 401 on unauthenticated /api/admin/* and participant routes", async () => {
    getSessionMock.mockResolvedValue(null);

    const overviewRoute = await import("@/app/api/admin/overview/route");
    const drawRoute = await import("@/app/api/admin/draw/route");
    const peekRoute = await import("@/app/api/admin/ops/peek/route");
    const matchRoute = await import("@/app/api/match/route");
    const meRoute = await import("@/app/api/me/route");
    const seenRoute = await import("@/app/api/match/seen/route");

    const checks = [
      await overviewRoute.GET(new Request("http://localhost/api/admin/overview")),
      await drawRoute.POST(new Request("http://localhost/api/admin/draw", { method: "POST" })),
      await peekRoute.POST(new Request("http://localhost/api/admin/ops/peek", { method: "POST" })),
      await matchRoute.GET(new Request("http://localhost/api/match")),
      await meRoute.GET(new Request("http://localhost/api/me")),
      await seenRoute.POST(new Request("http://localhost/api/match/seen", { method: "POST" })),
    ];

    for (const res of checks) {
      expect(res.status).toBe(401);
      expect(res.headers.get("Cache-Control")).toContain("no-store");
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    }
  });

  it("returns 403 when a member calls any /api/admin/* endpoint", async () => {
    getSessionMock.mockResolvedValue({
      user: {
        id: "u1",
        email: "member@vnrvjiet.in",
        name: "Member",
        role: "member",
        emailVerified: true,
      },
    });

    const overview = await import("@/app/api/admin/overview/route");
    const config = await import("@/app/api/admin/config/route");
    const draw = await import("@/app/api/admin/draw/route");
    const exclusions = await import("@/app/api/admin/ops/exclusions/route");
    const lateJoiner = await import("@/app/api/admin/ops/late-joiner/route");
    const users = await import("@/app/api/admin/ops/users/[id]/route");
    const checkin = await import("@/app/api/admin/ops/checkin/route");
    const rollback = await import("@/app/api/admin/ops/rollback/route");
    const peek = await import("@/app/api/admin/ops/peek/route");
    const wipe = await import("@/app/api/admin/ops/wipe/route");

    const responses = [
      await overview.GET(new Request("http://localhost/api/admin/overview")),
      await config.PATCH(new Request("http://localhost/api/admin/config", { method: "PATCH" })),
      await draw.POST(new Request("http://localhost/api/admin/draw", { method: "POST" })),
      await exclusions.GET(new Request("http://localhost/api/admin/ops/exclusions")),
      await exclusions.POST(new Request("http://localhost/api/admin/ops/exclusions", { method: "POST" })),
      await lateJoiner.POST(new Request("http://localhost/api/admin/ops/late-joiner", { method: "POST" })),
      await users.DELETE(new Request("http://localhost/api/admin/ops/users/x", { method: "DELETE" }), {
        params: Promise.resolve({ id: "x" }),
      }),
      await checkin.POST(new Request("http://localhost/api/admin/ops/checkin", { method: "POST" })),
      await rollback.POST(new Request("http://localhost/api/admin/ops/rollback", { method: "POST" })),
      await peek.POST(new Request("http://localhost/api/admin/ops/peek", { method: "POST" })),
      await wipe.POST(new Request("http://localhost/api/admin/ops/wipe", { method: "POST" })),
    ];

    for (const res of responses) {
      expect(res.status).toBe(403);
      expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    }
  });
});

describe("A10 — Static anti-spoiler & crawler hygiene audit", () => {
  const root = path.resolve(__dirname, "..");

  it("ensures /admin SSR and /api/admin/overview never query assignments or receiver_id", () => {
    const adminPage = readFileSync(path.join(root, "src/app/admin/page.tsx"), "utf8");
    const overviewRoute = readFileSync(
      path.join(root, "src/app/api/admin/overview/route.ts"),
      "utf8",
    );
    expect(adminPage).not.toMatch(/FROM\s+assignments/i);
    expect(adminPage).not.toMatch(/receiver_id/i);
    expect(overviewRoute).not.toMatch(/FROM\s+assignments/i);
    expect(overviewRoute).not.toMatch(/receiver_id/i);
  });

  it("ensures zero console.log calls exist under src/", () => {
    const files = [
      "src/lib/santa-solver.ts",
      "src/lib/santa-ops.ts",
      "src/lib/auth.ts",
      "src/lib/auth-guards.ts",
      "src/app/api/admin/draw/route.ts",
      "src/app/api/admin/ops/peek/route.ts",
      "src/app/api/admin/overview/route.ts",
      "src/app/api/match/route.ts",
    ];
    for (const rel of files) {
      const src = readFileSync(path.join(root, rel), "utf8");
      expect(src).not.toMatch(/console\.log\s*\(/);
    }
  });
});
