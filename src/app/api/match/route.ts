import { jsonNoStore, requireSession } from "@/lib/auth-guards";
import { getPool } from "@/lib/db";
import { handleRouteError } from "@/lib/route-utils";

export async function GET(request: Request) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  try {
    const pool = getPool();
    const res = await pool.query<{
      status: "open" | "drawn" | "archived";
      reveal_at: Date | string | null;
      budget_note: string | null;
      now_ts: Date | string;
      participant_id: string | null;
      active: boolean | null;
      gift_bought: boolean | null;
      assignment_version: number | null;
      seen_version: number | null;
      receiver_name: string | null;
      receiver_branch_year: string | null;
      receiver_wishlist: string | null;
      receiver_photo_data_url: string | null;
    }>(
      `SELECT e.status, e.reveal_at, e.budget_note, NOW() AS now_ts,
              p.id AS participant_id, p.active, p.gift_bought,
              p.assignment_version, p.seen_version,
              r.name AS receiver_name,
              r.branch_year AS receiver_branch_year,
              r.wishlist AS receiver_wishlist,
              r.photo_data_url AS receiver_photo_data_url
       FROM event_state e
       LEFT JOIN participants p ON p.user_id = $1
       LEFT JOIN assignments a
         ON a.giver_id = p.id
        AND e.status = 'drawn'
        AND p.active = TRUE
        AND (e.reveal_at IS NULL OR NOW() >= e.reveal_at)
       LEFT JOIN participants r ON r.id = a.receiver_id
       WHERE e.id = 1`,
      [auth.user.id],
    );

    if (res.rows.length === 0) {
      return jsonNoStore({ error: "EVENT_NOT_INITIALIZED" }, { status: 500 });
    }
    const row = res.rows[0];
    if (!row.participant_id) {
      return jsonNoStore({
        status: row.status,
        joined: false,
        canReveal: false,
        reason: "NOT_JOINED",
      });
    }

    const revealUnlocked =
      row.status === "drawn" &&
      row.active === true &&
      (row.assignment_version ?? 0) > 0 &&
      (!row.reveal_at ||
        new Date(row.now_ts).getTime() >= new Date(row.reveal_at).getTime());

    // Zero-spoiler share payload never exposes receiver's name
    const sharePayload = {
      title: "XploR XR Secret Santa",
      text: "I'm officially in the XploR XR Secret Santa draw!",
    };

    if (!revealUnlocked || !row.receiver_name) {
      return jsonNoStore({
        status: row.status,
        joined: true,
        active: row.active,
        revealAt: row.reveal_at,
        budgetNote: row.budget_note,
        canReveal: false,
        reason:
          row.status === "archived"
            ? "EVENT_ARCHIVED"
            : !row.active
              ? "PENDING_LATE_JOINER"
              : row.status !== "drawn"
                ? "NOT_DRAWN"
                : "WAITING_FOR_REVEAL",
        sharePayload,
      });
    }

    const assignmentVersion = row.assignment_version ?? 0;
    const seenVersion = row.seen_version ?? 0;

    return jsonNoStore({
      status: row.status,
      joined: true,
      active: true,
      canReveal: true,
      shouldTriggerReveal: seenVersion < assignmentVersion,
      wasUpdated: assignmentVersion > 1,
      assignmentVersion,
      seenVersion,
      giftBought: Boolean(row.gift_bought),
      budgetNote: row.budget_note,
      revealAt: row.reveal_at,
      match: {
        name: row.receiver_name,
        branchYear: row.receiver_branch_year,
        wishlist: row.receiver_wishlist,
        photoDataUrl: row.receiver_photo_data_url,
      },
      sharePayload,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}
