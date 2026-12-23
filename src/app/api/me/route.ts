import { z } from "zod";
import { jsonNoStore, requireSession } from "@/lib/auth-guards";
import { getPool, withTransaction } from "@/lib/db";
import { handleRouteError, readJsonBody } from "@/lib/route-utils";
import { AppError } from "@/lib/santa-ops";
import { validateWebpPhotoDataUrl } from "@/lib/security";

const patchMeSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  branch_year: z.string().trim().max(80).nullable().optional(),
  wishlist: z.string().trim().max(1500).nullable().optional(),
  photo_data_url: z.string().nullable().optional(),
  gift_bought: z.literal(true).optional(),
});

export async function GET(request: Request) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  try {
    const pool = getPool();
    const stateRes = await pool.query<{
      status: "open" | "drawn" | "archived";
      wishlists_frozen: boolean;
      reveal_at: Date | string | null;
      budget_note: string | null;
      join_open: boolean;
    }>(
      `SELECT status, wishlists_frozen, reveal_at, budget_note, join_open
       FROM event_state
       WHERE id = 1`,
    );

    const participantRes = await pool.query<{
      id: string;
      name: string;
      branch_year: string | null;
      wishlist: string | null;
      photo_data_url: string | null;
      active: boolean;
      gift_bought: boolean;
      checked_in: boolean;
      assignment_version: number;
      seen_version: number;
      created_at: Date | string;
    }>(
      `SELECT id, name, branch_year, wishlist, photo_data_url, active,
              gift_bought, checked_in, assignment_version, seen_version, created_at
       FROM participants
       WHERE user_id = $1`,
      [auth.user.id],
    );

    const eventState = stateRes.rows[0] ?? null;
    const participant = participantRes.rows[0] ?? null;

    return jsonNoStore({
      user: {
        id: auth.user.id,
        name: auth.user.name,
        email: auth.user.email,
        role: auth.user.role,
      },
      event: eventState,
      participant,
    });
  } catch (err) {
    return handleRouteError(err);
  }
}

export async function PATCH(request: Request) {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;

  try {
    const body = patchMeSchema.parse(await readJsonBody(request));

    if (body.photo_data_url !== undefined && body.photo_data_url !== null) {
      const photoCheck = validateWebpPhotoDataUrl(body.photo_data_url);
      if (!photoCheck.ok) {
        throw new AppError(400, "INVALID_PHOTO", photoCheck.error ?? "Invalid WebP photo.");
      }
    }

    const pool = getPool();
    const updated = await withTransaction(pool, async (client) => {
      const stateRes = await client.query<{
        status: "open" | "drawn" | "archived";
        wishlists_frozen: boolean;
        reveal_at: Date | string | null;
        now_ts: Date | string;
      }>(
        `SELECT status, wishlists_frozen, reveal_at, NOW() AS now_ts
         FROM event_state
         WHERE id = 1
         FOR SHARE`,
      );
      if (stateRes.rows.length === 0) {
        throw new AppError(500, "EVENT_NOT_INITIALIZED", "Event is not initialized.");
      }
      const state = stateRes.rows[0];

      const pRes = await client.query<{
        id: string;
        active: boolean;
        gift_bought: boolean;
        assignment_version: number;
      }>(
        `SELECT id, active, gift_bought, assignment_version
         FROM participants
         WHERE user_id = $1
         FOR UPDATE`,
        [auth.user.id],
      );
      if (pRes.rows.length === 0) {
        throw new AppError(404, "NOT_JOINED", "Join the event with a club code first.");
      }
      const participant = pRes.rows[0];

      const editingProfile =
        body.name !== undefined ||
        body.branch_year !== undefined ||
        body.wishlist !== undefined ||
        body.photo_data_url !== undefined;

      if (editingProfile) {
        if (state.status !== "open" || state.wishlists_frozen) {
          throw new AppError(
            403,
            "PROFILE_FROZEN",
            "Profile and wishlist editing is locked.",
          );
        }
      }

      if (body.gift_bought === true) {
        const revealed =
          state.status === "drawn" &&
          participant.active &&
          participant.assignment_version > 0 &&
          (!state.reveal_at ||
            new Date(state.now_ts).getTime() >= new Date(state.reveal_at).getTime());
        if (!revealed) {
          throw new AppError(
            403,
            "MATCH_NOT_REVEALED",
            "Cannot mark gift as bought before your match is revealed.",
          );
        }
      }

      const sets: string[] = [];
      const values: unknown[] = [];
      let idx = 1;

      if (body.name !== undefined) {
        sets.push(`name = $${idx++}`);
        values.push(body.name);
      }
      if (body.branch_year !== undefined) {
        sets.push(`branch_year = $${idx++}`);
        values.push(body.branch_year);
      }
      if (body.wishlist !== undefined) {
        sets.push(`wishlist = $${idx++}`);
        values.push(body.wishlist);
      }
      if (body.photo_data_url !== undefined) {
        sets.push(`photo_data_url = $${idx++}`);
        values.push(body.photo_data_url);
      }
      if (body.gift_bought === true) {
        sets.push(`gift_bought = TRUE`);
      }

      if (sets.length === 0) {
        throw new AppError(400, "NO_UPDATES", "No fields provided to update.");
      }

      values.push(participant.id);
      const out = await client.query(
        `UPDATE participants
         SET ${sets.join(", ")}
         WHERE id = $${idx}
         RETURNING id, name, branch_year, wishlist, photo_data_url, active,
                   gift_bought, checked_in, assignment_version, seen_version`,
        values,
      );
      return out.rows[0];
    });

    return jsonNoStore({ participant: updated });
  } catch (err) {
    return handleRouteError(err);
  }
}
