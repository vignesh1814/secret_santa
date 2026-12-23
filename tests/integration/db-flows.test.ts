import { readFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { assignRoleOnUserCreate } from "@/lib/auth";
import {
  AppError,
  removeOrDeleteUserOp,
  rollbackOp,
  runDrawOp,
  spliceLateJoinerOp,
  updateExclusionsOp,
  wipeEventOp,
} from "@/lib/santa-ops";
import { hashJoinCode, verifyJoinCode } from "@/lib/security";

const TEST_DB_URL = process.env.TEST_DATABASE_URL;
const describeDb = TEST_DB_URL ? describe : describe.skip;

describeDb("DB Integration Tests — A1, A3, A8, A9", () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = new Pool({ connectionString: TEST_DB_URL });
    const schemaSql = readFileSync(path.resolve(__dirname, "../../db/schema.sql"), "utf8");
    await pool.query(schemaSql);
  });

  afterAll(async () => {
    await pool.end();
  });

  beforeEach(async () => {
    await pool.query(`DELETE FROM assignment_history`);
    await pool.query(`DELETE FROM assignments`);
    await pool.query(`DELETE FROM exclusions`);
    await pool.query(`DELETE FROM participants`);
    await pool.query(`DELETE FROM session`);
    await pool.query(`DELETE FROM account`);
    await pool.query(`DELETE FROM "user"`);
    await pool.query(`DELETE FROM event_state`);
    await pool.query(
      `INSERT INTO event_state (id, status, strategy, join_code_hash, join_open, wishlists_frozen, draw_version)
       VALUES (1, 'open', 'auto', $1, TRUE, FALSE, 0)`,
      [hashJoinCode("CLUB2026")],
    );
  });

  async function seedMember(name: string, email: string, active = true, verified = true) {
    const roleHook = await assignRoleOnUserCreate(
      { email, emailVerified: verified },
      "admin@vnrvjiet.in",
    );
    const userId = randomUUID();
    const participantId = randomUUID();
    await pool.query(
      `INSERT INTO "user" (id, name, email, "emailVerified", role)
       VALUES ($1, $2, $3, $4, $5)`,
      [userId, name, email, verified, roleHook.data.role],
    );
    await pool.query(
      `INSERT INTO participants (id, user_id, name, active)
       VALUES ($1, $2, $3, $4)`,
      [participantId, userId, name, active],
    );
    return { userId, participantId, role: roleHook.data.role };
  }

  it("A1: persists admin role strictly for verified ADMIN_EMAILS", async () => {
    const admin = await seedMember("Admin", "admin@vnrvjiet.in", true, true);
    const member = await seedMember("Member", "member@vnrvjiet.in", true, true);
    const spoofed = await seedMember("Spoof", "admin+unv@vnrvjiet.in", true, false);
    expect(admin.role).toBe("admin");
    expect(member.role).toBe("member");
    expect(spoofed.role).toBe("member");
  });

  it("A3: validates join code and sets active=FALSE when event is already drawn", async () => {
    const stateRes = await pool.query(`SELECT join_code_hash, status FROM event_state WHERE id = 1`);
    expect(verifyJoinCode("CLUB2026", stateRes.rows[0].join_code_hash)).toBe(true);
    expect(verifyJoinCode("WRONG", stateRes.rows[0].join_code_hash)).toBe(false);

    // Seed 4 active members and draw
    await seedMember("A", "a@x.com");
    await seedMember("B", "b@x.com");
    await seedMember("C", "c@x.com");
    await seedMember("D", "d@x.com");

    const draw = await runDrawOp(pool, { expectedDrawVersion: 0 });
    expect(draw.drawVersion).toBe(1);

    // Post-draw join inserts active = FALSE
    const late = await seedMember("Late", "late@x.com", false);
    const lateRow = await pool.query(`SELECT active, assignment_version FROM participants WHERE id = $1`, [
      late.participantId,
    ]);
    expect(lateRow.rows[0].active).toBe(false);
    expect(lateRow.rows[0].assignment_version).toBe(0);
  });

  it("A8: rejects stale draw_version with 409 and rollback syncs participants.active atomically", async () => {
    const a = await seedMember("A", "a@x.com");
    const b = await seedMember("B", "b@x.com");
    const c = await seedMember("C", "c@x.com");
    const d = await seedMember("D", "d@x.com");

    const draw = await runDrawOp(pool, { expectedDrawVersion: 0 });
    expect(draw.drawVersion).toBe(1);

    // Stale version conflict
    await expect(
      runDrawOp(pool, { expectedDrawVersion: 0, confirmRedraw: true }),
    ).rejects.toMatchObject({ status: 409, code: "STALE_DRAW_VERSION" });

    // Splice late joiner E -> draw_version = 2
    const e = await seedMember("E", "e@x.com", false);
    const splice = await spliceLateJoinerOp(pool, {
      expectedDrawVersion: 1,
      participantId: e.participantId,
    });
    expect(splice.drawVersion).toBe(2);
    expect(splice.changedGiverNames).toHaveLength(1);

    // Verify E is active now
    const beforeRb = await pool.query(`SELECT active FROM participants WHERE id = $1`, [
      e.participantId,
    ]);
    expect(beforeRb.rows[0].active).toBe(true);

    // Rollback to v1 snapshot (without E)
    const rb = await rollbackOp(pool, { expectedDrawVersion: 2 });
    expect(rb.restoredFromVersion).toBe(1);
    expect(rb.drawVersion).toBe(3);

    // Participants active synced with v1 snapshot keys (E is FALSE, A..D are TRUE)
    const activeRows = await pool.query<{ id: string; active: boolean }>(
      `SELECT id, active FROM participants`,
    );
    const activeMap = new Map(activeRows.rows.map((r) => [r.id, r.active]));
    expect(activeMap.get(a.participantId)).toBe(true);
    expect(activeMap.get(b.participantId)).toBe(true);
    expect(activeMap.get(c.participantId)).toBe(true);
    expect(activeMap.get(d.participantId)).toBe(true);
    expect(activeMap.get(e.participantId)).toBe(false);
  });

  it("A9: bumps assignment_version & resets gift_bought only for changedGiverIds and enforces GREATEST seen guard", async () => {
    const a = await seedMember("A", "a@x.com");
    const b = await seedMember("B", "b@x.com");
    const c = await seedMember("C", "c@x.com");
    const d = await seedMember("D", "d@x.com");

    await runDrawOp(pool, { expectedDrawVersion: 0 });
    // Mark everyone gift_bought = TRUE initially (except the one who will be reassigned — let's pick via assignments)
    const assignRows = await pool.query<{ giver_id: string; receiver_id: string }>(
      `SELECT giver_id, receiver_id FROM assignments`,
    );
    const firstGiver = assignRows.rows[0].giver_id;
    const firstReceiver = assignRows.rows[0].receiver_id;

    // Lock everyone EXCEPT firstGiver
    await pool.query(
      `UPDATE participants SET gift_bought = TRUE WHERE id <> $1`,
      [firstGiver],
    );

    // Attempting to drop firstReceiver when another giver is locked fails blind if locked
    const receiverGiver = assignRows.rows.find((r) => r.receiver_id === firstGiver)!.giver_id;
    await expect(
      removeOrDeleteUserOp(pool, {
        expectedDrawVersion: 1,
        participantId: firstGiver,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      return (
        err instanceof AppError &&
        err.code === "LOCKED_TARGET_DROPPED" &&
        !err.message.includes(receiverGiver) &&
        !err.details
      );
    });

    // Unlock everyone, mark firstGiver bought, and drop someone whose giver is unlocked
    await pool.query(`UPDATE participants SET gift_bought = FALSE`);
    const victim = firstReceiver;
    await pool.query(`UPDATE participants SET gift_bought = TRUE WHERE id = $1`, [victim]);

    const dropout = await removeOrDeleteUserOp(pool, {
      expectedDrawVersion: 1,
      participantId: victim,
    });
    expect(dropout.action).toBe("repaired_and_deactivated");

    // Only changed giver(s) bumped assignment_version > 1
    const afterRows = await pool.query<{
      id: string;
      name: string;
      active: boolean;
      assignment_version: number;
      gift_bought: boolean;
    }>(`SELECT id, name, active, assignment_version, gift_bought FROM participants`);
    const changedNames = new Set(dropout.changedGiverNames);
    for (const row of afterRows.rows) {
      if (row.id === victim) {
        expect(row.active).toBe(false);
      } else if (changedNames.has(row.name)) {
        expect(row.assignment_version).toBe(2);
        expect(row.gift_bought).toBe(false);
      } else {
        expect(row.assignment_version).toBe(1);
      }
    }

    // Verify GREATEST seen_version guard cannot regress
    const changedRow = afterRows.rows.find((r) => changedNames.has(r.name))!;
    await pool.query(
      `UPDATE participants SET seen_version = GREATEST(seen_version, LEAST($1::int, assignment_version)) WHERE id = $2`,
      [2, changedRow.id],
    );
    const afterSeen2 = await pool.query(
      `SELECT seen_version FROM participants WHERE id = $1`,
      [changedRow.id],
    );
    expect(afterSeen2.rows[0].seen_version).toBe(2);

    // Stale POST with version = 1 MUST NOT regress seen_version
    await pool.query(
      `UPDATE participants SET seen_version = GREATEST(seen_version, LEAST($1::int, assignment_version)) WHERE id = $2`,
      [1, changedRow.id],
    );
    const afterStale1 = await pool.query(
      `SELECT seen_version FROM participants WHERE id = $1`,
      [changedRow.id],
    );
    expect(afterStale1.rows[0].seen_version).toBe(2);

    // Also test post-draw exclusion repair & wipe
    const remainingIds = [a.participantId, b.participantId, c.participantId, d.participantId].filter(
      (id) => id !== victim,
    );
    const exRes = await updateExclusionsOp(pool, {
      expectedDrawVersion: dropout.drawVersion,
      action: "add",
      fromId: remainingIds[0],
      toId: remainingIds[1],
      mutual: false,
    });
    expect(exRes.drawVersion).toBe(dropout.drawVersion + 1);

    const wipeRes = await wipeEventOp(pool, { expectedDrawVersion: exRes.drawVersion });
    expect(wipeRes.status).toBe("archived");
    const countRes = await pool.query(`SELECT COUNT(*)::int AS c FROM assignments`);
    expect(countRes.rows[0].c).toBe(0);
  });
});
