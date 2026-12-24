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
  /** True when parent AdminDashboard is saving config, drawing, or refreshing overview. */
  overviewBusy?: boolean;
  onResult: (message: string, nudge?: string) => Promise<void>;
}

export function ClubOpsDrawer({
  data,
  strategy,
  overviewBusy = false,
  onResult,
}: ClubOpsDrawerProps) {
  const [exclusions, setExclusions] = useState<ExclusionItem[]>([]);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [mutual, setMutual] = useState(true);
  const [peekConfirm1, setPeekConfirm1] = useState(false);
  const [peekHolding, setPeekHolding] = useState(false);
  const [pairings, setPairings] = useState<PeekPairing[] | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"none" | "rollback" | "wipe">("none");
  const [lockedDropTargetId, setLockedDropTargetId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const inFlightRef = useRef(false);
  const holdTimerRef = useRef<number | null>(null);

  const controlsBusy = actionBusy || overviewBusy;

  async function runExclusive(task: () => Promise<void>) {
    if (inFlightRef.current || overviewBusy) return;
    inFlightRef.current = true;
    setActionBusy(true);
    try {
      await task();
    } finally {
      inFlightRef.current = false;
      setActionBusy(false);
    }
  }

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
    await runExclusive(async () => {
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
    });
  }

  async function spliceLateJoiner(participantId: string) {
    await runExclusive(async () => {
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
    });
  }

  async function deleteOrRepairUser(participantId: string, revealLockedGiver = false) {
    await runExclusive(async () => {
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
          setLockedDropTargetId(participantId);
          await onResult(
            "LOCKED_TARGET_DROPPED: A locked giver is assigned to this participant (hidden by default).",
          );
          return;
        }
        setLockedDropTargetId(null);
        const extra = out.lockedGiverName
          ? ` Locked giver: ${out.lockedGiverName}.`
          : "";
        await onResult(`${out.message ?? out.error}${extra}`);
      } else {
        setLockedDropTargetId(null);
        await onResult(
          `Action: ${out.action} (${out.deletedName}). Changed: ${out.changedGiverNames?.join(", ") || "none"}.`,
          out.whatsappNudge,
        );
      }
    });
  }

  async function toggleCheckIn(participantId: string, checkedIn: boolean) {
    await runExclusive(async () => {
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
    });
  }

  async function handleRollback() {
    await runExclusive(async () => {
      setPendingAction("none");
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
    });
  }

  async function handleWipe() {
    await runExclusive(async () => {
      setPendingAction("none");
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
    });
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
      aria-busy={controlsBusy}
      className="rounded-2xl border border-cream/12 bg-surface p-5"
      onToggle={(e) => {
        const isOpen = (e.target as HTMLDetailsElement).open;
        setDrawerOpen(isOpen);
        if (isOpen) {
          void loadExclusions();
        }
      }}
    >
      <summary className="flex cursor-pointer items-center justify-between gap-2 font-display text-base font-medium text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">
        <span>
          Club Ops{" "}
          <span className="font-sans text-xs font-normal text-cream/60">
            ({drawerOpen ? "Open" : "Collapsed"})
          </span>
        </span>
        <span
          aria-live="polite"
          className={`font-sans text-[11px] font-medium text-gold/85 transition-opacity ${
            controlsBusy ? "opacity-100" : "opacity-0"
          }`}
        >
          Syncing…
        </span>
      </summary>

      <div className="mt-5 flex flex-col gap-6 border-t border-cream/10 pt-5 text-xs">
        <section>
          <h3 className="text-sm font-semibold text-cream">
            Member Actions (Check-In / Purge / Repair Dropout)
          </h3>
          {lockedDropTargetId && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gold/45 bg-gold/12 px-3 py-2.5 text-cream">
              <span>
                Locked giver is assigned to this dropped member. Reveal the
                locked giver&apos;s name (SPOILER)?
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={controlsBusy}
                  onClick={() => setLockedDropTargetId(null)}
                  className="min-h-[32px] rounded-md border border-cream/25 px-2.5 py-1 text-cream/85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Keep Blind
                </button>
                <button
                  type="button"
                  disabled={controlsBusy}
                  onClick={() => {
                    const target = lockedDropTargetId;
                    setLockedDropTargetId(null);
                    void deleteOrRepairUser(target, true);
                  }}
                  className="min-h-[32px] rounded-md bg-seal-red px-2.5 py-1 font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Reveal Locked Giver
                </button>
              </div>
            </div>
          )}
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
                      disabled={controlsBusy}
                      onClick={() => void toggleCheckIn(m.id, !m.checked_in)}
                      className="min-h-[36px] rounded-md border border-cream/20 px-2.5 py-1 text-cream/85 hover:border-gold disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {m.checked_in ? "Undo Check-In" : "Check In"}
                    </button>
                    <button
                      type="button"
                      disabled={controlsBusy || (data.event.status === "drawn" && !m.active)}
                      title={
                        data.event.status === "drawn" && !m.active
                          ? "Kept inactive to preserve rollback snapshot integrity"
                          : undefined
                      }
                      onClick={() => void deleteOrRepairUser(m.id)}
                      className="min-h-[36px] rounded-md border border-seal-red/50 px-2.5 py-1 text-red-200 hover:bg-seal-red/20 disabled:cursor-not-allowed disabled:border-cream/15 disabled:text-cream/40 disabled:hover:bg-transparent"
                    >
                      {data.event.status === "open"
                        ? "Purge User"
                        : !m.active
                          ? "Already Inactive"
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
                    disabled={controlsBusy || data.event.status !== "drawn"}
                    onClick={() => void spliceLateJoiner(m.id)}
                    className="min-h-[36px] rounded-md bg-gold px-2.5 py-1 font-semibold text-night disabled:cursor-not-allowed disabled:opacity-50"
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
          <div className="mt-2 flex flex-wrap items-end gap-2.5">
            <label className="flex flex-col gap-1 text-[11px] text-cream/70">
              <span>From member</span>
              <select
                aria-label="Exclusion from member"
                disabled={controlsBusy}
                value={fromId}
                onChange={(e) => setFromId(e.target.value)}
                className="min-h-[38px] rounded-md border border-cream/18 bg-night/75 px-2.5 py-1.5 text-cream focus-visible:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <option value="">Select member…</option>
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[11px] text-cream/70">
              <span>To member</span>
              <select
                aria-label="Exclusion to member"
                disabled={controlsBusy}
                value={toId}
                onChange={(e) => setToId(e.target.value)}
                className="min-h-[38px] rounded-md border border-cream/18 bg-night/75 px-2.5 py-1.5 text-cream focus-visible:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <option value="">Select member…</option>
                {data.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-h-[38px] items-center gap-1.5 text-cream/85">
              <input
                type="checkbox"
                disabled={controlsBusy}
                checked={mutual}
                onChange={(e) => setMutual(e.target.checked)}
                className="accent-gold disabled:opacity-55"
              />
              Mutual
            </label>
            <button
              type="button"
              disabled={controlsBusy || !fromId || !toId || fromId === toId}
              onClick={() => void mutateExclusion("add", fromId, toId, mutual)}
              className="min-h-[38px] rounded-md bg-cream px-3 py-1.5 font-medium text-night disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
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
                    disabled={controlsBusy}
                    onClick={() =>
                      void mutateExclusion(
                        "remove",
                        ex.from_id,
                        ex.to_id,
                        ex.mutual,
                      )
                    }
                    className="text-cream/65 underline hover:text-cream disabled:cursor-not-allowed disabled:opacity-40"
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
              disabled={controlsBusy || data.history.length < 2}
              onClick={() => setPendingAction("rollback")}
              className="min-h-[38px] rounded-md border border-cream/25 px-3 py-1.5 text-cream/90 hover:border-gold disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              Rollback to Previous Snapshot
            </button>
            <button
              type="button"
              disabled={controlsBusy}
              onClick={() => setPendingAction("wipe")}
              className="min-h-[38px] rounded-md border border-seal-red/60 bg-seal-red/15 px-3 py-1.5 text-red-100 hover:bg-seal-red/30 disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              Post-Event Wipe (PII &amp; Assignments)
            </button>
          </div>
          {pendingAction !== "none" && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-seal-red/50 bg-seal-red/12 px-3 py-2.5 text-cream">
              <span>
                {pendingAction === "rollback"
                  ? "Confirm rollback to the previous assignment snapshot?"
                  : "PERMANENTLY wipe wishlists, photos, exclusions, and assignments?"}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={controlsBusy}
                  onClick={() => setPendingAction("none")}
                  className="min-h-[32px] rounded-md border border-cream/25 px-2.5 py-1 text-cream/85 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={controlsBusy}
                  onClick={() =>
                    void (pendingAction === "rollback" ? handleRollback() : handleWipe())
                  }
                  className="min-h-[32px] rounded-md bg-seal-red px-2.5 py-1 font-semibold text-cream disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Confirm
                </button>
              </div>
            </div>
          )}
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
