"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatUtcToIstDisplay, formatUtcToIstInput } from "@/lib/time";
import { ClubOpsDrawer } from "./ClubOpsDrawer";

export interface OverviewData {
  event: {
    status: "open" | "drawn" | "archived";
    strategy: "auto" | "single_cycle" | "no_two_cycles";
    mode_used: "single_cycle" | "no_two_cycles" | null;
    join_open: boolean;
    wishlists_frozen: boolean;
    reveal_at: string | null;
    budget_note: string | null;
    draw_version: number;
  };
  metrics: {
    total_active: number;
    pending_joiners: number;
    wishlists_filled: number;
    matches_opened: number;
    gifts_bought: number;
    checked_in_count: number;
  };
  members: Array<{
    id: string;
    name: string;
    email: string;
    created_at: string;
    active: boolean;
    has_wishlist: boolean;
    match_opened: boolean;
    gift_bought: boolean;
    checked_in: boolean;
    assignment_version: number;
  }>;
  history: Array<{
    draw_version: number;
    reason: string;
    mode_used: string;
    created_at: string;
  }>;
}

export function AdminDashboard() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [budgetNote, setBudgetNote] = useState("");
  const [revealAtIst, setRevealAtIst] = useState("");
  const [wishlistsFrozen, setWishlistsFrozen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(true);
  const [newJoinCode, setNewJoinCode] = useState("");
  const [strategy, setStrategy] = useState<"auto" | "single_cycle" | "no_two_cycles">("auto");
  const [message, setMessage] = useState<string | null>(null);
  const [whatsappNudge, setWhatsappNudge] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview", { cache: "no-store" });
    if (!res.ok) {
      setMessage("Failed to load blind dashboard.");
      return;
    }
    const json = (await res.json()) as OverviewData;
    setData(json);
    if (json.event) {
      setBudgetNote(json.event.budget_note ?? "");
      setRevealAtIst(formatUtcToIstInput(json.event.reveal_at));
      setWishlistsFrozen(json.event.wishlists_frozen);
      setJoinOpen(json.event.join_open);
      setStrategy(json.event.strategy);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  if (!data || !data.event) {
    return <p>Loading blind dashboard...</p>;
  }

  async function saveConfig(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/config", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          budget_note: budgetNote.trim() || null,
          reveal_at_ist: revealAtIst ? revealAtIst : null,
          wishlists_frozen: wishlistsFrozen,
          join_open: joinOpen,
          strategy,
          new_join_code: newJoinCode.trim() || undefined,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setMessage(out.message ?? out.error ?? "Config update failed.");
      } else {
        setNewJoinCode("");
        setMessage(out.joinCodeRotated ? "Config saved & Join Code rotated." : "Config saved.");
        await loadOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  async function runDraw(confirmRedraw = false) {
    if (!data) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/draw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedDrawVersion: data.event.draw_version,
          confirmRedraw,
          strategy,
        }),
      });
      const out = await res.json();
      if (!res.ok) {
        setMessage(out.message ?? out.error ?? "Draw failed.");
      } else {
        const warnText =
          out.warnings?.length > 0 ? ` Warnings: ${out.warnings.join(" ")}` : "";
        setMessage(
          `Draw complete (v${out.drawVersion}, mode=${out.modeUsed}).${warnText}`,
        );
        setWhatsappNudge(out.whatsappNudge ?? "");
        await loadOverview();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <nav style={{ display: "flex", gap: "1rem" }}>
        <Link href="/">Home</Link>
        <Link href="/match">Participant Portal</Link>
        <button type="button" onClick={() => void loadOverview()}>
          Refresh
        </button>
      </nav>

      {message && <p role="status">{message}</p>}
      {whatsappNudge && (
        <div>
          <p>
            <strong>Blind Reassignment Nudge:</strong> {whatsappNudge}
          </p>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(whatsappNudge)}
          >
            Copy WhatsApp Nudge
          </button>
        </div>
      )}

      <section>
        <h2>Aggregate Counts (Blind)</h2>
        <p>
          Status: <code>{data.event.status}</code> | Draw v{data.event.draw_version} | Mode:{" "}
          <code>{data.event.mode_used ?? "none"}</code> | Reveal:{" "}
          {formatUtcToIstDisplay(data.event.reveal_at)}
        </p>
        <ul>
          <li>Active: {data.metrics.total_active}</li>
          <li>Pending Late Joiners: {data.metrics.pending_joiners}</li>
          <li>Wishlists Filled: {data.metrics.wishlists_filled}</li>
          <li>Matches Opened: {data.metrics.matches_opened}</li>
          <li>Gifts Bought: {data.metrics.gifts_bought}</li>
          <li>Checked In: {data.metrics.checked_in_count}</li>
        </ul>
      </section>

      <section>
        <h2>Event Config</h2>
        <form onSubmit={saveConfig}>
          <fieldset disabled={busy}>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem", maxWidth: "28rem" }}>
              <label>
                Budget Note{" "}
                <input
                  type="text"
                  value={budgetNote}
                  onChange={(e) => setBudgetNote(e.target.value)}
                />
              </label>
              <label>
                Reveal At (IST / Asia/Kolkata){" "}
                <input
                  type="datetime-local"
                  value={revealAtIst}
                  onChange={(e) => setRevealAtIst(e.target.value)}
                />
              </label>
              <label>
                Algorithm Strategy{" "}
                <select
                  value={strategy}
                  onChange={(e) =>
                    setStrategy(e.target.value as "auto" | "single_cycle" | "no_two_cycles")
                  }
                >
                  <option value="auto">auto</option>
                  <option value="single_cycle">single_cycle</option>
                  <option value="no_two_cycles">no_two_cycles</option>
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={wishlistsFrozen}
                  onChange={(e) => setWishlistsFrozen(e.target.checked)}
                />{" "}
                Freeze wishlists
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={joinOpen}
                  onChange={(e) => setJoinOpen(e.target.checked)}
                />{" "}
                Join code open
              </label>
              <label>
                Rotate Join Code (optional){" "}
                <input
                  type="text"
                  value={newJoinCode}
                  onChange={(e) => setNewJoinCode(e.target.value)}
                  placeholder="Leave blank to keep current"
                />
              </label>
              <button type="submit">Save Config</button>
            </div>
          </fieldset>
        </form>
      </section>

      <section>
        <h2>Run Draw</h2>
        <div style={{ display: "flex", gap: "0.75rem" }}>
          <button type="button" disabled={busy} onClick={() => void runDraw(false)}>
            Run Draw
          </button>
          {data.event.status === "drawn" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Overwrite the existing draw?")) {
                  void runDraw(true);
                }
              }}
            >
              Confirm Redraw
            </button>
          )}
        </div>
      </section>

      <section>
        <h2>Blind Nudge List (Zero Pairing Data)</h2>
        <table border={1} cellPadding={6} style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Joined</th>
              <th>Active</th>
              <th>Wishlist</th>
              <th>Opened</th>
              <th>Bought</th>
              <th>Checked In</th>
            </tr>
          </thead>
          <tbody>
            {data.members.map((m) => (
              <tr key={m.id}>
                <td>{m.name}</td>
                <td>{m.email}</td>
                <td>{formatUtcToIstDisplay(m.created_at)}</td>
                <td>{m.active ? "Yes" : "No"}</td>
                <td>{m.has_wishlist ? "Yes" : "No"}</td>
                <td>{m.match_opened ? "Yes" : "No"}</td>
                <td>{m.gift_bought ? "Yes" : "No"}</td>
                <td>{m.checked_in ? "Yes" : "No"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <ClubOpsDrawer
        data={data}
        strategy={strategy}
        onResult={async (msg, nudge) => {
          setMessage(msg);
          if (nudge !== undefined) setWhatsappNudge(nudge);
          await loadOverview();
        }}
      />
    </div>
  );
}
