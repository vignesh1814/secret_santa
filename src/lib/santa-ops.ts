import {
  withTransaction,
  type DbClientLike,
  type DbPoolLike,
} from "./db";
import {
  SolverError,
  addLateJoiner,
  findOrphanGiver,
  generateDraw,
  removeParticipant,
  repairAfterExclusionChange,
  type Exclusion,
  type ModeUsed,
  type RngFn,
  type Strategy,
} from "./santa-solver";

export class AppError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface EventStateRow {
  id: number;
  status: "open" | "drawn" | "archived";
  strategy: Strategy;
  mode_used: ModeUsed | null;
  join_code_hash: string;
  join_open: boolean;
  wishlists_frozen: boolean;
  reveal_at: Date | string | null;
  budget_note: string | null;
  draw_version: number;
}

interface ParticipantRow {
  id: string;
  user_id: string;
  name: string;
  active: boolean;
  gift_bought: boolean;
  assignment_version: number;
}

interface ExclusionRow {
  from_id: string;
  to_id: string;
  mutual: boolean;
}

interface AssignmentRow {
  giver_id: string;
  receiver_id: string;
}

interface HistoryRow {
  draw_version: number;
  reason: string;
  mode_used: ModeUsed;
  snapshot: Record<string, string>;
}

function buildWhatsappNudge(names: string[]): string {
  if (names.length === 0) return "";
  const list = names.join(", ");
  return `Hey ${list}! Quick XploR Secret Santa update — please reopen the portal to check your updated match. (Keep it secret!)`;
}

async function lockEventState(client: DbClientLike): Promise<EventStateRow> {
  const res = await client.query<EventStateRow>(
    `SELECT id, status, strategy, mode_used, join_code_hash, join_open, wishlists_frozen,
            reveal_at, budget_note, draw_version
     FROM event_state
     WHERE id = 1
     FOR UPDATE`,
  );
  if (res.rows.length === 0) {
    throw new AppError(500, "EVENT_NOT_INITIALIZED", "Event state is not initialized.");
  }
  return res.rows[0];
}

function assertExpectedDrawVersion(
  eventState: EventStateRow,
  expectedDrawVersion: number,
): void {
  if (eventState.draw_version !== expectedDrawVersion) {
    throw new AppError(
      409,
      "STALE_DRAW_VERSION",
      "Event state was modified in another tab or session. Refresh and retry.",
      { currentDrawVersion: eventState.draw_version },
    );
  }
}

async function loadParticipants(client: DbClientLike): Promise<ParticipantRow[]> {
  const res = await client.query<ParticipantRow>(
    `SELECT id, user_id, name, active, gift_bought, assignment_version
     FROM participants
     ORDER BY created_at ASC, id ASC`,
  );
  return res.rows;
}

async function loadExclusions(
  client: DbClientLike,
  allowedIds?: Set<string>,
): Promise<Exclusion[]> {
  const res = await client.query<ExclusionRow>(
    `SELECT from_id, to_id, mutual FROM exclusions`,
  );
  const out: Exclusion[] = [];
  for (const row of res.rows) {
    if (allowedIds && (!allowedIds.has(row.from_id) || !allowedIds.has(row.to_id))) {
      continue;
    }
    out.push({ from: row.from_id, to: row.to_id, mutual: row.mutual });
  }
  return out;
}

async function loadAssignmentsMap(
  client: DbClientLike,
): Promise<Record<string, string>> {
  const res = await client.query<AssignmentRow>(
    `SELECT giver_id, receiver_id FROM assignments`,
  );
  const map: Record<string, string> = {};
  for (const row of res.rows) {
    map[row.giver_id] = row.receiver_id;
  }
  return map;
}

async function replaceAssignments(
  client: DbClientLike,
  assignment: Record<string, string>,
): Promise<void> {
  await client.query(`DELETE FROM assignments`);
  const entries = Object.entries(assignment);
  if (entries.length === 0) return;
  const givers = entries.map(([g]) => g);
  const receivers = entries.map(([, r]) => r);
  await client.query(
    `INSERT INTO assignments (giver_id, receiver_id)
     SELECT * FROM UNNEST($1::text[], $2::text[])`,
    [givers, receivers],
  );
}

async function bumpChangedGivers(
  client: DbClientLike,
  changedGiverIds: string[],
): Promise<void> {
  if (changedGiverIds.length === 0) return;
  await client.query(
    `UPDATE participants
     SET assignment_version = assignment_version + 1,
         gift_bought = FALSE
     WHERE id = ANY($1::text[])`,
    [changedGiverIds],
  );
}

function handleSolverError(err: unknown): never {
  if (err instanceof SolverError) {
    const status =
      err.code === "PARTICIPANT_NOT_FOUND"
        ? 404
        : err.code === "LOCKED_EDGE_CONFLICT" ||
            err.code === "LOCKED_TARGET_DROPPED" ||
            err.code === "NO_VALID_DRAW" ||
            err.code === "BOXED_IN_PARTICIPANT"
          ? 409
          : 400;
    throw new AppError(status, err.code, err.message);
  }
  throw err;
}

function namesForIds(
  participants: ParticipantRow[],
  ids: string[],
): string[] {
  const byId = new Map(participants.map((p) => [p.id, p.name]));
  return ids.map((id) => byId.get(id) ?? "Unknown");
}

export async function runDrawOp(
  pool: DbPoolLike,
  params: {
    expectedDrawVersion: number;
    confirmRedraw?: boolean;
    strategy?: Strategy;
    rng?: RngFn;
  },
) {
  return withTransaction(pool, async (client) => {
    const state = await lockEventState(client);
    assertExpectedDrawVersion(state, params.expectedDrawVersion);

    if (state.status === "archived") {
      throw new AppError(409, "EVENT_ARCHIVED", "Cannot draw an archived event.");
    }
    if (state.status !== "open" && params.confirmRedraw !== true) {
      throw new AppError(
        409,
        "CONFIRM_REDRAW_REQUIRED",
        "A draw already exists. Pass confirmRedraw: true to overwrite.",
      );
    }

    const participants = await loadParticipants(client);
    const active = participants.filter((p) => p.active);
    const activeIds = active.map((p) => p.id);
    const activeSet = new Set(activeIds);
    const exclusions = await loadExclusions(client, activeSet);
    const strategy = params.strategy ?? state.strategy;

    const prevMap = state.status === "drawn" ? await loadAssignmentsMap(client) : {};

    let result;
    try {
      result = generateDraw(activeIds, exclusions, strategy, params.rng);
    } catch (err) {
      handleSolverError(err);
    }

    await replaceAssignments(client, result.assignment);

    let changedGiverIds: string[];
    if (state.status === "open") {
      await client.query(
        `UPDATE participants
         SET assignment_version = 1,
             seen_version = 0,
             gift_bought = FALSE
         WHERE id = ANY($1::text[])`,
        [activeIds],
      );
      changedGiverIds = [];
    } else {
      changedGiverIds = activeIds.filter(
        (id) => prevMap[id] !== result.assignment[id],
      );
      await bumpChangedGivers(client, changedGiverIds);
    }

    const nextVersion = state.draw_version + 1;
    await client.query(
      `UPDATE event_state
       SET status = 'drawn',
           strategy = $1,
           mode_used = $2,
           draw_version = $3
       WHERE id = 1 AND draw_version = $4`,
      [strategy, result.modeUsed, nextVersion, state.draw_version],
    );

    await client.query(
      `INSERT INTO assignment_history (draw_version, reason, mode_used, snapshot)
       VALUES ($1, 'initial_draw', $2, $3::jsonb)`,
      [nextVersion, result.modeUsed, JSON.stringify(result.assignment)],
    );

    const changedGiverNames = namesForIds(participants, changedGiverIds);
    return {
      drawVersion: nextVersion,
      modeUsed: result.modeUsed,
      truncated: result.truncated,
      warnings: result.warnings,
      changedGiverNames,
      whatsappNudge: buildWhatsappNudge(changedGiverNames),
    };
  });
}

export async function spliceLateJoinerOp(
  pool: DbPoolLike,
  params: {
    expectedDrawVersion: number;
    participantId: string;
    strategy?: Strategy;
    rng?: RngFn;
  },
) {
  return withTransaction(pool, async (client) => {
    const state = await lockEventState(client);
    assertExpectedDrawVersion(state, params.expectedDrawVersion);

    if (state.status !== "drawn") {
      throw new AppError(
        409,
        "DRAW_NOT_ACTIVE",
        "Late joiner splice is only available after the draw has run.",
      );
    }

    const participants = await loadParticipants(client);
    const target = participants.find((p) => p.id === params.participantId);
    if (!target) {
      throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Participant not found.");
    }
    if (target.active) {
      throw new AppError(
        409,
        "ALREADY_ACTIVE",
        "Participant is already active in the draw.",
      );
    }

    const active = participants.filter((p) => p.active);
    const combinedIds = new Set([...active.map((p) => p.id), target.id]);
    const exclusions = await loadExclusions(client, combinedIds);
    const currentMap = await loadAssignmentsMap(client);
    const lockedGiverIds = active.filter((p) => p.gift_bought).map((p) => p.id);
    const strategy = params.strategy ?? state.strategy;

    let result;
    try {
      result = addLateJoiner(
        currentMap,
        target.id,
        exclusions,
        lockedGiverIds,
        strategy,
        params.rng,
      );
    } catch (err) {
      handleSolverError(err);
    }

    await replaceAssignments(client, result.assignment);

    // Promote pending joiner to active; set assignment_version = 1 if brand new,
    // or increment if previously assigned in an older rolled-back state.
    await client.query(
      `UPDATE participants
       SET active = TRUE,
           gift_bought = FALSE,
           assignment_version = CASE WHEN assignment_version = 0 THEN 1 ELSE assignment_version + 1 END
       WHERE id = $1`,
      [target.id],
    );

    // Bump ONLY changed existing givers & reset gift_bought = FALSE
    await bumpChangedGivers(client, result.changedGiverIds);

    const nextVersion = state.draw_version + 1;
    await client.query(
      `UPDATE event_state
       SET strategy = $1,
           mode_used = $2,
           draw_version = $3
       WHERE id = 1 AND draw_version = $4`,
      [strategy, result.modeUsed, nextVersion, state.draw_version],
    );

    await client.query(
      `INSERT INTO assignment_history (draw_version, reason, mode_used, snapshot)
       VALUES ($1, 'late_joiner', $2, $3::jsonb)`,
      [nextVersion, result.modeUsed, JSON.stringify(result.assignment)],
    );

    const changedGiverNames = namesForIds(participants, result.changedGiverIds);
    return {
      drawVersion: nextVersion,
      modeUsed: result.modeUsed,
      splicedName: target.name,
      changedGiverNames,
      truncated: result.truncated,
      warnings: result.warnings,
      whatsappNudge: buildWhatsappNudge(changedGiverNames),
    };
  });
}

export async function removeOrDeleteUserOp(
  pool: DbPoolLike,
  params: {
    expectedDrawVersion: number;
    participantId: string;
    revealLockedGiver?: boolean;
    strategy?: Strategy;
    rng?: RngFn;
  },
) {
  return withTransaction(pool, async (client) => {
    const state = await lockEventState(client);
    assertExpectedDrawVersion(state, params.expectedDrawVersion);

    if (state.status === "archived") {
      throw new AppError(409, "EVENT_ARCHIVED", "Event is archived.");
    }

    const participants = await loadParticipants(client);
    const target = participants.find((p) => p.id === params.participantId);
    if (!target) {
      throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Participant not found.");
    }

    if (state.status === "open") {
      // Pre-draw duplicate cleanup: hard-delete Better Auth user (cascades session/account/participant/exclusions).
      await client.query(`DELETE FROM "user" WHERE id = $1`, [target.user_id]);
      const nextVersion = state.draw_version + 1;
      await client.query(
        `UPDATE event_state SET draw_version = $1 WHERE id = 1 AND draw_version = $2`,
        [nextVersion, state.draw_version],
      );
      return {
        action: "hard_deleted" as const,
        drawVersion: nextVersion,
        deletedName: target.name,
        changedGiverNames: [] as string[],
        whatsappNudge: "",
      };
    }

    // Post-draw path: if already inactive, return safely without disturbing history
    if (!target.active) {
      return {
        action: "already_inactive" as const,
        drawVersion: state.draw_version,
        deletedName: target.name,
        changedGiverNames: [] as string[],
        whatsappNudge: "",
      };
    }

    const active = participants.filter((p) => p.active);
    const activeSet = new Set(active.map((p) => p.id));
    const exclusions = await loadExclusions(client, activeSet);
    const currentMap = await loadAssignmentsMap(client);
    const lockedGiverIds = active.filter((p) => p.gift_bought).map((p) => p.id);
    const strategy = params.strategy ?? state.strategy;

    let result;
    try {
      result = removeParticipant(
        currentMap,
        target.id,
        exclusions,
        lockedGiverIds,
        strategy,
        params.rng,
      );
    } catch (err) {
      if (err instanceof SolverError && err.code === "LOCKED_TARGET_DROPPED") {
        if (params.revealLockedGiver === true) {
          const orphanId = findOrphanGiver(currentMap, target.id);
          const orphanName = orphanId
            ? (participants.find((p) => p.id === orphanId)?.name ?? "Unknown")
            : "Unknown";
          throw new AppError(
            409,
            "LOCKED_TARGET_DROPPED",
            "Cannot remove this participant because a locked giver is assigned to them.",
            { lockedGiverName: orphanName },
          );
        }
        // Strictly blind by default — zero identity leaked.
        throw new AppError(
          409,
          "LOCKED_TARGET_DROPPED",
          "Cannot remove this participant because a locked giver is assigned to them.",
        );
      }
      handleSolverError(err);
    }

    await replaceAssignments(client, result.assignment);

    await client.query(
      `UPDATE participants
       SET active = FALSE,
           gift_bought = FALSE
       WHERE id = $1`,
      [target.id],
    );

    await bumpChangedGivers(client, result.changedGiverIds);

    const nextVersion = state.draw_version + 1;
    await client.query(
      `UPDATE event_state
       SET strategy = $1,
           mode_used = $2,
           draw_version = $3
       WHERE id = 1 AND draw_version = $4`,
      [strategy, result.modeUsed, nextVersion, state.draw_version],
    );

    await client.query(
      `INSERT INTO assignment_history (draw_version, reason, mode_used, snapshot)
       VALUES ($1, 'dropout', $2, $3::jsonb)`,
      [nextVersion, result.modeUsed, JSON.stringify(result.assignment)],
    );

    const changedGiverNames = namesForIds(participants, result.changedGiverIds);
    return {
      action: "repaired_and_deactivated" as const,
      drawVersion: nextVersion,
      modeUsed: result.modeUsed,
      deletedName: target.name,
      changedGiverNames,
      truncated: result.truncated,
      warnings: result.warnings,
      whatsappNudge: buildWhatsappNudge(changedGiverNames),
    };
  });
}

export async function updateExclusionsOp(
  pool: DbPoolLike,
  params: {
    expectedDrawVersion: number;
    action: "add" | "remove";
    fromId: string;
    toId: string;
    mutual: boolean;
    strategy?: Strategy;
    rng?: RngFn;
  },
) {
  if (params.fromId === params.toId) {
    throw new AppError(400, "INVALID_EXCLUSION", "Cannot exclude a participant from themselves.");
  }

  return withTransaction(pool, async (client) => {
    const state = await lockEventState(client);
    assertExpectedDrawVersion(state, params.expectedDrawVersion);

    if (state.status === "archived") {
      throw new AppError(409, "EVENT_ARCHIVED", "Event is archived.");
    }

    const participants = await loadParticipants(client);
    const byId = new Set(participants.map((p) => p.id));
    if (!byId.has(params.fromId) || !byId.has(params.toId)) {
      throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Participant not found.");
    }

    if (params.action === "add") {
      await client.query(
        `INSERT INTO exclusions (from_id, to_id, mutual)
         VALUES ($1, $2, $3)
         ON CONFLICT (from_id, to_id) DO UPDATE SET mutual = EXCLUDED.mutual`,
        [params.fromId, params.toId, params.mutual],
      );
    } else {
      if (params.mutual) {
        await client.query(
          `DELETE FROM exclusions
           WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1)`,
          [params.fromId, params.toId],
        );
      } else {
        await client.query(
          `DELETE FROM exclusions WHERE from_id = $1 AND to_id = $2`,
          [params.fromId, params.toId],
        );
      }
    }

    if (state.status === "open") {
      const nextVersion = state.draw_version + 1;
      await client.query(
        `UPDATE event_state SET draw_version = $1 WHERE id = 1 AND draw_version = $2`,
        [nextVersion, state.draw_version],
      );
      return {
        drawVersion: nextVersion,
        repaired: false,
        changedGiverNames: [] as string[],
        warnings: [] as string[],
        truncated: false,
        whatsappNudge: "",
      };
    }

    // Post-draw: run repairAfterExclusionChange against active pool
    const active = participants.filter((p) => p.active);
    const activeSet = new Set(active.map((p) => p.id));
    const exclusions = await loadExclusions(client, activeSet);
    const currentMap = await loadAssignmentsMap(client);
    const lockedGiverIds = active.filter((p) => p.gift_bought).map((p) => p.id);
    const strategy = params.strategy ?? state.strategy;

    let result;
    try {
      result = repairAfterExclusionChange(
        currentMap,
        exclusions,
        lockedGiverIds,
        strategy,
        params.rng,
      );
    } catch (err) {
      handleSolverError(err);
    }

    const repaired = result.changedGiverIds.length > 0;
    const nextVersion = state.draw_version + 1;

    if (repaired) {
      await replaceAssignments(client, result.assignment);
      await bumpChangedGivers(client, result.changedGiverIds);
      await client.query(
        `INSERT INTO assignment_history (draw_version, reason, mode_used, snapshot)
         VALUES ($1, 'exclusion_repair', $2, $3::jsonb)`,
        [nextVersion, result.modeUsed, JSON.stringify(result.assignment)],
      );
    }

    await client.query(
      `UPDATE event_state
       SET strategy = $1,
           mode_used = $2,
           draw_version = $3
       WHERE id = 1 AND draw_version = $4`,
      [strategy, result.modeUsed, nextVersion, state.draw_version],
    );

    const changedGiverNames = namesForIds(participants, result.changedGiverIds);
    return {
      drawVersion: nextVersion,
      modeUsed: result.modeUsed,
      repaired,
      changedGiverNames,
      warnings: result.warnings,
      truncated: result.truncated,
      whatsappNudge: buildWhatsappNudge(changedGiverNames),
    };
  });
}

export async function rollbackOp(
  pool: DbPoolLike,
  params: {
    expectedDrawVersion: number;
    targetDrawVersion?: number;
  },
) {
  return withTransaction(pool, async (client) => {
    const state = await lockEventState(client);
    assertExpectedDrawVersion(state, params.expectedDrawVersion);

    if (state.status !== "drawn") {
      throw new AppError(409, "NO_ACTIVE_DRAW", "Rollback is only available while draw is active.");
    }

    let targetRes;
    if (params.targetDrawVersion !== undefined) {
      targetRes = await client.query<HistoryRow>(
        `SELECT draw_version, reason, mode_used, snapshot
         FROM assignment_history
         WHERE draw_version = $1`,
        [params.targetDrawVersion],
      );
    } else {
      targetRes = await client.query<HistoryRow>(
        `SELECT draw_version, reason, mode_used, snapshot
         FROM assignment_history
         ORDER BY draw_version DESC
         LIMIT 1 OFFSET 1`,
      );
    }

    if (targetRes.rows.length === 0) {
      throw new AppError(409, "NO_ROLLBACK_SNAPSHOT", "No previous snapshot available to roll back to.");
    }

    const targetRow = targetRes.rows[0];
    const nextMap: Record<string, string> = targetRow.snapshot;
    const snapshotKeys = Object.keys(nextMap);
    if (snapshotKeys.length < 3) {
      throw new AppError(409, "INVALID_SNAPSHOT", "Rollback snapshot is invalid.");
    }

    const participants = await loadParticipants(client);
    const prevMap = await loadAssignmentsMap(client);

    // Determine givers whose target changed relative to current state
    const changedGiverIds = snapshotKeys.filter(
      (giverId) => prevMap[giverId] !== nextMap[giverId],
    );

    await replaceAssignments(client, nextMap);

    // Atomically sync participants.active = (id IN snapshot_keys)
    await client.query(
      `UPDATE participants
       SET active = (id = ANY($1::text[]))`,
      [snapshotKeys],
    );

    // Bump assignment_version and reset gift_bought = FALSE only for diffs
    await bumpChangedGivers(client, changedGiverIds);

    // Ensure anyone in snapshot with assignment_version = 0 gets at least 1
    await client.query(
      `UPDATE participants
       SET assignment_version = 1
       WHERE id = ANY($1::text[]) AND assignment_version = 0`,
      [snapshotKeys],
    );

    // Any participant deactivated by rollback should have gift_bought reset
    await client.query(
      `UPDATE participants
       SET gift_bought = FALSE
       WHERE NOT (id = ANY($1::text[]))`,
      [snapshotKeys],
    );

    const nextVersion = state.draw_version + 1;
    await client.query(
      `UPDATE event_state
       SET mode_used = $1,
           draw_version = $2
       WHERE id = 1 AND draw_version = $3`,
      [targetRow.mode_used, nextVersion, state.draw_version],
    );

    await client.query(
      `INSERT INTO assignment_history (draw_version, reason, mode_used, snapshot)
       VALUES ($1, 'rollback', $2, $3::jsonb)`,
      [nextVersion, targetRow.mode_used, JSON.stringify(nextMap)],
    );

    const changedGiverNames = namesForIds(participants, changedGiverIds);
    return {
      drawVersion: nextVersion,
      restoredFromVersion: targetRow.draw_version,
      modeUsed: targetRow.mode_used,
      changedGiverNames,
      whatsappNudge: buildWhatsappNudge(changedGiverNames),
    };
  });
}

export async function wipeEventOp(
  pool: DbPoolLike,
  params: { expectedDrawVersion: number },
) {
  return withTransaction(pool, async (client) => {
    const state = await lockEventState(client);
    assertExpectedDrawVersion(state, params.expectedDrawVersion);

    await client.query(`DELETE FROM assignments`);
    await client.query(`DELETE FROM exclusions`);
    await client.query(`DELETE FROM assignment_history`);
    await client.query(
      `UPDATE participants
       SET wishlist = NULL,
           photo_data_url = NULL,
           gift_bought = FALSE,
           assignment_version = 0,
           seen_version = 0`,
    );

    const nextVersion = state.draw_version + 1;
    await client.query(
      `UPDATE event_state
       SET status = 'archived',
           mode_used = NULL,
           join_open = FALSE,
           wishlists_frozen = TRUE,
           draw_version = $1
       WHERE id = 1 AND draw_version = $2`,
      [nextVersion, state.draw_version],
    );

    return {
      status: "archived" as const,
      drawVersion: nextVersion,
    };
  });
}
