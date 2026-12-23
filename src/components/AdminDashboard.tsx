"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatUtcToIstDisplay, formatUtcToIstInput } from "@/lib/time";
import { BrandFooter, BrandLogo } from "./reveal/BrandChrome";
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

/**
 * Clean, functional, zero-spoiler organizer dashboard.
 * Strictly NO 3D, snow, confetti, or cinematic effects.
 */
export function AdminDashboard() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [budgetNote, setBudgetNote] = useState("");
  const [revealAtIst, setRevealAtIst] = useState("");
  const [wishlistsFrozen, setWishlistsFrozen] = useState(false);
  const [joinOpen, setJoinOpen] = useState(true);
  const [newJoinCode, setNewJoinCode] = useState("");
  const [strategy, setStrategy] = useState<
    "auto" | "single_cycle" | "no_two_cycles"
  >("auto");
  const [message, setMessage] = useState<string | null>(null);
  const [whatsappNudge, setWhatsappNudge] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/overview", { cache: "no-store" });
      if (!res.ok) {
        setLoadError("Failed to load blind dashboard.");
        return;
      }
      const json = (await res.json()) as OverviewData;
      setData(json);
      setLoadError(null);
      if (json.event) {
        setBudgetNote(json.event.budget_note ?? "");
        setRevealAtIst(formatUtcToIstInput(json.event.reveal_at));
        setWishlistsFrozen(json.event.wishlists_frozen);
        setJoinOpen(json.event.join_open);
        setStrategy(json.event.strategy);
      }
    } catch {
      setLoadError("Network error loading dashboard.");
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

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
        setMessage(
          out.joinCodeRotated
            ? "Config saved & Join Code rotated."
            : "Config saved.",
        );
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

  const shell = (children: React.ReactNode) => (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-night text-cream">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-cream/12 pb-4">
          <div className="flex items-center gap-3">
            <Link href="/">
              <BrandLogo size="sm" />
            </Link>
            <span className="hidden h-4 w-px bg-cream/20 sm:inline-block" />
            <h1 className="flex flex-wrap items-center gap-2 font-display text-lg font-medium text-cream sm:text-xl">
              <span className="whitespace-nowrap">Organizer Console</span>
              <span className="whitespace-nowrap rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 font-sans text-[10px] font-medium uppercase tracking-widest text-gold/90">
                Blind Mode
              </span>
            </h1>
          </div>
          <nav className="flex items-center gap-2 text-xs font-medium">
            <Link
              href="/"
              className="rounded-lg border border-cream/18 px-3 py-1.5 text-cream/80 hover:border-cream/35 hover:text-cream"
            >
              Home
            </Link>
            <Link
              href="/match"
              className="rounded-lg border border-cream/18 px-3 py-1.5 text-cream/80 hover:border-cream/35 hover:text-cream"
            >
              Participant Portal
            </Link>
            <button
              type="button"
              onClick={() => void loadOverview()}
              className="rounded-lg bg-surface px-3 py-1.5 text-cream/90 hover:bg-[#1e2652]"
            >
              Refresh
            </button>
          </nav>
        </header>

        {children}

        <BrandFooter className="pt-4" />
      </div>
    </div>
  );

  if (loadError) {
    return shell(
      <div className="rounded-xl border border-seal-red/40 bg-seal-red/15 p-5 text-sm text-cream">
        <p role="alert">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="mt-3 rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-night"
        >
          Retry
        </button>
      </div>,
    );
  }

  if (!data || !data.event) {
    return shell(
      <p className="text-sm text-cream/70">Loading blind dashboard…</p>,
    );
  }

  const statItems = [
    { label: "Active", value: data.metrics.total_active },
    { label: "Pending", value: data.metrics.pending_joiners },
    { label: "Wishlists", value: data.metrics.wishlists_filled },
    { label: "Opened", value: data.metrics.matches_opened },
    { label: "Bought", value: data.metrics.gifts_bought },
    { label: "Checked In", value: data.metrics.checked_in_count },
  ];

  return shell(
    <div className="flex flex-col gap-6">
      {message && (
        <p
          role="status"
          className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-2.5 text-xs text-cream"
        >
          {message}
        </p>
      )}

      {whatsappNudge && (
        <div className="flex flex-col gap-2 rounded-xl border border-cream/15 bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-cream/90">
            <strong className="text-gold">Blind Reassignment Nudge:</strong>{" "}
            {whatsappNudge}
          </p>
          <button
            type="button"
            onClick={() => void navigator.clipboard.writeText(whatsappNudge)}
            className="shrink-0 rounded-lg bg-gold px-3 py-1.5 text-xs font-semibold text-night"
          >
            Copy Nudge
          </button>
        </div>
      )}

      {/* Aggregate Counts (Blind) */}
      <section className="rounded-2xl border border-cream/12 bg-surface p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-lg font-medium text-cream">
            Event Status
          </h2>
          <p className="text-xs text-cream/65">
            Status: <code className="text-gold">{data.event.status}</code> · Draw{" "}
            <code className="text-gold">v{data.event.draw_version}</code> · Mode:{" "}
            <code>{data.event.mode_used ?? "none"}</code> · Reveal:{" "}
            {formatUtcToIstDisplay(data.event.reveal_at)}
          </p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {statItems.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-cream/10 bg-night/70 px-3 py-3 text-center"
            >
              <div className="font-display text-2xl font-semibold tabular-nums text-cream">
                {item.value}
              </div>
              <div className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-cream/55">
                {item.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Event Config & Run Draw */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-cream/12 bg-surface p-5 lg:col-span-2">
          <h2 className="font-display text-lg font-medium text-cream">
            Event Config
          </h2>
          <form onSubmit={saveConfig} className="mt-4">
            <fieldset disabled={busy} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs text-cream/75">
                Budget Note
                <input
                  type="text"
                  value={budgetNote}
                  onChange={(e) => setBudgetNote(e.target.value)}
                  className="rounded-lg border border-cream/18 bg-night/75 px-3 py-2 text-sm text-cream focus:border-gold focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-cream/75">
                Reveal At (IST / Asia/Kolkata)
                <input
                  type="datetime-local"
                  value={revealAtIst}
                  onChange={(e) => setRevealAtIst(e.target.value)}
                  className="rounded-lg border border-cream/18 bg-night/75 px-3 py-2 text-sm text-cream focus:border-gold focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs text-cream/75">
                Algorithm Strategy
                <select
                  value={strategy}
                  onChange={(e) =>
                    setStrategy(
                      e.target.value as "auto" | "single_cycle" | "no_two_cycles",
                    )
                  }
                  className="rounded-lg border border-cream/18 bg-night/75 px-3 py-2 text-sm text-cream focus:border-gold focus:outline-none"
                >
                  <option value="auto">auto</option>
                  <option value="single_cycle">single_cycle</option>
                  <option value="no_two_cycles">no_two_cycles</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-cream/75">
                Rotate Join Code (optional)
                <input
                  type="text"
                  value={newJoinCode}
                  onChange={(e) => setNewJoinCode(e.target.value)}
                  placeholder="Leave blank to keep current"
                  className="rounded-lg border border-cream/18 bg-night/75 px-3 py-2 text-sm text-cream placeholder:text-cream/35 focus:border-gold focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-cream/85 sm:pt-2">
                <input
                  type="checkbox"
                  checked={wishlistsFrozen}
                  onChange={(e) => setWishlistsFrozen(e.target.checked)}
                  className="accent-gold"
                />
                Freeze wishlists
              </label>
              <label className="flex items-center gap-2 text-xs text-cream/85 sm:pt-2">
                <input
                  type="checkbox"
                  checked={joinOpen}
                  onChange={(e) => setJoinOpen(e.target.checked)}
                  className="accent-gold"
                />
                Join code open
              </label>
              <div className="sm:col-span-2 pt-1">
                <button
                  type="submit"
                  className="rounded-lg bg-gold px-4 py-2 text-xs font-semibold text-night hover:bg-[#ffd472] disabled:opacity-50"
                >
                  Save Config
                </button>
              </div>
            </fieldset>
          </form>
        </section>

        <section className="flex flex-col justify-between gap-4 rounded-2xl border border-cream/12 bg-surface p-5">
          <div>
            <h2 className="font-display text-lg font-medium text-cream">
              Run Draw
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-cream/65">
              Runs the solver atomically for all active members. Zero pairings
              are shown here.
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runDraw(false)}
              className="w-full rounded-lg bg-seal-red px-4 py-2.5 text-sm font-semibold text-cream hover:bg-[#d82c48] disabled:opacity-50"
            >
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
                className="w-full rounded-lg border border-cream/25 px-4 py-2 text-xs font-medium text-cream/85 hover:border-gold hover:text-gold disabled:opacity-50"
              >
                Confirm Redraw
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Blind Nudge List — Plain Scrollable Table */}
      <section className="rounded-2xl border border-cream/12 bg-surface p-5">
        <h2 className="font-display text-lg font-medium text-cream">
          Blind Nudge List{" "}
          <span className="font-sans text-xs font-normal text-cream/55">
            (Zero pairing data)
          </span>
        </h2>
        {data.members.length === 0 ? (
          <p className="mt-3 text-xs text-cream/60">No participants have joined yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-lg border border-cream/10">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="bg-night/80 text-[10px] uppercase tracking-wider text-cream/65">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Name</th>
                  <th className="px-3 py-2.5 font-medium">Email</th>
                  <th className="px-3 py-2.5 font-medium">Joined (IST)</th>
                  <th className="px-3 py-2.5 font-medium">Active</th>
                  <th className="px-3 py-2.5 font-medium">Wishlist</th>
                  <th className="px-3 py-2.5 font-medium">Opened</th>
                  <th className="px-3 py-2.5 font-medium">Bought</th>
                  <th className="px-3 py-2.5 font-medium">Checked In</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-cream/10 text-cream/88">
                {data.members.map((m) => (
                  <tr key={m.id} className="hover:bg-night/35">
                    <td className="px-3 py-2.5 font-medium text-cream">{m.name}</td>
                    <td className="px-3 py-2.5 text-cream/65">{m.email}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-cream/65">
                      {formatUtcToIstDisplay(m.created_at)}
                    </td>
                    <td className="px-3 py-2.5">{m.active ? "Yes" : "No"}</td>
                    <td className="px-3 py-2.5">{m.has_wishlist ? "Yes" : "No"}</td>
                    <td className="px-3 py-2.5">{m.match_opened ? "Yes" : "No"}</td>
                    <td className="px-3 py-2.5">{m.gift_bought ? "Yes" : "No"}</td>
                    <td className="px-3 py-2.5">{m.checked_in ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
    </div>,
  );
}
