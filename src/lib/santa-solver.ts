import { randomInt } from "node:crypto";

export type Strategy = "auto" | "single_cycle" | "no_two_cycles";
export type ModeUsed = "single_cycle" | "no_two_cycles";

export interface Exclusion {
  from: string;
  to: string;
  mutual?: boolean;
}

export interface SolveResult {
  assignment: Record<string, string>;
  modeUsed: ModeUsed;
  changedGiverIds: string[];
  truncated: boolean;
  warnings: string[];
}

export type SolverErrorCode =
  | "TOO_FEW_PARTICIPANTS"
  | "BOXED_IN_PARTICIPANT"
  | "INVALID_ASSIGNMENT_INPUT"
  | "DUPLICATE_PARTICIPANT"
  | "PARTICIPANT_NOT_FOUND"
  | "LOCKED_EDGE_CONFLICT"
  | "LOCKED_TARGET_DROPPED"
  | "NO_VALID_DRAW";

export class SolverError extends Error {
  public readonly code: SolverErrorCode;

  constructor(code: SolverErrorCode, message?: string) {
    super(message ?? code);
    this.name = "SolverError";
    this.code = code;
  }
}

export type RngFn = (max: number) => number;

export interface SolverTelemetry {
  dfsCalls: number;
  tierUsed: string;
}

export interface SolverOptions {
  stepBudget?: number;
  telemetry?: SolverTelemetry;
}

const DEFAULT_STEP_BUDGET = 300_000;
const TIER1_SHUFFLE_LIMIT = 3_000;
const TIER2_WARNSDORFF_RESTARTS = 200;
const TIER2_WARNSDORFF_STEPS_PER_RESTART = 20_000;

function defaultRng(max: number): number {
  if (max <= 1) return 0;
  return randomInt(0, max);
}

/**
 * Fast deterministic PRNG (Mulberry32) seeded once from `rng` so hot DFS loops
 * never incur per-node `crypto.randomInt` overhead while staying CSPRNG-seeded
 * in production and deterministic in tests.
 */
function createFastRng(seedRng: RngFn): RngFn {
  let state = (seedRng(0x7fffffff) ^ 0x9e3779b9) >>> 0;
  if (state === 0) state = 0x6d2b79f5;
  return (max: number): number => {
    if (max <= 1) return 0;
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const u32 = (t ^ (t >>> 14)) >>> 0;
    return u32 % max;
  };
}

function shuffleInPlace<T>(arr: T[], rng: RngFn): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

interface GraphContext {
  ids: string[];
  n: number;
  indexOf: Map<string, number>;
  allowed: boolean[][];
  outAdj: number[][];
  inDeg: number[];
  outDeg: number[];
  warnings: string[];
}

function buildExclusionPairs(
  exclusions: readonly Exclusion[],
  idSet: Set<string>,
): Array<[string, string]> {
  const pairs: Array<[string, string]> = [];
  for (const ex of exclusions) {
    if (!idSet.has(ex.from) || !idSet.has(ex.to) || ex.from === ex.to) continue;
    pairs.push([ex.from, ex.to]);
    if (ex.mutual !== false) {
      pairs.push([ex.to, ex.from]);
    }
  }
  return pairs;
}

function buildGraph(ids: string[], exclusions: readonly Exclusion[]): GraphContext {
  const n = ids.length;
  if (n < 3) {
    throw new SolverError(
      "TOO_FEW_PARTICIPANTS",
      "At least 3 active participants are required.",
    );
  }

  const indexOf = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    if (indexOf.has(ids[i])) {
      throw new SolverError(
        "DUPLICATE_PARTICIPANT",
        "Duplicate participant ID in input.",
      );
    }
    indexOf.set(ids[i], i);
  }

  const idSet = new Set(ids);
  const allowed: boolean[][] = Array.from({ length: n }, () =>
    Array<boolean>(n).fill(true),
  );
  for (let i = 0; i < n; i++) {
    allowed[i][i] = false;
  }

  const pairs = buildExclusionPairs(exclusions, idSet);
  for (const [from, to] of pairs) {
    const u = indexOf.get(from);
    const v = indexOf.get(to);
    if (u !== undefined && v !== undefined) {
      allowed[u][v] = false;
    }
  }

  const outAdj: number[][] = Array.from({ length: n }, () => []);
  const outDeg = new Array<number>(n).fill(0);
  const inDeg = new Array<number>(n).fill(0);

  for (let u = 0; u < n; u++) {
    for (let v = 0; v < n; v++) {
      if (allowed[u][v]) {
        outAdj[u].push(v);
        outDeg[u]++;
        inDeg[v]++;
      }
    }
  }

  for (let u = 0; u < n; u++) {
    if (outDeg[u] === 0 || inDeg[u] === 0) {
      throw new SolverError(
        "BOXED_IN_PARTICIPANT",
        "At least one participant has no valid incoming or outgoing match.",
      );
    }
  }

  const warnings: string[] = [];
  const activeExclusionsCount = pairs.length;
  const hasForcedDegree = outDeg.some((d) => d === 1) || inDeg.some((d) => d === 1);
  if ((n === 3 && activeExclusionsCount > 0) || hasForcedDegree) {
    warnings.push(
      "Forced deduction risk: exclusions leave a participant with only one possible match or a 3-person restricted pool.",
    );
  }

  return { ids, n, indexOf, allowed, outAdj, inDeg, outDeg, warnings };
}

function validateCurrentBijection(current: Record<string, string>): string[] {
  const keys = Object.keys(current);
  if (keys.length < 3) {
    throw new SolverError(
      "TOO_FEW_PARTICIPANTS",
      "Current assignment must contain at least 3 participants.",
    );
  }
  const keySet = new Set(keys);
  const seenReceivers = new Set<string>();
  for (const g of keys) {
    const r = current[g];
    if (typeof r !== "string" || !keySet.has(r)) {
      throw new SolverError(
        "INVALID_ASSIGNMENT_INPUT",
        "Assignment receiver is missing or outside the participant set.",
      );
    }
    if (r === g) {
      throw new SolverError(
        "INVALID_ASSIGNMENT_INPUT",
        "Assignment contains a self-loop.",
      );
    }
    if (seenReceivers.has(r)) {
      throw new SolverError(
        "INVALID_ASSIGNMENT_INPUT",
        "Assignment is not a bijection.",
      );
    }
    seenReceivers.add(r);
  }
  for (const g of keys) {
    const r = current[g];
    if (current[r] === g) {
      throw new SolverError(
        "INVALID_ASSIGNMENT_INPUT",
        "Assignment contains a 2-cycle.",
      );
    }
  }
  return keys;
}

function isSingleCycleMap(assignment: Record<string, string>): boolean {
  const keys = Object.keys(assignment);
  if (keys.length === 0) return false;
  let cur = keys[0];
  let visited = 0;
  const seen = new Set<string>();
  while (!seen.has(cur)) {
    seen.add(cur);
    cur = assignment[cur];
    visited++;
    if (cur === undefined) return false;
  }
  return visited === keys.length && cur === keys[0];
}

function arrayToRecord(ids: string[], cur: number[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < ids.length; i++) {
    out[ids[i]] = ids[cur[i]];
  }
  return out;
}

function computeChangedGiverIds(
  next: Record<string, string>,
  previous?: Record<string, string>,
): string[] {
  if (!previous) return [];
  const changed: string[] = [];
  for (const giver of Object.keys(next)) {
    if (previous[giver] !== undefined && previous[giver] !== next[giver]) {
      changed.push(giver);
    }
  }
  return changed;
}

/**
 * Mandatory post-condition executed before every solver return.
 */
export function assertValidAssignment(
  assignment: Record<string, string>,
  ids: readonly string[],
  exclusions: readonly Exclusion[],
  modeUsed: ModeUsed,
  lockedGiverIds: readonly string[] = [],
  previous?: Record<string, string>,
): string[] {
  const n = ids.length;
  const idSet = new Set(ids);
  if (idSet.size !== n) {
    throw new SolverError("DUPLICATE_PARTICIPANT", "Duplicate participant ID.");
  }
  const assignmentKeys = Object.keys(assignment);
  if (assignmentKeys.length !== n) {
    throw new SolverError(
      "INVALID_ASSIGNMENT_INPUT",
      "Assignment size does not match participant count.",
    );
  }

  const banned = new Set<string>();
  for (const [f, t] of buildExclusionPairs(exclusions, idSet)) {
    banned.add(`${f}\0${t}`);
  }

  const receivers = new Set<string>();
  for (const g of ids) {
    const r = assignment[g];
    if (r === undefined || !idSet.has(r)) {
      throw new SolverError(
        "INVALID_ASSIGNMENT_INPUT",
        "Assignment missing valid receiver.",
      );
    }
    if (r === g) {
      throw new SolverError("INVALID_ASSIGNMENT_INPUT", "Self-loop detected.");
    }
    if (receivers.has(r)) {
      throw new SolverError(
        "INVALID_ASSIGNMENT_INPUT",
        "Duplicate receiver detected.",
      );
    }
    if (banned.has(`${g}\0${r}`)) {
      throw new SolverError(
        "INVALID_ASSIGNMENT_INPUT",
        "Excluded pairing detected.",
      );
    }
    receivers.add(r);
  }

  for (const g of ids) {
    const r = assignment[g];
    if (assignment[r] === g) {
      throw new SolverError("INVALID_ASSIGNMENT_INPUT", "2-cycle detected.");
    }
  }

  if (modeUsed === "single_cycle" && !isSingleCycleMap(assignment)) {
    throw new SolverError(
      "INVALID_ASSIGNMENT_INPUT",
      "Expected a single Hamiltonian cycle.",
    );
  }

  if (previous) {
    for (const locked of lockedGiverIds) {
      if (previous[locked] !== undefined && assignment[locked] !== previous[locked]) {
        throw new SolverError(
          "LOCKED_EDGE_CONFLICT",
          "A locked assignment edge was modified.",
        );
      }
    }
  }

  return computeChangedGiverIds(assignment, previous);
}

function finalizeResult(
  assignment: Record<string, string>,
  ids: readonly string[],
  exclusions: readonly Exclusion[],
  modeUsed: ModeUsed,
  lockedGiverIds: readonly string[],
  previous: Record<string, string> | undefined,
  truncated: boolean,
  warnings: string[],
): SolveResult {
  const changedGiverIds = assertValidAssignment(
    assignment,
    ids,
    exclusions,
    modeUsed,
    lockedGiverIds,
    previous,
  );
  return { assignment, modeUsed, changedGiverIds, truncated, warnings };
}

function tryTier1ShuffleAndLink(
  graph: GraphContext,
  fastRng: RngFn,
): number[] | null {
  const { n, allowed } = graph;
  const order = Array.from({ length: n }, (_, i) => i);

  for (let attempt = 0; attempt < TIER1_SHUFFLE_LIMIT; attempt++) {
    shuffleInPlace(order, fastRng);
    let ok = true;
    for (let i = 0; i < n; i++) {
      const u = order[i];
      const v = order[(i + 1) % n];
      if (!allowed[u][v]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const cur = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        cur[order[i]] = order[(i + 1) % n];
      }
      return cur;
    }
  }
  return null;
}

function tryTier2WarnsdorffHamiltonian(
  graph: GraphContext,
  fastRng: RngFn,
  options?: SolverOptions,
): number[] | null {
  const { n, allowed, outAdj, outDeg } = graph;

  // Start at the minimum out-degree vertex (not ids[0]).
  let minDeg = outDeg[0];
  let minVertices: number[] = [0];
  for (let u = 1; u < n; u++) {
    if (outDeg[u] < minDeg) {
      minDeg = outDeg[u];
      minVertices = [u];
    } else if (outDeg[u] === minDeg) {
      minVertices.push(u);
    }
  }
  const start = minVertices[fastRng(minVertices.length)];

  const visited = new Uint8Array(n);
  const path = new Int32Array(n);
  path[0] = start;
  visited[start] = 1;

  for (let restart = 0; restart < TIER2_WARNSDORFF_RESTARTS; restart++) {
    let steps = 0;
    visited.fill(0);
    visited[start] = 1;
    path[0] = start;

    const dfs = (depth: number): boolean => {
      if (options?.telemetry) options.telemetry.dfsCalls++;
      steps++;
      if (steps > TIER2_WARNSDORFF_STEPS_PER_RESTART) return false;

      const u = path[depth - 1];
      if (depth === n) {
        return allowed[u][start];
      }

      // Forward check: every unvisited vertex must retain at least 1 unvisited
      // outgoing edge (or edge to start) and 1 unvisited incoming edge (or from u),
      // and `start` must retain at least 1 unvisited allowed predecessor.
      let startHasPred = false;
      for (let w = 0; w < n; w++) {
        if (visited[w]) continue;
        if (allowed[w][start]) startHasPred = true;

        let canExit = false;
        if (depth === n - 1) {
          canExit = allowed[w][start];
        } else {
          if (allowed[w][start]) {
            canExit = true;
          } else {
            const adj = outAdj[w];
            for (let k = 0; k < adj.length; k++) {
              if (!visited[adj[k]]) {
                canExit = true;
                break;
              }
            }
          }
        }
        if (!canExit) return false;

        let canEnter = allowed[u][w];
        if (!canEnter) {
          for (let prev = 0; prev < n; prev++) {
            if (!visited[prev] && allowed[prev][w]) {
              canEnter = true;
              break;
            }
          }
        }
        if (!canEnter) return false;
      }
      if (!startHasPred) return false;

      // Build Warnsdorff candidate list ordered by ascending remaining onward degree,
      // randomized within ties.
      const candidates: Array<{ v: number; deg: number; tie: number }> = [];
      const adj = outAdj[u];
      for (let k = 0; k < adj.length; k++) {
        const v = adj[k];
        if (visited[v]) continue;
        let rem = 0;
        const vAdj = outAdj[v];
        for (let m = 0; m < vAdj.length; m++) {
          if (!visited[vAdj[m]]) rem++;
        }
        candidates.push({ v, deg: rem, tie: fastRng(0x3fffffff) });
      }
      candidates.sort((a, b) => a.deg - b.deg || a.tie - b.tie);

      for (let i = 0; i < candidates.length; i++) {
        const v = candidates[i].v;
        visited[v] = 1;
        path[depth] = v;
        if (dfs(depth + 1)) return true;
        visited[v] = 0;
        if (steps > TIER2_WARNSDORFF_STEPS_PER_RESTART) return false;
      }
      return false;
    };

    if (dfs(1)) {
      const cur = new Array<number>(n);
      for (let i = 0; i < n; i++) {
        cur[path[i]] = path[(i + 1) % n];
      }
      return cur;
    }
  }

  return null;
}

function tryTier3MrvNoTwoCycles(
  graph: GraphContext,
  fastRng: RngFn,
  options?: SolverOptions,
): { cur: number[] | null; truncated: boolean } {
  const { n, outAdj } = graph;
  const cur = new Int32Array(n).fill(-1);
  const usedReceiver = new Uint8Array(n);
  const stepBudget = options?.stepBudget ?? DEFAULT_STEP_BUDGET;
  let steps = 0;
  let truncated = false;

  const dfs = (assigned: number): boolean => {
    if (assigned === n) return true;
    if (steps >= stepBudget) {
      truncated = true;
      return false;
    }
    if (options?.telemetry) options.telemetry.dfsCalls++;
    steps++;

    // MRV vertex selection
    let pick = -1;
    let bestCount = n + 1;
    let bestCands: number[] = [];

    for (let u = 0; u < n; u++) {
      if (cur[u] !== -1) continue;
      const cands: number[] = [];
      const adj = outAdj[u];
      for (let k = 0; k < adj.length; k++) {
        const v = adj[k];
        if (!usedReceiver[v] && cur[v] !== u) {
          cands.push(v);
        }
      }
      if (cands.length === 0) return false;
      if (cands.length < bestCount) {
        bestCount = cands.length;
        pick = u;
        bestCands = cands;
        if (bestCount === 1) break;
      }
    }

    shuffleInPlace(bestCands, fastRng);
    for (let i = 0; i < bestCands.length; i++) {
      const v = bestCands[i];
      cur[pick] = v;
      usedReceiver[v] = 1;
      if (dfs(assigned + 1)) return true;
      usedReceiver[v] = 0;
      cur[pick] = -1;
      if (truncated) return false;
    }
    return false;
  };

  if (dfs(0)) {
    return { cur: Array.from(cur), truncated: false };
  }
  return { cur: null, truncated };
}

interface MinChangeResult {
  cur: number[] | null;
  truncated: boolean;
}

function solveMinChange(
  graph: GraphContext,
  previous: Record<string, string>,
  lockedGiverIds: readonly string[],
  requireSingleCycle: boolean,
  minPossible: number,
  fastRng: RngFn,
  options?: SolverOptions,
): MinChangeResult {
  const { ids, n, indexOf, allowed, outAdj } = graph;
  const stepBudget = options?.stepBudget ?? DEFAULT_STEP_BUDGET;

  const prevIdx = new Int32Array(n).fill(-1);
  for (let u = 0; u < n; u++) {
    const r = previous[ids[u]];
    if (r !== undefined) {
      const v = indexOf.get(r);
      if (v !== undefined) prevIdx[u] = v;
    }
  }

  const cur = new Int32Array(n).fill(-1);
  const usedReceiver = new Uint8Array(n);
  let assignedCount = 0;

  // Pin lockedGiverIds upfront; fail fast on conflicts.
  const seenLocked = new Set<string>();
  for (const giverId of lockedGiverIds) {
    if (seenLocked.has(giverId)) continue;
    seenLocked.add(giverId);
    const u = indexOf.get(giverId);
    if (u === undefined) continue;
    const v = prevIdx[u];
    if (v === -1) {
      throw new SolverError(
        "LOCKED_TARGET_DROPPED",
        "Cannot keep a locked assignment edge because its target is missing.",
      );
    }
    if (!allowed[u][v]) {
      throw new SolverError(
        "LOCKED_EDGE_CONFLICT",
        "A locked assignment edge conflicts with an exclusion rule.",
      );
    }
    if (usedReceiver[v]) {
      throw new SolverError(
        "LOCKED_EDGE_CONFLICT",
        "Two locked edges point to the same receiver.",
      );
    }
    if (cur[v] === u) {
      throw new SolverError(
        "LOCKED_EDGE_CONFLICT",
        "Locked edges form a forbidden 2-cycle.",
      );
    }
    cur[u] = v;
    usedReceiver[v] = 1;
    assignedCount++;
  }

  // Fail fast on locked closed sub-cycles of length < n when single_cycle required.
  if (requireSingleCycle) {
    const visitState = new Uint8Array(n); // 0=unvisited, 1=visiting, 2=done
    for (let start = 0; start < n; start++) {
      if (cur[start] === -1 || visitState[start] === 2) continue;
      let len = 0;
      let node = start;
      while (node !== -1 && cur[node] !== -1 && visitState[node] === 0) {
        visitState[node] = 1;
        len++;
        node = cur[node];
        if (node === start) {
          if (len < n) {
            return { cur: null, truncated: false };
          }
          break;
        }
      }
      // Mark chain as done
      let mark = start;
      while (mark !== -1 && visitState[mark] === 1) {
        visitState[mark] = 2;
        mark = cur[mark];
      }
    }
  }

  let bestCost = n + 1;
  let bestCur: number[] | null = null;
  let steps = 0;
  let truncated = false;

  const formsPrematureSubcycle = (u: number, v: number): boolean => {
    let node = v;
    let len = 1;
    while (node !== -1 && cur[node] !== -1) {
      node = cur[node];
      len++;
      if (node === u) {
        return len < n;
      }
      if (len > n) break;
    }
    return false;
  };

  const dfs = (assigned: number, cost: number): boolean => {
    if (cost >= bestCost) return false;
    if (assigned === n) {
      bestCost = cost;
      bestCur = Array.from(cur);
      return bestCost <= minPossible;
    }
    if (steps >= stepBudget) {
      truncated = true;
      return false;
    }
    if (options?.telemetry) options.telemetry.dfsCalls++;
    steps++;

    // MRV selection across unassigned vertices, prioritizing forced-change (violated)
    // vertices first and computing an exact admissible lower bound (`forcedChanges`).
    let pick = -1;
    let pickForced = false;
    let bestCount = n + 1;
    let pickCands: number[] = [];
    let forcedChanges = 0;

    for (let u = 0; u < n; u++) {
      if (cur[u] !== -1) continue;
      const prevTarget = prevIdx[u];
      const prevForced =
        prevTarget !== -1 &&
        (!allowed[u][prevTarget] ||
          usedReceiver[prevTarget] === 1 ||
          cur[prevTarget] === u ||
          (requireSingleCycle && assigned < n - 1 && formsPrematureSubcycle(u, prevTarget)));
      if (prevForced) {
        forcedChanges++;
        if (cost + forcedChanges >= bestCost) return false;
      }

      const cands: number[] = [];
      const adj = outAdj[u];
      for (let k = 0; k < adj.length; k++) {
        const v = adj[k];
        if (usedReceiver[v]) continue;
        if (cur[v] === u) continue; // no 2-cycle
        if (requireSingleCycle && assigned < n - 1 && formsPrematureSubcycle(u, v)) {
          continue;
        }
        cands.push(v);
      }
      if (cands.length === 0) return false;

      // Always prefer a forced-change vertex over a healthy one; within the same
      // class, pick by Minimum Remaining Values (MRV).
      const better =
        pick === -1 ||
        (prevForced && !pickForced) ||
        (prevForced === pickForced && cands.length < bestCount);
      if (better) {
        pick = u;
        pickForced = prevForced;
        bestCount = cands.length;
        pickCands = cands;
      }
    }

    if (cost + forcedChanges >= bestCost) return false;

    // Order previous[pick] first (cost 0), then shuffled alternatives (cost 1)
    const prevTarget = prevIdx[pick];
    let hasPrev = false;
    const alts: number[] = [];
    for (let i = 0; i < pickCands.length; i++) {
      const v = pickCands[i];
      if (v === prevTarget) {
        hasPrev = true;
      } else {
        alts.push(v);
      }
    }
    shuffleInPlace(alts, fastRng);

    const ordered = hasPrev ? [prevTarget, ...alts] : alts;
    for (let i = 0; i < ordered.length; i++) {
      const v = ordered[i];
      const deltaCost = prevTarget !== -1 && v !== prevTarget ? 1 : 0;
      const nextCost = cost + deltaCost;
      if (nextCost >= bestCost) continue;

      cur[pick] = v;
      usedReceiver[v] = 1;
      const reachedOptimal = dfs(assigned + 1, nextCost);
      usedReceiver[v] = 0;
      cur[pick] = -1;

      if (reachedOptimal || truncated) return reachedOptimal;
    }
    return false;
  };

  dfs(assignedCount, 0);
  return { cur: bestCur, truncated };
}

function getCycles(assignment: Record<string, string>): string[][] {
  const visited = new Set<string>();
  const cycles: string[][] = [];
  for (const start of Object.keys(assignment)) {
    if (visited.has(start)) continue;
    const cycle: string[] = [];
    let cur = start;
    while (!visited.has(cur)) {
      visited.add(cur);
      cycle.push(cur);
      cur = assignment[cur];
    }
    cycles.push(cycle);
  }
  return cycles;
}

/**
 * Generate a fresh Secret Santa draw satisfying all hard invariants.
 */
export function generateDraw(
  ids: readonly string[],
  exclusions: readonly Exclusion[],
  strategy: Strategy,
  rng: RngFn = defaultRng,
  options?: SolverOptions,
): SolveResult {
  const graph = buildGraph([...ids], exclusions);
  const fastRng = createFastRng(rng);
  if (options?.telemetry) {
    options.telemetry.dfsCalls = 0;
    options.telemetry.tierUsed = "none";
  }

  if (strategy === "single_cycle" || strategy === "auto") {
    const t1 = tryTier1ShuffleAndLink(graph, fastRng);
    if (t1) {
      if (options?.telemetry) options.telemetry.tierUsed = "tier1_shuffle_link";
      return finalizeResult(
        arrayToRecord(graph.ids, t1),
        graph.ids,
        exclusions,
        "single_cycle",
        [],
        undefined,
        false,
        graph.warnings,
      );
    }

    const t2 = tryTier2WarnsdorffHamiltonian(graph, fastRng, options);
    if (t2) {
      if (options?.telemetry) options.telemetry.tierUsed = "tier2_warnsdorff";
      return finalizeResult(
        arrayToRecord(graph.ids, t2),
        graph.ids,
        exclusions,
        "single_cycle",
        [],
        undefined,
        false,
        graph.warnings,
      );
    }

    if (strategy === "single_cycle") {
      throw new SolverError(
        "NO_VALID_DRAW",
        "No valid single-cycle draw could be found with the current exclusions.",
      );
    }
  }

  const t3 = tryTier3MrvNoTwoCycles(graph, fastRng, options);
  if (t3.cur) {
    if (options?.telemetry) options.telemetry.tierUsed = "tier3_mrv";
    const assignment = arrayToRecord(graph.ids, t3.cur);
    const modeUsed: ModeUsed = isSingleCycleMap(assignment)
      ? "single_cycle"
      : "no_two_cycles";
    return finalizeResult(
      assignment,
      graph.ids,
      exclusions,
      modeUsed,
      [],
      undefined,
      t3.truncated,
      graph.warnings,
    );
  }

  throw new SolverError(
    "NO_VALID_DRAW",
    "No valid Secret Santa draw exists under the current exclusions.",
  );
}

/**
 * Splice a late joiner into an existing valid assignment with minimum churn.
 */
export function addLateJoiner(
  current: Record<string, string>,
  newId: string,
  exclusions: readonly Exclusion[],
  lockedGiverIds: readonly string[],
  strategy: Strategy,
  rng: RngFn = defaultRng,
  options?: SolverOptions,
): SolveResult {
  const existingIds = validateCurrentBijection(current);
  if (Object.prototype.hasOwnProperty.call(current, newId)) {
    throw new SolverError(
      "DUPLICATE_PARTICIPANT",
      "Participant is already in the current draw.",
    );
  }

  const nextIds = [...existingIds, newId];
  const graph = buildGraph(nextIds, exclusions);
  const fastRng = createFastRng(rng);
  const lockedSet = new Set(lockedGiverIds);
  if (options?.telemetry) {
    options.telemetry.dfsCalls = 0;
    options.telemetry.tierUsed = "none";
  }

  const currentIsSingle = isSingleCycleMap(current);
  const canUseTier1 = strategy !== "single_cycle" || currentIsSingle;
  let tier1Fallback: Record<string, string> | null = null;

  if (canUseTier1) {
    const candidates: Array<{ u: string; v: string }> = [];
    const newIdx = graph.indexOf.get(newId)!;
    for (const u of existingIds) {
      if (lockedSet.has(u)) continue;
      const v = current[u];
      const uIdx = graph.indexOf.get(u)!;
      const vIdx = graph.indexOf.get(v)!;
      if (graph.allowed[uIdx][newIdx] && graph.allowed[newIdx][vIdx]) {
        candidates.push({ u, v });
      }
    }

    if (candidates.length > 0) {
      const chosen = candidates[fastRng(candidates.length)];
      const next: Record<string, string> = { ...current };
      next[chosen.u] = newId;
      next[newId] = chosen.v;
      const modeUsed: ModeUsed = currentIsSingle ? "single_cycle" : "no_two_cycles";
      // In auto mode, if current is multi-cycle, keep as zero-DFS fallback if single_cycle fails.
      if (strategy !== "auto" || currentIsSingle) {
        if (options?.telemetry) options.telemetry.tierUsed = "tier1_splice";
        return finalizeResult(
          next,
          nextIds,
          exclusions,
          modeUsed,
          lockedGiverIds,
          current,
          false,
          graph.warnings,
        );
      }
      tier1Fallback = next;
    }
  }

  // Fallback to solveMinChange (strictly prefer single_cycle for auto/single_cycle)
  if (strategy === "single_cycle" || strategy === "auto") {
    const single = solveMinChange(
      graph,
      current,
      lockedGiverIds,
      true,
      1,
      fastRng,
      options,
    );
    if (single.cur) {
      if (options?.telemetry) options.telemetry.tierUsed = "tier2_min_change_single";
      return finalizeResult(
        arrayToRecord(nextIds, single.cur),
        nextIds,
        exclusions,
        "single_cycle",
        lockedGiverIds,
        current,
        single.truncated,
        graph.warnings,
      );
    }
    if (strategy === "single_cycle") {
      throw new SolverError(
        "NO_VALID_DRAW",
        "No valid single-cycle repair found for late joiner.",
      );
    }
  }

  if (tier1Fallback) {
    if (options?.telemetry) options.telemetry.tierUsed = "tier1_splice_fallback";
    return finalizeResult(
      tier1Fallback,
      nextIds,
      exclusions,
      "no_two_cycles",
      lockedGiverIds,
      current,
      false,
      graph.warnings,
    );
  }

  const relaxed = solveMinChange(
    graph,
    current,
    lockedGiverIds,
    false,
    1,
    fastRng,
    options,
  );
  if (relaxed.cur) {
    if (options?.telemetry) options.telemetry.tierUsed = "tier2_min_change_relaxed";
    const assignment = arrayToRecord(nextIds, relaxed.cur);
    const modeUsed: ModeUsed = isSingleCycleMap(assignment)
      ? "single_cycle"
      : "no_two_cycles";
    return finalizeResult(
      assignment,
      nextIds,
      exclusions,
      modeUsed,
      lockedGiverIds,
      current,
      relaxed.truncated,
      graph.warnings,
    );
  }

  throw new SolverError(
    "NO_VALID_DRAW",
    "No valid assignment repair found for late joiner.",
  );
}

/**
 * Find the participant currently assigned to give to `droppedId`.
 * Exported strictly for explicit admin spoiler-override confirmation flows.
 */
export function findOrphanGiver(
  current: Record<string, string>,
  droppedId: string,
): string | null {
  for (const [giver, receiver] of Object.entries(current)) {
    if (receiver === droppedId) return giver;
  }
  return null;
}

/**
 * Remove an active participant from an existing valid assignment with minimum churn.
 */
export function removeParticipant(
  current: Record<string, string>,
  droppedId: string,
  exclusions: readonly Exclusion[],
  lockedGiverIds: readonly string[],
  strategy: Strategy,
  rng: RngFn = defaultRng,
  options?: SolverOptions,
): SolveResult {
  const existingIds = validateCurrentBijection(current);
  if (!Object.prototype.hasOwnProperty.call(current, droppedId)) {
    throw new SolverError(
      "PARTICIPANT_NOT_FOUND",
      "Participant not found in the current draw.",
    );
  }

  const remainingIds = existingIds.filter((id) => id !== droppedId);
  if (remainingIds.length < 3) {
    throw new SolverError(
      "TOO_FEW_PARTICIPANTS",
      "Cannot remove participant: fewer than 3 active members would remain.",
    );
  }

  const orphanGiver = findOrphanGiver(current, droppedId);
  if (!orphanGiver) {
    throw new SolverError(
      "INVALID_ASSIGNMENT_INPUT",
      "No giver found pointing to the dropped participant.",
    );
  }

  const lockedSet = new Set(lockedGiverIds);
  if (lockedSet.has(orphanGiver)) {
    // Strictly blind error message — never embed orphanGiver's ID or name.
    throw new SolverError(
      "LOCKED_TARGET_DROPPED",
      "Cannot remove this participant because a locked giver is assigned to them.",
    );
  }

  const graph = buildGraph(remainingIds, exclusions);
  const fastRng = createFastRng(rng);
  const effectiveLocks = lockedGiverIds.filter((id) => id !== droppedId);
  if (options?.telemetry) {
    options.telemetry.dfsCalls = 0;
    options.telemetry.tierUsed = "none";
  }

  const B = orphanGiver;
  const D = current[droppedId];
  const m = remainingIds.length;

  const isAllowedIds = (from: string, to: string): boolean => {
    const u = graph.indexOf.get(from);
    const v = graph.indexOf.get(to);
    return u !== undefined && v !== undefined && graph.allowed[u][v];
  };

  // Build base map without droppedId
  const base: Record<string, string> = {};
  for (const g of remainingIds) {
    if (g !== B) base[g] = current[g];
  }

  // Decompose remaining graph into broken path D = p[0] -> ... -> p[pathLen-1] = B
  // plus any other intact cycles.
  const brokenPath: string[] = [];
  const pathSet = new Set<string>();
  {
    let node: string | undefined = D;
    while (node !== undefined && !pathSet.has(node)) {
      brokenPath.push(node);
      pathSet.add(node);
      if (node === B) break;
      node = base[node];
    }
  }
  const currentWasSingleCycle = brokenPath.length === m;

  const tryDirectBypass = (requireSingle: boolean): SolveResult | null => {
    if (B === D) return null;
    if (!isAllowedIds(B, D)) return null;
    if (current[D] === B) return null;
    const candidate: Record<string, string> = { ...base, [B]: D };
    const single = isSingleCycleMap(candidate);
    if (requireSingle && !single) return null;
    if (options?.telemetry) options.telemetry.tierUsed = "tier1_bypass";
    return finalizeResult(
      candidate,
      remainingIds,
      exclusions,
      single ? "single_cycle" : "no_two_cycles",
      effectiveLocks,
      current,
      false,
      graph.warnings,
    );
  };

  const tryExact3OptSingleCycle = (): SolveResult | null => {
    if (!currentWasSingleCycle) return null;
    const moves: Array<{ x: string; xp: string; y: string; yp: string }> = [];
    for (let i = 0; i <= m - 3; i++) {
      const x = brokenPath[i];
      if (lockedSet.has(x)) continue;
      const xp = brokenPath[i + 1];
      for (let j = i + 1; j <= m - 2; j++) {
        const y = brokenPath[j];
        if (lockedSet.has(y)) continue;
        const yp = brokenPath[j + 1];
        if (isAllowedIds(x, yp) && isAllowedIds(B, xp) && isAllowedIds(y, D)) {
          moves.push({ x, xp, y, yp });
        }
      }
    }
    if (moves.length === 0) return null;
    const move = moves[fastRng(moves.length)];
    const candidate: Record<string, string> = {
      ...base,
      [move.x]: move.yp,
      [B]: move.xp,
      [move.y]: D,
    };
    if (options?.telemetry) options.telemetry.tierUsed = "tier2_3opt";
    return finalizeResult(
      candidate,
      remainingIds,
      exclusions,
      "single_cycle",
      effectiveLocks,
      current,
      false,
      graph.warnings,
    );
  };

  const tryExact2ChangeNoTwoCycles = (): SolveResult | null => {
    const candidates: Array<Record<string, string>> = [];

    // Option A: Split broken path into two cycles of length >= 3 (requires path length >= 6)
    const pLen = brokenPath.length;
    if (pLen >= 6) {
      for (let i = 2; i <= pLen - 4; i++) {
        const x = brokenPath[i];
        if (lockedSet.has(x)) continue;
        const xp = brokenPath[i + 1];
        if (isAllowedIds(x, D) && isAllowedIds(B, xp)) {
          candidates.push({ ...base, [x]: D, [B]: xp });
        }
      }
    }

    // Option B: Merge broken path into another intact cycle component (>= 3)
    const otherNodes = remainingIds.filter((id) => !pathSet.has(id));
    if (otherNodes.length > 0) {
      for (const x of otherNodes) {
        if (lockedSet.has(x)) continue;
        const xp = base[x];
        if (isAllowedIds(B, xp) && isAllowedIds(x, D)) {
          candidates.push({ ...base, [B]: xp, [x]: D });
        }
      }
    }

    if (candidates.length === 0) return null;
    const chosen = candidates[fastRng(candidates.length)];
    const modeUsed: ModeUsed = isSingleCycleMap(chosen)
      ? "single_cycle"
      : "no_two_cycles";
    if (options?.telemetry) options.telemetry.tierUsed = "tier2_2change";
    return finalizeResult(
      chosen,
      remainingIds,
      exclusions,
      modeUsed,
      effectiveLocks,
      current,
      false,
      graph.warnings,
    );
  };

  // Single-cycle path (strictly preferred for both `single_cycle` and `auto`)
  if (strategy === "single_cycle" || strategy === "auto") {
    const bypass = tryDirectBypass(true);
    if (bypass) return bypass;

    const threeOpt = tryExact3OptSingleCycle();
    if (threeOpt) return threeOpt;

    // Tier 3 branch-and-bound with minPossible = 3 after failed 1-change bypass
    const singleBnB = solveMinChange(
      graph,
      base,
      effectiveLocks,
      true,
      3,
      fastRng,
      options,
    );
    if (singleBnB.cur) {
      if (options?.telemetry) options.telemetry.tierUsed = "tier3_bnb_single";
      return finalizeResult(
        arrayToRecord(remainingIds, singleBnB.cur),
        remainingIds,
        exclusions,
        "single_cycle",
        effectiveLocks,
        current,
        singleBnB.truncated,
        graph.warnings,
      );
    }

    if (strategy === "single_cycle") {
      throw new SolverError(
        "NO_VALID_DRAW",
        "No valid single-cycle repair found after removing participant.",
      );
    }
  }

  // `no_two_cycles` or `auto` fallback
  const relaxedBypass = tryDirectBypass(false);
  if (relaxedBypass) return relaxedBypass;

  const twoChange = tryExact2ChangeNoTwoCycles();
  if (twoChange) return twoChange;

  const relaxedBnB = solveMinChange(
    graph,
    base,
    effectiveLocks,
    false,
    2,
    fastRng,
    options,
  );
  if (relaxedBnB.cur) {
    if (options?.telemetry) options.telemetry.tierUsed = "tier3_bnb_relaxed";
    const assignment = arrayToRecord(remainingIds, relaxedBnB.cur);
    const modeUsed: ModeUsed = isSingleCycleMap(assignment)
      ? "single_cycle"
      : "no_two_cycles";
    return finalizeResult(
      assignment,
      remainingIds,
      exclusions,
      modeUsed,
      effectiveLocks,
      current,
      relaxedBnB.truncated,
      graph.warnings,
    );
  }

  throw new SolverError(
    "NO_VALID_DRAW",
    "No valid repair found after removing participant.",
  );
}

/**
 * Repair an existing assignment after exclusion rules change with minimum churn.
 */
export function repairAfterExclusionChange(
  current: Record<string, string>,
  exclusions: readonly Exclusion[],
  lockedGiverIds: readonly string[],
  strategy: Strategy,
  rng: RngFn = defaultRng,
  options?: SolverOptions,
): SolveResult {
  const ids = validateCurrentBijection(current);
  const graph = buildGraph(ids, exclusions);
  const fastRng = createFastRng(rng);
  if (options?.telemetry) {
    options.telemetry.dfsCalls = 0;
    options.telemetry.tierUsed = "none";
  }

  // Fail fast if any locked edge violates an exclusion.
  for (const locked of lockedGiverIds) {
    const u = graph.indexOf.get(locked);
    if (u === undefined) continue;
    const target = current[locked];
    const v = target !== undefined ? graph.indexOf.get(target) : undefined;
    if (v === undefined || !graph.allowed[u][v]) {
      throw new SolverError(
        "LOCKED_EDGE_CONFLICT",
        "A locked assignment edge violates an exclusion rule.",
      );
    }
  }

  // Fast path: collect broken edges against updated exclusions
  const brokenEdges: Array<{ from: string; to: string }> = [];
  for (const g of ids) {
    const u = graph.indexOf.get(g)!;
    const v = graph.indexOf.get(current[g])!;
    if (!graph.allowed[u][v]) {
      brokenEdges.push({ from: g, to: current[g] });
    }
  }
  const currentIsSingle = isSingleCycleMap(current);
  if (brokenEdges.length === 0 && (strategy !== "single_cycle" || currentIsSingle)) {
    if (options?.telemetry) options.telemetry.tierUsed = "already_valid";
    return finalizeResult(
      { ...current },
      ids,
      exclusions,
      currentIsSingle ? "single_cycle" : "no_two_cycles",
      lockedGiverIds,
      current,
      false,
      graph.warnings,
    );
  }

  // Zero-DFS polynomial fast paths when exactly 1 edge is broken on a single cycle
  const lockedSet = new Set(lockedGiverIds);
  const isAllowedIds = (from: string, to: string): boolean => {
    const u = graph.indexOf.get(from);
    const v = graph.indexOf.get(to);
    return u !== undefined && v !== undefined && graph.allowed[u][v];
  };

  if (brokenEdges.length === 1 && currentIsSingle) {
    const B = brokenEdges[0].from;
    const D = brokenEdges[0].to;
    const n = ids.length;
    const path: string[] = [];
    let node = D;
    while (path.length < n) {
      path.push(node);
      if (node === B) break;
      node = current[node];
    }

    if (path.length === n && !lockedSet.has(B)) {
      const try3OptSingle = (): SolveResult | null => {
        const moves: Array<{ x: string; xp: string; y: string; yp: string }> = [];
        for (let i = 0; i <= n - 3; i++) {
          const x = path[i];
          if (lockedSet.has(x)) continue;
          const xp = path[i + 1];
          for (let j = i + 1; j <= n - 2; j++) {
            const y = path[j];
            if (lockedSet.has(y)) continue;
            const yp = path[j + 1];
            if (isAllowedIds(x, yp) && isAllowedIds(B, xp) && isAllowedIds(y, D)) {
              moves.push({ x, xp, y, yp });
            }
          }
        }
        if (moves.length === 0) return null;
        const move = moves[fastRng(moves.length)];
        const candidate: Record<string, string> = {
          ...current,
          [move.x]: move.yp,
          [B]: move.xp,
          [move.y]: D,
        };
        if (options?.telemetry) options.telemetry.tierUsed = "tier2_3opt";
        return finalizeResult(
          candidate,
          ids,
          exclusions,
          "single_cycle",
          lockedGiverIds,
          current,
          false,
          graph.warnings,
        );
      };

      const try2ChangeSplit = (): SolveResult | null => {
        if (n < 6) return null;
        const moves: Array<{ x: string; xp: string }> = [];
        for (let i = 2; i <= n - 4; i++) {
          const x = path[i];
          if (lockedSet.has(x)) continue;
          const xp = path[i + 1];
          if (isAllowedIds(x, D) && isAllowedIds(B, xp)) {
            moves.push({ x, xp });
          }
        }
        if (moves.length === 0) return null;
        const move = moves[fastRng(moves.length)];
        const candidate: Record<string, string> = {
          ...current,
          [move.x]: D,
          [B]: move.xp,
        };
        if (options?.telemetry) options.telemetry.tierUsed = "tier2_2change";
        return finalizeResult(
          candidate,
          ids,
          exclusions,
          "no_two_cycles",
          lockedGiverIds,
          current,
          false,
          graph.warnings,
        );
      };

      if (strategy === "single_cycle" || strategy === "auto") {
        const res3 = try3OptSingle();
        if (res3) return res3;
      } else {
        const res2 = try2ChangeSplit();
        if (res2) return res2;
      }
    }
  }

  const brokenCount = brokenEdges.length;
  const minSingle = brokenCount === 0 ? 0 : Math.max(brokenCount, 3);
  const minRelaxed = brokenCount === 0 ? 0 : Math.max(brokenCount, 2);

  if (strategy === "single_cycle" || strategy === "auto") {
    const single = solveMinChange(
      graph,
      current,
      lockedGiverIds,
      true,
      minSingle,
      fastRng,
      options,
    );
    if (single.cur) {
      if (options?.telemetry) options.telemetry.tierUsed = "bnb_single";
      return finalizeResult(
        arrayToRecord(ids, single.cur),
        ids,
        exclusions,
        "single_cycle",
        lockedGiverIds,
        current,
        single.truncated,
        graph.warnings,
      );
    }
    if (strategy === "single_cycle") {
      throw new SolverError(
        "NO_VALID_DRAW",
        "No valid single-cycle repair found for updated exclusions.",
      );
    }
  }

  const relaxed = solveMinChange(
    graph,
    current,
    lockedGiverIds,
    false,
    minRelaxed,
    fastRng,
    options,
  );
  if (relaxed.cur) {
    if (options?.telemetry) options.telemetry.tierUsed = "bnb_relaxed";
    const assignment = arrayToRecord(ids, relaxed.cur);
    const modeUsed: ModeUsed = isSingleCycleMap(assignment)
      ? "single_cycle"
      : "no_two_cycles";
    return finalizeResult(
      assignment,
      ids,
      exclusions,
      modeUsed,
      lockedGiverIds,
      current,
      relaxed.truncated,
      graph.warnings,
    );
  }

  throw new SolverError(
    "NO_VALID_DRAW",
    "No valid repair found for updated exclusions.",
  );
}

/**
 * Helper used only for debugging/tests to inspect cycle lengths without leaking pairings.
 */
export function getCycleLengths(assignment: Record<string, string>): number[] {
  return getCycles(assignment).map((c) => c.length).sort((a, b) => a - b);
}
