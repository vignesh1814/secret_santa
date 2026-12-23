import { jsonNoStore, requireAdmin } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError } from "@/lib/route-utils";

/**
 * Blind Admin Overview (DEFAULT).
 * STRICTLY ZERO PAIRING DATA — never queries or joins `assignments`.
 * All counts explicitly cast `COUNT(*)::int` so Neon returns numbers.
 */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const pool = getPool();

    const [stateRes, metricsRes, membersRes, historyRes] = await Promise.all([
      pool.query<{
        status: "open" | "drawn" | "archived";
        strategy: "auto" | "single_cycle" | "no_two_cycles";
        mode_used: "single_cycle" | "no_two_cycles" | null;
        join_open: boolean;
        wishlists_frozen: boolean;
        reveal_at: Date | string | null;
        budget_note: string | null;
        draw_version: number;
      }>(
        `SELECT status, strategy, mode_used, join_open, wishlists_frozen,
                reveal_at, budget_note, draw_version
         FROM event_state
         WHERE id = 1`,
      ),
      pool.query<{
        total_active: number;
        pending_joiners: number;
        wishlists_filled: number;
        matches_opened: number;
        gifts_bought: number;
        checked_in_count: number;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE active = TRUE)::int AS total_active,
           COUNT(*) FILTER (WHERE active = FALSE AND assignment_version = 0)::int AS pending_joiners,
           COUNT(*) FILTER (WHERE active = TRUE AND wishlist IS NOT NULL AND BTRIM(wishlist) <> '')::int AS wishlists_filled,
           COUNT(*) FILTER (WHERE active = TRUE AND assignment_version > 0 AND seen_version >= assignment_version)::int AS matches_opened,
           COUNT(*) FILTER (WHERE active = TRUE AND gift_bought = TRUE)::int AS gifts_bought,
           COUNT(*) FILTER (WHERE active = TRUE AND checked_in = TRUE)::int AS checked_in_count
         FROM participants`,
      ),
      pool.query<{
        id: string;
        name: string;
        email: string;
        created_at: Date | string;
        active: boolean;
        has_wishlist: boolean;
        match_opened: boolean;
        gift_bought: boolean;
        checked_in: boolean;
        assignment_version: number;
      }>(
        `SELECT
           p.id,
           p.name,
           u.email,
           p.created_at,
           p.active,
           (p.wishlist IS NOT NULL AND BTRIM(p.wishlist) <> '') AS has_wishlist,
           (p.assignment_version > 0 AND p.seen_version >= p.assignment_version) AS match_opened,
           p.gift_bought,
           p.checked_in,
           p.assignment_version
         FROM participants p
         INNER JOIN "user" u ON u.id = p.user_id
         ORDER BY p.created_at ASC, p.id ASC`,
      ),
      pool.query<{
        draw_version: number;
        reason: string;
        mode_used: string;
        created_at: Date | string;
      }>(
        `SELECT draw_version, reason, mode_used, created_at
         FROM assignment_history
         ORDER BY draw_version DESC
         LIMIT 20`,
      ),
    ]);

    return jsonNoStore({
      event: stateRes.rows[0] ?? null,
      metrics: metricsRes.rows[0] ?? {
        total_active: 0,
        pending_joiners: 0,
        wishlists_filled: 0,
        matches_opened: 0,
        gifts_bought: 0,
        checked_in_count: 0,
      },
      members: membersRes.rows,
      history: historyRes.rows,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
