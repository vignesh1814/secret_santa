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
    const res = await fetch(`/api/admin/ops/users/${encodeURIComponent(participantId)}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedDrawVersion: data.event.draw_version,
        revealLockedGiver,
        strategy,
      }),
    });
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
      const extra = out.lockedGiverName ? ` Locked giver: ${out.lockedGiverName}.` : "";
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
      await onResult(`Updated check-in status.`);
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
    if (!window.confirm("PERMANENTLY wipe wishlists, photos, exclusions, and assignments?")) {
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
      onToggle={(e) => {
        if ((e.target as HTMLDetailsElement).open) {
          void loadExclusions();
        }
      }}
    >
      <summary>
        <strong>Club Ops (Collapsed by Default)</strong>
      </summary>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", marginTop: "1rem" }}>
        <section>
          <h3>Member Actions (Delete / Dropout / Check-In)</h3>
          <ul>
            {data.members.map((m) => (
              <li key={m.id} style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                <span>
                  {m.name} ({m.active ? "active" : "inactive"})
                </span>
                <button
                  type="button"
                  onClick={() => void toggleCheckIn(m.id, !m.checked_in)}
                >
                  {m.checked_in ? "Undo Check-In" : "Check In"}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteOrRepairUser(m.id)}
                >
                  {data.event.status === "open" ? "Purge User" : "Repair Dropout / Deactivate"}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3>Splice Late Joiner</h3>
          {pendingJoiners.length === 0 ? (
            <p>No inactive/pending joiners.</p>
          ) : (
            <ul>
              {pendingJoiners.map((m) => (
                <li key={m.id}>
                  {m.name} ({m.email}){" "}
                  <button
                    type="button"
                    disabled={data.event.status !== "drawn"}
                    onClick={() => void spliceLateJoiner(m.id)}
                  >
                    Splice Into Draw
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3>Exclusions</h3>
          <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
            <select value={fromId} onChange={(e) => setFromId(e.target.value)}>
              <option value="">From...</option>
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select value={toId} onChange={(e) => setToId(e.target.value)}>
              <option value="">To...</option>
              {data.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <label>
              <input
                type="checkbox"
                checked={mutual}
                onChange={(e) => setMutual(e.target.checked)}
              />{" "}
              Mutual
            </label>
            <button
              type="button"
              disabled={!fromId || !toId || fromId === toId}
              onClick={() => void mutateExclusion("add", fromId, toId, mutual)}
            >
              Add Exclusion
            </button>
          </div>
          <ul>
            {exclusions.map((ex) => (
              <li key={`${ex.from_id}-${ex.to_id}`}>
                {ex.from_name} {ex.mutual ? "↔" : "→"} {ex.to_name}{" "}
                <button
                  type="button"
                  onClick={() => void mutateExclusion("remove", ex.from_id, ex.to_id, ex.mutual)}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3>1-Click Rollback &amp; Post-Event Wipe</h3>
          <div style={{ display: "flex", gap: "0.75rem" }}>
            <button
              type="button"
              disabled={data.history.length < 2}
              onClick={() => void handleRollback()}
            >
              Rollback to Previous Snapshot
            </button>
            <button type="button" onClick={() => void handleWipe()}>
              Post-Event Wipe (PII &amp; Assignments)
            </button>
          </div>
        </section>

        <section>
          <h3>Emergency Peek (Double-Confirm Press-and-Hold)</h3>
          <label>
            <input
              type="checkbox"
              checked={peekConfirm1}
              onChange={(e) => {
                setPeekConfirm1(e.target.checked);
                if (!e.target.checked) setPairings(null);
              }}
            />{" "}
            I understand this reveals Secret Santa pairings.
          </label>
          {peekConfirm1 && (
            <div style={{ marginTop: "0.5rem" }}>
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
                  if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
                }}
                onPointerLeave={() => {
                  setPeekHolding(false);
                  if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
                }}
              >
                {peekHolding ? "Keep holding..." : "Hold 1.2s to Load Pairings"}
              </button>
            </div>
          )}
          {pairings && (
            <div>
              <button type="button" onClick={() => setPairings(null)}>
                Hide Pairings
              </button>
              <ul>
                {pairings.map((p) => (
                  <li key={p.giver_id}>
                    {p.giver_name} → {p.receiver_name} {p.gift_bought ? "(locked)" : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </details>
  );
}
