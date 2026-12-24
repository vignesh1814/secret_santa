import { describe, expect, it } from "vitest";
import {
  SolverError,
  addLateJoiner,
  assertValidAssignment,
  generateDraw,
  getCycleLengths,
  removeParticipant,
  repairAfterExclusionChange,
  type Exclusion,
  type RngFn,
  type SolverTelemetry,
} from "@/lib/santa-solver";

function makeSeededRng(seed: number): RngFn {
  let state = seed >>> 0;
  return (max: number) => {
    if (max <= 1) return 0;
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % max;
  };
}

function makeIds(n: number): string[] {
  return Array.from({ length: n }, (_, i) => `p${i}`);
}

function makeCycle(ids: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < ids.length; i++) {
    out[ids[i]] = ids[(i + 1) % ids.length];
  }
  return out;
}

describe("santa-solver — A5 Hard invariants & property tests", () => {
  it("passes 1,000 random runs across n in [3, 20] with zero invariant violations", () => {
    const masterRng = makeSeededRng(424242);
    const strategies = ["auto", "single_cycle", "no_two_cycles"] as const;

    for (let run = 0; run < 1_000; run++) {
      const n = 3 + masterRng(18); // [3, 20]
      const ids = makeIds(n);
      const strategy = strategies[masterRng(strategies.length)];

      // Add random sparse exclusions (keeping feasible instances)
      const exclusions: Exclusion[] = [];
      const maxEx = n <= 4 ? 1 : Math.floor(n / 2);
      const exCount = masterRng(maxEx + 1);
      for (let k = 0; k < exCount; k++) {
        const a = ids[masterRng(n)];
        const b = ids[masterRng(n)];
        if (a !== b) {
          exclusions.push({ from: a, to: b, mutual: masterRng(2) === 0 });
        }
      }

      const seed = masterRng(0x7fffffff);
      try {
        const res = generateDraw(ids, exclusions, strategy, makeSeededRng(seed));
        assertValidAssignment(res.assignment, ids, exclusions, res.modeUsed);
        // Deterministic replay check
        const replay = generateDraw(ids, exclusions, strategy, makeSeededRng(seed));
        expect(replay.assignment).toEqual(res.assignment);
        expect(replay.modeUsed).toBe(res.modeUsed);
        expect(replay.warnings).toEqual(res.warnings);
      } catch (err) {
        // Only valid infeasibility errors are acceptable for random dense exclusions
        expect(err).toBeInstanceOf(SolverError);
        expect(["BOXED_IN_PARTICIPANT", "NO_VALID_DRAW"]).toContain(
          (err as SolverError).code,
        );
      }
    }
  });

  it("emits bounded forced-deduction warning for n=3 with exclusion or degree-1 vertices", () => {
    const ids3 = makeIds(3);
    const ex3: Exclusion[] = [{ from: "p0", to: "p1", mutual: false }];
    const r3 = generateDraw(ids3, ex3, "auto", makeSeededRng(1));
    expect(r3.warnings.length).toBeGreaterThan(0);

    const ids5 = makeIds(5);
    const clean = generateDraw(ids5, [], "auto", makeSeededRng(2));
    expect(clean.warnings).toEqual([]);

    // Force p0 outDegree === 1
    const forced: Exclusion[] = [
      { from: "p0", to: "p1", mutual: false },
      { from: "p0", to: "p2", mutual: false },
      { from: "p0", to: "p3", mutual: false },
    ];
    const r5 = generateDraw(ids5, forced, "auto", makeSeededRng(3));
    expect(r5.warnings.length).toBeGreaterThan(0);
  });

  it("rejects too few participants, duplicate IDs, and boxed-in graphs", () => {
    expect(() => generateDraw(["a", "b"], [], "auto")).toThrow(SolverError);
    try {
      generateDraw(["a", "b"], [], "auto");
    } catch (e) {
      expect((e as SolverError).code).toBe("TOO_FEW_PARTICIPANTS");
    }

    try {
      generateDraw(["a", "b", "a"], [], "auto");
    } catch (e) {
      expect((e as SolverError).code).toBe("DUPLICATE_PARTICIPANT");
    }

    try {
      generateDraw(
        ["a", "b", "c"],
        [
          { from: "a", to: "b", mutual: false },
          { from: "a", to: "c", mutual: false },
        ],
        "auto",
      );
    } catch (e) {
      expect((e as SolverError).code).toBe("BOXED_IN_PARTICIPANT");
    }
  });
});

describe("santa-solver — A6 Exact polynomial repairs (0 DFS calls)", () => {
  it("resolves n=20 single dropout with blocked bypass in exactly 3 changes (single_cycle, 0 DFS)", () => {
    const ids = makeIds(20);
    const current = makeCycle(ids);
    const droppedId = "p10";
    // B = p9, D = p11 — block direct bypass p9 -> p11
    const exclusions: Exclusion[] = [{ from: "p9", to: "p11", mutual: false }];
    const telemetry: SolverTelemetry = { dfsCalls: 0, tierUsed: "" };

    const res = removeParticipant(
      current,
      droppedId,
      exclusions,
      [],
      "single_cycle",
      makeSeededRng(99),
      { telemetry },
    );

    expect(telemetry.tierUsed).toBe("tier2_3opt");
    expect(telemetry.dfsCalls).toBe(0);
    expect(res.modeUsed).toBe("single_cycle");
    expect(res.changedGiverIds).toHaveLength(3);
    expect(getCycleLengths(res.assignment)).toEqual([19]);
  });

  it("resolves n=20 single dropout with blocked bypass in exactly 2 changes (no_two_cycles, 0 DFS)", () => {
    const ids = makeIds(20);
    const current = makeCycle(ids);
    const droppedId = "p10";
    // B = p9, D = p11 — block direct bypass p9 -> p11
    const exclusions: Exclusion[] = [{ from: "p9", to: "p11", mutual: false }];
    const telemetry: SolverTelemetry = { dfsCalls: 0, tierUsed: "" };

    const res = removeParticipant(
      current,
      droppedId,
      exclusions,
      [],
      "no_two_cycles",
      makeSeededRng(101),
      { telemetry },
    );

    expect(telemetry.tierUsed).toBe("tier2_2change");
    expect(telemetry.dfsCalls).toBe(0);
    expect(res.modeUsed).toBe("no_two_cycles");
    expect(res.changedGiverIds).toHaveLength(2);
    const lens = getCycleLengths(res.assignment);
    expect(lens.every((l) => l >= 3)).toBe(true);
    expect(lens.reduce((a, b) => a + b, 0)).toBe(19);
  });

  it("merges broken path into another cycle in 2 changes (no_two_cycles, 0 DFS)", () => {
    // Two disjoint cycles: 3-cycle [p0,p1,p2] and 17-cycle [p3..p19]
    const c1 = makeCycle(["p0", "p1", "p2"]);
    const c2 = makeCycle(makeIds(17).map((_, i) => `p${i + 3}`));
    const current = { ...c1, ...c2 };
    // Drop p1 from 3-cycle -> B=p0, D=p2, bypass p0->p2 would create 2-cycle p0<->p2
    const telemetry: SolverTelemetry = { dfsCalls: 0, tierUsed: "" };

    const res = removeParticipant(
      current,
      "p1",
      [],
      [],
      "no_two_cycles",
      makeSeededRng(7),
      { telemetry },
    );

    expect(telemetry.tierUsed).toBe("tier2_2change");
    expect(telemetry.dfsCalls).toBe(0);
    expect(res.changedGiverIds).toHaveLength(2);
    expect(getCycleLengths(res.assignment)).toEqual([19]);
  });

  it("splices late joiner in O(n) with 1 existing change", () => {
    const ids = makeIds(10);
    const current = makeCycle(ids);
    const telemetry: SolverTelemetry = { dfsCalls: 0, tierUsed: "" };

    const res = addLateJoiner(
      current,
      "late",
      [],
      ["p0", "p1", "p2"],
      "single_cycle",
      makeSeededRng(5),
      { telemetry },
    );

    expect(telemetry.tierUsed).toBe("tier1_splice");
    expect(telemetry.dfsCalls).toBe(0);
    expect(res.changedGiverIds).toHaveLength(1);
    expect(getCycleLengths(res.assignment)).toEqual([11]);
  });
});

describe("santa-solver — A7 Pruning, locked sub-cycles, blind errors & truncation", () => {
  it("throws blind LOCKED_TARGET_DROPPED without leaking orphanGiver ID", () => {
    const ids = makeIds(5);
    const current = makeCycle(ids);
    // p1 gives to p2; lock p1 and drop p2
    let thrown: SolverError | null = null;
    try {
      removeParticipant(current, "p2", [], ["p1"], "auto", makeSeededRng(1));
    } catch (err) {
      thrown = err as SolverError;
    }
    expect(thrown).toBeInstanceOf(SolverError);
    expect(thrown?.code).toBe("LOCKED_TARGET_DROPPED");
    expect(thrown?.message).not.toContain("p1");
  });

  it("fails immediately when locked edges form a closed sub-cycle under single_cycle", () => {
    const c1 = makeCycle(["p0", "p1", "p2"]);
    const c2 = makeCycle(["p3", "p4", "p5"]);
    const current = { ...c1, ...c2 };
    // Lock the entire 3-cycle [p0,p1,p2], ban p3->p4 to force repair under single_cycle
    const telemetry: SolverTelemetry = { dfsCalls: 0, tierUsed: "" };
    expect(() =>
      repairAfterExclusionChange(
        current,
        [{ from: "p3", to: "p4", mutual: false }],
        ["p0", "p1", "p2"],
        "single_cycle",
        makeSeededRng(3),
        { telemetry },
      ),
    ).toThrowError(SolverError);
    expect(telemetry.dfsCalls).toBe(0);
  });

  it("throws LOCKED_EDGE_CONFLICT if a locked edge violates an exclusion", () => {
    const current = makeCycle(makeIds(6));
    let thrown: SolverError | null = null;
    try {
      repairAfterExclusionChange(
        current,
        [{ from: "p0", to: "p1", mutual: false }],
        ["p0"],
        "auto",
      );
    } catch (err) {
      thrown = err as SolverError;
    }
    expect(thrown?.code).toBe("LOCKED_EDGE_CONFLICT");
  });

  it("handles dense n=20 exclusion repair & reports truncated accurately under tight budget", () => {
    const ids = makeIds(20);
    const current = makeCycle(ids);
    const rng = makeSeededRng(12345);
    const exclusions: Exclusion[] = [];
    // Add 35 directed bans (including several breaking current edges)
    for (let i = 0; i < 6; i++) {
      exclusions.push({ from: ids[i * 3], to: ids[(i * 3 + 1) % 20], mutual: false });
    }
    for (let i = 0; i < 29; i++) {
      const a = ids[rng(20)];
      const b = ids[rng(20)];
      if (a !== b && current[a] !== b) {
        exclusions.push({ from: a, to: b, mutual: false });
      }
    }

    const start = Date.now();
    const res = repairAfterExclusionChange(current, exclusions, [], "auto", makeSeededRng(88), {
      stepBudget: 50_000,
    });
    const elapsed = Date.now() - start;
    expect(elapsed).toBeLessThan(5_000);
    assertValidAssignment(res.assignment, ids, exclusions, res.modeUsed);
    expect(typeof res.truncated).toBe("boolean");

    // Tiny step budget forces truncation check on a multi-break single_cycle repair
    const multiEx: Exclusion[] = [];
    for (let i = 0; i < 10; i++) {
      multiEx.push({ from: ids[i * 2], to: ids[(i * 2 + 1) % 20], mutual: false });
    }
    try {
      const tiny = repairAfterExclusionChange(
        current,
        multiEx,
        [],
        "single_cycle",
        makeSeededRng(12),
        { stepBudget: 5 },
      );
      expect(tiny.truncated).toBe(true);
    } catch (err) {
      expect((err as SolverError).code).toBe("NO_VALID_DRAW");
    }
  });

  it("handles dense n=20 multi-dropout sequentially while preserving all invariants", () => {
    const ids = makeIds(20);
    const rng = makeSeededRng(777);
    const exclusions: Exclusion[] = [];
    for (let i = 0; i < 20; i++) {
      for (let j = i + 1; j < 20; j++) {
        if (rng(100) < 15) exclusions.push({ from: ids[i], to: ids[j], mutual: true });
      }
    }

    let current = generateDraw(ids, exclusions, "auto", makeSeededRng(2026)).assignment;
    let remaining = [...ids];
    for (let drop = 0; drop < 4; drop++) {
      const victim = remaining[remaining.length - 1];
      // Lock 4 safe givers that are neither victim nor pointing to victim
      const locked = remaining.filter((id) => id !== victim && current[id] !== victim).slice(0, 4);
      const res = removeParticipant(current, victim, exclusions, locked, "auto", makeSeededRng(drop + 10));
      remaining = remaining.filter((id) => id !== victim);
      assertValidAssignment(res.assignment, remaining, exclusions, res.modeUsed, locked, current);
      current = res.assignment;
    }
    expect(Object.keys(current)).toHaveLength(16);
  });

  it("ISS-001 regression: 1-break exclusion repair uses 0 DFS & 6-break is non-truncated exact 6 changes", () => {
    const ids = makeIds(20);
    const current = makeCycle(ids);

    const t1: SolverTelemetry = { dfsCalls: 0, tierUsed: "" };
    const r1 = repairAfterExclusionChange(
      current,
      [{ from: "p3", to: "p4", mutual: false }],
      [],
      "auto",
      makeSeededRng(42),
      { telemetry: t1 },
    );
    expect(t1.tierUsed).toBe("tier2_3opt");
    expect(t1.dfsCalls).toBe(0);
    expect(r1.changedGiverIds).toHaveLength(3);

    const ex6: Exclusion[] = [];
    for (let b = 0; b < 6; b++) {
      const idx = (b * 3) % 20;
      ex6.push({ from: ids[idx], to: ids[(idx + 1) % 20], mutual: false });
    }
    const r6 = repairAfterExclusionChange(current, ex6, [], "auto", makeSeededRng(43));
    expect(r6.truncated).toBe(false);
    expect(r6.changedGiverIds).toHaveLength(6);
  });
});
