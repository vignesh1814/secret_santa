import { performance } from "node:perf_hooks";
import {
  SolverError,
  addLateJoiner,
  generateDraw,
  removeParticipant,
  repairAfterExclusionChange,
  type Exclusion,
  type RngFn,
  type SolverTelemetry,
  type Strategy,
} from "../src/lib/santa-solver";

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

function makeRandomExclusions(
  ids: string[],
  edgeProbability: number,
  mutual: boolean,
  rng: RngFn,
): Exclusion[] {
  const out: Exclusion[] = [];
  const scale = 10_000;
  const threshold = Math.round(edgeProbability * scale);
  for (let i = 0; i < ids.length; i++) {
    for (let j = mutual ? i + 1 : 0; j < ids.length; j++) {
      if (i === j) continue;
      if (rng(scale) < threshold) {
        out.push({ from: ids[i], to: ids[j], mutual });
      }
    }
  }
  return out;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

interface BenchRow {
  scenario: string;
  runs: number;
  ok: number;
  infeasible: number;
  truncated: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  avgDfs: number;
  avgChanged: number;
  tiers: Record<string, number>;
  throughputPerSec: number;
}

function runBench(
  scenario: string,
  runs: number,
  fn: (i: number, telemetry: SolverTelemetry) => { changed: number; truncated: boolean },
): BenchRow {
  const times: number[] = [];
  const tiers: Record<string, number> = {};
  let ok = 0;
  let infeasible = 0;
  let truncated = 0;
  let totalDfs = 0;
  let totalChanged = 0;

  const wallStart = performance.now();
  for (let i = 0; i < runs; i++) {
    const telemetry: SolverTelemetry = { dfsCalls: 0, tierUsed: "none" };
    const t0 = performance.now();
    try {
      const r = fn(i, telemetry);
      const dt = performance.now() - t0;
      times.push(dt);
      ok++;
      if (r.truncated) truncated++;
      totalDfs += telemetry.dfsCalls;
      totalChanged += r.changed;
      tiers[telemetry.tierUsed] = (tiers[telemetry.tierUsed] ?? 0) + 1;
    } catch (err) {
      const dt = performance.now() - t0;
      times.push(dt);
      if (
        err instanceof SolverError &&
        (err.code === "NO_VALID_DRAW" || err.code === "BOXED_IN_PARTICIPANT")
      ) {
        infeasible++;
      } else {
        throw err;
      }
    }
  }
  const wallMs = performance.now() - wallStart;
  times.sort((a, b) => a - b);

  const round3 = (x: number) => Number(x.toFixed(3));
  return {
    scenario,
    runs,
    ok,
    infeasible,
    truncated,
    p50Ms: round3(percentile(times, 50)),
    p95Ms: round3(percentile(times, 95)),
    p99Ms: round3(percentile(times, 99)),
    maxMs: round3(times[times.length - 1] ?? 0),
    avgDfs: ok > 0 ? Number((totalDfs / ok).toFixed(1)) : 0,
    avgChanged: ok > 0 ? Number((totalChanged / ok).toFixed(2)) : 0,
    tiers,
    throughputPerSec: wallMs > 0 ? Math.round((runs / wallMs) * 1000) : 0,
  };
}

function main() {
  const rows: BenchRow[] = [];

  // 1. generateDraw across club sizes
  for (const n of [3, 5, 10, 15, 20]) {
    const ids = makeIds(n);
    rows.push(
      runBench(`generateDraw n=${n} (no exclusions, auto)`, 500, (i, telemetry) => {
        const res = generateDraw(ids, [], "auto", makeSeededRng(1000 + i), { telemetry });
        return { changed: 0, truncated: res.truncated };
      }),
    );
  }

  // 2. generateDraw n=20 with mutual exclusions (15%, 35%, 50% density)
  const ids20 = makeIds(20);
  for (const density of [0.15, 0.35, 0.5]) {
    for (const strategy of ["auto", "single_cycle"] as Strategy[]) {
      rows.push(
        runBench(
          `generateDraw n=20 mutual=${Math.round(density * 100)}% (${strategy})`,
          200,
          (i, telemetry) => {
            const rng = makeSeededRng(20_000 + i * 31);
            const ex = makeRandomExclusions(ids20, density, true, rng);
            const res = generateDraw(ids20, ex, strategy, makeSeededRng(50_000 + i), { telemetry });
            return { changed: 0, truncated: res.truncated };
          },
        ),
      );
    }
  }

  // 3. generateDraw n=20 no_two_cycles with 35% mutual exclusions
  rows.push(
    runBench("generateDraw n=20 mutual=35% (no_two_cycles)", 200, (i, telemetry) => {
      const rng = makeSeededRng(30_000 + i * 17);
      const ex = makeRandomExclusions(ids20, 0.35, true, rng);
      const res = generateDraw(ids20, ex, "no_two_cycles", makeSeededRng(60_000 + i), {
        telemetry,
      });
      return { changed: 0, truncated: res.truncated };
    }),
  );

  // 4. addLateJoiner n=19 -> 20
  const ids19 = makeIds(19);
  const cycle19 = makeCycle(ids19);
  rows.push(
    runBench("addLateJoiner 19->20 (50% locked, single_cycle)", 300, (i, telemetry) => {
      const locked = ids19.filter((_, idx) => idx % 2 === 0);
      const res = addLateJoiner(cycle19, "late", [], locked, "single_cycle", makeSeededRng(i + 1), {
        telemetry,
      });
      return { changed: res.changedGiverIds.length, truncated: res.truncated };
    }),
  );

  // 5. removeParticipant n=20 -> 19
  const cycle20 = makeCycle(ids20);
  rows.push(
    runBench("removeParticipant 20->19 (open bypass, single_cycle)", 300, (i, telemetry) => {
      const res = removeParticipant(cycle20, "p10", [], [], "single_cycle", makeSeededRng(i + 1), {
        telemetry,
      });
      return { changed: res.changedGiverIds.length, truncated: res.truncated };
    }),
  );

  rows.push(
    runBench("removeParticipant 20->19 (blocked bypass -> 3-opt)", 300, (i, telemetry) => {
      const res = removeParticipant(
        cycle20,
        "p10",
        [{ from: "p9", to: "p11", mutual: false }],
        [],
        "single_cycle",
        makeSeededRng(i + 1),
        { telemetry },
      );
      return { changed: res.changedGiverIds.length, truncated: res.truncated };
    }),
  );

  rows.push(
    runBench("removeParticipant 20->19 (blocked bypass -> 2-chg)", 300, (i, telemetry) => {
      const res = removeParticipant(
        cycle20,
        "p10",
        [{ from: "p9", to: "p11", mutual: false }],
        [],
        "no_two_cycles",
        makeSeededRng(i + 1),
        { telemetry },
      );
      return { changed: res.changedGiverIds.length, truncated: res.truncated };
    }),
  );

  // 6. repairAfterExclusionChange n=20 (1, 3, and 6 broken current edges + random bans)
  for (const breaks of [1, 3, 6]) {
    rows.push(
      runBench(
        `repairExclusion n=20 (${breaks} broken edges, auto)`,
        50,
        (i, telemetry) => {
          const ex: Exclusion[] = [];
          for (let b = 0; b < breaks; b++) {
            const idx = (b * 3) % 20;
            ex.push({ from: ids20[idx], to: ids20[(idx + 1) % 20], mutual: false });
          }
          const rng = makeSeededRng(90_000 + i * 13);
          for (let k = 0; k < 20; k++) {
            const a = ids20[rng(20)];
            const b = ids20[rng(20)];
            if (a !== b && cycle20[a] !== b) ex.push({ from: a, to: b, mutual: false });
          }
          const res = repairAfterExclusionChange(
            cycle20,
            ex,
            [],
            "auto",
            makeSeededRng(95_000 + i),
            { telemetry },
          );
          return { changed: res.changedGiverIds.length, truncated: res.truncated };
        },
      ),
    );
  }

  console.log("\n=== XploR XR Secret Santa Solver Benchmark ===\n");
  console.log(
    [
      "Scenario".padEnd(54),
      "OK/N".padStart(8),
      "p50ms".padStart(8),
      "p95ms".padStart(8),
      "p99ms".padStart(8),
      "maxMs".padStart(8),
      "avgDFS".padStart(8),
      "avgChg".padStart(7),
      "ops/s".padStart(8),
      "  Tiers / Trunc",
    ].join(" "),
  );
  console.log("-".repeat(145));
  for (const r of rows) {
    const tierStr = Object.entries(r.tiers)
      .map(([k, v]) => `${k}:${v}`)
      .join(",");
    const extra = r.truncated > 0 ? ` TRUNC=${r.truncated}` : "";
    console.log(
      [
        r.scenario.padEnd(54),
        `${r.ok}/${r.runs}`.padStart(8),
        r.p50Ms.toFixed(3).padStart(8),
        r.p95Ms.toFixed(3).padStart(8),
        r.p99Ms.toFixed(3).padStart(8),
        r.maxMs.toFixed(3).padStart(8),
        String(r.avgDfs).padStart(8),
        String(r.avgChanged).padStart(7),
        String(r.throughputPerSec).padStart(8),
        `  ${tierStr}${extra}`,
      ].join(" "),
    );
  }
  console.log("\nJSON_SUMMARY:" + JSON.stringify(rows));
}

main();
