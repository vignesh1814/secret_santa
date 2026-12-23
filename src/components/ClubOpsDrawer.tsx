"use client";

import { useEffect, useRef, useState } from "react";
import type { OverviewData } from "./AdminDashboard";

interface ExclusionItem {
  from_id: string;
  from_name: string;
  to_id: string;
  to_name: string;
  mutual: boolean;
}

interface PeekPairing {
  giver_id: string;
  giver_name: string;
  receiver_id: string;
  receiver_name: string;
  gift_bought: boolean;
}

interface ClubOpsDrawerProps {
  data: OverviewData;
  strategy: "auto" | "single_cycle" | "no_two_cycles";
  onResult: (message: string, nudge?: string) => Promise<void>;
}

export function ClubOpsDrawer({ data, strategy, onResult }: ClubOpsDrawerProps) {
  const [exclusions, setExclusions] = useState<ExclusionItem[]>([]);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [mutual, setMutual] = useState(true);
  const [peekConfirm1, setPeekConfirm1] = useState(false);
  const [peekHolding, setPeekHolding] = useState(false);
  const [pairings, setPairings] = useState<PeekPairing[] | null>(null);
  const holdTimerRef = useRef<number | null>(null);

  async function loadExclusions() {
    const res = await fetch("/api/admin/ops/exclusions", { cache: "no-store" });
    if (res.ok) {
      const out = await res.json();
      setExclusions(out.exclusions ?? []);
    }
  }

  useEffect(() => {
    return () => {
      if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    };
  }, []);

  async function mutateExclusion(
    action: "add" | "remove",
    fId: string,
    tId: string,
    isMutual: boolean,
  ) {
    const res = await fetch("/api/admin/ops/exclusions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedDrawVersion: data.event.draw_version,
        action,
        fromId: fId,
        toId: tId,
        mutual: isMutual,
        strategy,
      }),
    });
    const out = await res.json();
    if (!res.ok) {
      await onResult(out.message ?? out.error ?? "Exclusion update failed.");
    } else {
      await loadExclusions();
      await onResult(
        out.repaired
          ? `Exclusion updated & repaired (${out.changedGiverNames.join(", ")}).`
          : "Exclusion updated.",
        out.whatsappNudge,
      );
    }
  }

  async function spliceLateJoiner(participantId: string) {
    const res = await fetch("/api/admin/ops/late-joiner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedDrawVersion: data.event.draw_version,
        participantId,
        strategy,
      }),
    });
    const out = await res.json();
    if (!res.ok) {
      await onResult(out.message ?? out.error ?? "Splice failed.");
    } else {
      await onResult(
        `Spliced ${out.splicedName}. Changed: ${out.changedGiverNames.join(", ") || "none"}.`,
        out.whatsappNudge,
      );
    }
  }

  async function deleteOrRepairUser(participantId: string, revealLockedGiver = false) {
    const res = await fetch(
      `/api/admin/ops/users/${encodeURIComponent(participantId)}`,
      {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedDrawVersion: data.event.draw_version,
          revealLockedGiver,
          strategy,
        }),
      },
    );
    const out = await res.json();
    if (!res.ok) {
      if (out.error === "LOCKED_TARGET_DROPPED" && !revealLockedGiver) {
        const reveal = window.confirm(
          "LOCKED_TARGET_DROPPED: A locked giver is assigned to this participant. Reveal the locked giver's name (SPOILER)?",
        );
        if (reveal) {
          await deleteOrRepairUser(participantId, true);
        } else {
          await onResult("Cancelled (blind LOCKED_TARGET_DROPPED).");
        }
        return;
      }
      const extra = out.lockedGiverName
        ? ` Locked giver: ${out.lockedGiverName}.`
        : "";
      await onResult(`${out.message ?? out.error}${extra}`);
    } else {
      await onResult(
        `Action: ${out.action} (${out.deletedName}). Changed: ${out.changedGiverNames?.join(", ") || "none"}.`,
        out.whatsappNudge,
      );
    }
  }

  async function toggleCheckIn(participantId: string, checkedIn: boolean) {
    const res = await fetch("/api/admin/ops/checkin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participantId, checkedIn }),
    });
    if (!res.ok) {
      const out = await res.json();
      await onResult(out.message ?? out.error ?? "Check-in update failed.");
    } else {
      await onResult("Updated check-in status.");
    }
  }

  async function handleRollback() {
    if (!window.confirm("Roll back to the previous assignment snapshot?")) return;
    const res = await fetch("/api/admin/ops/rollback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expectedDrawVersion: data.event.draw_version }),
    });
    const out = await res.json();
    if (!res.ok) {
      await onResult(out.message ?? out.error ?? "Rollback failed.");
    } else {
      await onResult(
        `Rolled back to snapshot v${out.restoredFromVersion}. Changed: ${out.changedGiverNames.join(", ") || "none"}.`,
        out.whatsappNudge,
      );
    }
  }

  async function handleWipe() {
    if (
      !window.confirm(
        "PERMANENTLY wipe wishlists, photos, exclusions, and assignments?",
      )
    ) {
      return;
    }
    const res = await fetch("/api/admin/ops/wipe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedDrawVersion: data.event.draw_version,
        confirmWipe: true,
      }),
    });
    const out = await res.json();
    if (!res.ok) {
      await onResult(out.message ?? out.error ?? "Wipe failed.");
    } else {
      setPairings(null);
      await onResult("Event wiped and archived.");
    }
  }

  async function fetchEmergencyPeek() {
    const res = await fetch("/api/admin/ops/peek", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmSpoilerPeek: true }),
    });
    const out = await res.json();
    if (!res.ok) {
      await onResult(out.message ?? out.error ?? "Emergency peek failed.");
    } else {
      setPairings(out.pairings ?? []);
    }
  }

  const pendingJoiners = data.members.filter((m) => !m.active);

  return (
    <details
      className="rounded-2xl border border-cream/12 bg-surface p-5"
      onToggle={(e) => {
        if ((e.target as HTMLDetailsElement).open) {
          void loadExclusions();
        }
      }}
    >
      <summary className="cursor-pointer font-display text-base font-medium text-cream">
        Club Ops{" "}
        <span className="font-sans text-xs font-normal text-cream/55">
          (Collapsed by default)
        </span>
      </summary>

      <div className="mt-5 flex flex-col gap-6 border-t border-cream/10 pt-5 text-xs">
        <section>
          <h3 className="text-sm font-semibold text-cream">
            Member Actions (Check-In / Purge / Repair Dropout)
          </h3>
          {data.members.length === 0 ? (
            <p className="mt-2 text-cream/55">No members yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-cream/10 rounded-lg border border-cream/10">
              {data.members.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                >
                  <span className="text-cream/90">
                    <strong className="font-medium">{m.name}</strong>{" "}
                    <span className="text-cream/50">
                      ({m.active ? "active" : "inactive"})
                    </span>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void toggleCheckIn(m.id, !m.checked_in)}
                      className="rounded-md border border-cream/20 px-2.5 py-1 text-cream/85 hover:border-gold"
                    >
                      {m.checked_in ? "Undo Check-In" : "Check In"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteOrRepairUser(m.id)}
                      className="rounded-md border border-seal-red/50 px-2.5 py-1 text-red-200 hover:bg-seal-red/20"
                    >
                      {data.event.status === "open"
                        ? "Purge User"
                        : "Repair Dropout"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-cream">
            Splice Late Joiner
          </h3>
          {pendingJoiners.length === 0 ? (
            <p className="mt-1.5 text-cream/55">No inactive/pending joiners.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {pendingJoiners.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cream/10 bg-night/50 px-3 py-2"
                >
                  <span>
                    {m.name} ({m.email})
                  </span>
                  <button
                    type="button"
                    disabled={data.event.status !== "drawn"}
                    onClick={() => void spliceLateJoiner(m.id)}
                    className="rounded-md bg-gold px-2.5 py-1 font-semibold text-night disabled:opacity-50"
                  >
                    Splice Into Draw
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-cream">Exclusions</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={fromId}
              onChange={(e) => setFromId(e.target.value)}
              className="rounded-md border border-cream/18 bg-night/75 px-2.5 py-1.5 text-cream"
            >
              <option value="">From…</option>
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              value={toId}
              onChange={(e) => setToId(e.target.value)}
              className="rounded-md border border-cream/18 bg-night/75 px-2.5 py-1.5 text-cream"
            >
              <option value="">To…</option>
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-1.5 text-cream/85">
              <input
                type="checkbox"
                checked={mutual}
                onChange={(e) => setMutual(e.target.checked)}
                className="accent-gold"
              />
              Mutual
            </label>
            <button
              type="button"
              disabled={!fromId || !toId || fromId === toId}
              onClick={() => void mutateExclusion("add", fromId, toId, mutual)}
              className="rounded-md bg-cream px-3 py-1.5 font-medium text-night disabled:opacity-45"
            >
              Add Exclusion
            </button>
          </div>
          {exclusions.length > 0 && (
            <ul className="mt-2.5 space-y-1.5">
              {exclusions.map((ex) => (
                <li
                  key={`${ex.from_id}-${ex.to_id}`}
                  className="flex items-center justify-between gap-2 rounded-md border border-cream/10 bg-night/50 px-3 py-1.5"
                >
                  <span>
                    {ex.from_name} {ex.mutual ? "↔" : "→"} {ex.to_name}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      void mutateExclusion(
                        "remove",
                        ex.from_id,
                        ex.to_id,
                        ex.mutual,
                      )
                    }
                    className="text-cream/65 underline hover:text-cream"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-cream">
            1-Click Rollback &amp; Post-Event Wipe
          </h3>
          <div className="mt-2 flex flex-wrap gap-2.5">
            <button
              type="button"
              disabled={data.history.length < 2}
              onClick={() => void handleRollback()}
              className="rounded-md border border-cream/25 px-3 py-1.5 text-cream/90 hover:border-gold disabled:opacity-45"
            >
              Rollback to Previous Snapshot
            </button>
            <button
              type="button"
              onClick={() => void handleWipe()}
              className="rounded-md border border-seal-red/60 bg-seal-red/15 px-3 py-1.5 text-red-100 hover:bg-seal-red/30"
            >
              Post-Event Wipe (PII &amp; Assignments)
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-gold/25 bg-night/50 p-4">
          <h3 className="text-sm font-semibold text-gold">
            Emergency Peek (Double-Confirm Press-and-Hold)
          </h3>
          <label className="mt-2 flex items-center gap-2 text-cream/85">
            <input
              type="checkbox"
              checked={peekConfirm1}
              onChange={(e) => {
                setPeekConfirm1(e.target.checked);
                if (!e.target.checked) setPairings(null);
              }}
              className="accent-gold"
            />
            I understand this reveals Secret Santa pairings.
          </label>
          {peekConfirm1 && (
            <div className="mt-3">
              <button
                type="button"
                onPointerDown={() => {
                  setPeekHolding(true);
                  holdTimerRef.current = window.setTimeout(() => {
                    setPeekHolding(false);
                    void fetchEmergencyPeek();
                  }, 1200);
                }}
                onPointerUp={() => {
                  setPeekHolding(false);
                  if (holdTimerRef.current)
                    window.clearTimeout(holdTimerRef.current);
                }}
                onPointerLeave={() => {
                  setPeekHolding(false);
                  if (holdTimerRef.current)
                    window.clearTimeout(holdTimerRef.current);
                }}
                className="rounded-md bg-seal-red px-3.5 py-2 font-semibold text-cream"
              >
                {peekHolding ? "Keep holding…" : "Hold 1.2s to Load Pairings"}
              </button>
            </div>
          )}
          {pairings && (
            <div className="mt-3">
              <button
                type="button"
                onClick={() => setPairings(null)}
                className="mb-2 text-cream/70 underline"
              >
                Hide Pairings
              </button>
              <div className="overflow-x-auto rounded-lg border border-cream/10">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-surface text-[10px] uppercase tracking-wider text-cream/65">
                    <tr>
                      <th className="px-3 py-2 font-medium">Giver</th>
                      <th className="px-3 py-2 font-medium">Receiver</th>
                      <th className="px-3 py-2 font-medium">Locked</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-cream/10">
                    {pairings.map((p) => (
                      <tr key={p.giver_id}>
                        <td className="px-3 py-2">{p.giver_name}</td>
                        <td className="px-3 py-2">{p.receiver_name}</td>
                        <td className="px-3 py-2">{p.gift_bought ? "Yes" : "No"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>
    </details>
  );
}
