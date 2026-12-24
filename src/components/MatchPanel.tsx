"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BrandFooter, BrandLogo } from "./reveal/BrandChrome";
import { EnvelopeReveal, type RevealedMatchData } from "./reveal/EnvelopeReveal";
import { IstCountdown } from "./reveal/IstCountdown";
import { MusicToggle } from "./reveal/MusicToggle";
import { SnowBackdrop } from "./reveal/SnowBackdrop";
import { downloadWrappedPassportPng } from "@/lib/wrapped-passport";

interface MeResponse {
  event: {
    status: "open" | "drawn" | "archived";
    wishlists_frozen: boolean;
    reveal_at: string | null;
    budget_note: string | null;
    join_open: boolean;
  } | null;
  participant: {
    id: string;
    name: string;
    branch_year: string | null;
    wishlist: string | null;
    photo_data_url: string | null;
    active: boolean;
    gift_bought: boolean;
    assignment_version: number;
    seen_version: number;
    created_at?: string;
  } | null;
}

interface MatchApiResponse {
  status: string;
  joined: boolean;
  canReveal: boolean;
  reason?: string;
  shouldTriggerReveal?: boolean;
  wasUpdated?: boolean;
  assignmentVersion?: number;
  seenVersion?: number;
  giftBought?: boolean;
  budgetNote?: string | null;
  revealAt?: string | null;
  match?: {
    name: string;
    branchYear: string | null;
    wishlist: string | null;
    photoDataUrl: string | null;
  };
  sharePayload?: { title: string; text: string };
}

async function compressFileToWebpDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const maxDim = 256;
  const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

  for (const quality of [0.75, 0.55, 0.35, 0.2]) {
    const dataUrl = canvas.toDataURL("image/webp", quality);
    const b64 = dataUrl.split(",")[1] ?? "";
    const approxBytes = Math.floor((b64.length * 3) / 4);
    if (dataUrl.startsWith("data:image/webp;base64,") && approxBytes <= 50 * 1024) {
      return dataUrl;
    }
  }
  throw new Error("Image could not be compressed to <= 50 KB WebP.");
}

export function MatchPanel({ userRole }: { userRole: "member" | "admin" }) {
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [branchYear, setBranchYear] = useState("");
  const [wishlist, setWishlist] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [sharePayload, setSharePayload] = useState<{ title: string; text: string } | null>(null);
  const [showWishlistSheet, setShowWishlistSheet] = useState(false);
  const [showProfileExtras, setShowProfileExtras] = useState(false);
  const [savedBadge, setSavedBadge] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Initial load ONLY fetches /api/me — never preloads /api/match before user reveals
  const loadMe = useCallback(async () => {
    try {
      const meRes = await fetch("/api/me", { cache: "no-store" });
      if (!meRes.ok) {
        setLoadError("Unable to load your participant status.");
        return;
      }
      const meData = (await meRes.json()) as MeResponse;
      setMe(meData);
      setLoadError(null);
      if (meData.participant) {
        setName(meData.participant.name);
        setBranchYear(meData.participant.branch_year ?? "");
        setWishlist(meData.participant.wishlist ?? "");
        setPhotoDataUrl(meData.participant.photo_data_url);
      }
    } catch {
      setLoadError("Network error loading your portal.");
    }
  }, []);

  useEffect(() => {
    void loadMe();
  }, [loadMe]);

  // Authorized match fetch — called strictly after user completes seal hold, shakes, or clicks fallback
  const requestMatch = useCallback(async (): Promise<RevealedMatchData | null> => {
    try {
      const res = await fetch("/api/match", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as MatchApiResponse;
      if (data.sharePayload) {
        setSharePayload(data.sharePayload);
      }
      if (!data.canReveal || !data.match || !data.assignmentVersion) {
        return null;
      }
      return {
        assignmentVersion: data.assignmentVersion,
        wasUpdated: Boolean(data.wasUpdated),
        giftBought: Boolean(data.giftBought),
        budgetNote: data.budgetNote,
        match: data.match,
      };
    } catch {
      return null;
    }
  }, []);

  // Acknowledgment — called strictly AFTER match name is visibly rendered in DOM
  const acknowledgeSeen = useCallback(async (version: number) => {
    try {
      await fetch("/api/match/seen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version }),
      });
    } catch {
      // Non-blocking acknowledgment; will retry on next reveal if needed
    }
  }, []);

  const confirmGiftBought = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gift_bought: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.message ?? data.error ?? "Could not update gift status.");
      } else {
        setMessage("Marked gift as bought. Your match is now locked against repairs.");
        await loadMe();
      }
    } finally {
      setBusy(false);
    }
  }, [loadMe]);

  async function saveWishlist(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    setSavedBadge(false);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || undefined,
          branch_year: branchYear.trim() || null,
          wishlist: wishlist.trim() || null,
          photo_data_url: photoDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.message ?? data.error ?? "Update failed.");
      } else {
        setSavedBadge(true);
        await loadMe();
      }
    } finally {
      setBusy(false);
    }
  }

  async function copyShareText() {
    const text =
      sharePayload?.text ?? "I'm officially in the XploR XR Secret Santa draw!";
    await navigator.clipboard.writeText(text);
    setMessage("Zero-spoiler share text copied.");
  }

  async function handleDownloadPassport() {
    if (!me?.participant) return;
    try {
      await downloadWrappedPassportPng({
        participantName: me.participant.name,
        joinedAtIso: me.participant.created_at ?? null,
        revealAtIso: me.event?.reveal_at ?? null,
        budgetNote: me.event?.budget_note ?? null,
      });
      setMessage("Zero-spoiler Story Card downloaded (9:16 PNG).");
    } catch {
      setMessage("Could not generate Story Card PNG on this device.");
    }
  }

  const renderShell = (content: React.ReactNode) => (
    <div className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-hidden bg-night text-cream">
      <SnowBackdrop count={32} variant="holiday" />

      <header className="relative z-20 mx-auto flex w-full max-w-2xl items-center justify-between px-4 pt-4 sm:pt-6">
        <Link
          href="/"
          className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
        >
          <BrandLogo size="sm" />
        </Link>
        <nav className="flex items-center gap-2.5 text-xs font-medium text-cream/78">
          <MusicToggle />
          <Link
            href="/"
            className="inline-flex min-h-[36px] items-center rounded-full px-2.5 transition hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Home
          </Link>
          {userRole === "admin" && (
            <Link
              href="/admin"
              className="inline-flex min-h-[36px] items-center rounded-full px-2.5 transition hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              Admin
            </Link>
          )}
        </nav>
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 py-6">
        {content}
      </div>

      <div className="relative z-20 px-4 pb-5">
        <BrandFooter />
      </div>
    </div>
  );

  if (loadError) {
    return renderShell(
      <div className="rounded-2xl border border-cream/15 bg-surface/80 p-6 text-center backdrop-blur-md">
        <p role="alert" className="text-sm text-cream/90">
          {loadError}
        </p>
        <button
          type="button"
          onClick={() => void loadMe()}
          className="mt-4 rounded-xl bg-gold px-4 py-2 text-xs font-semibold text-night"
        >
          Retry
        </button>
      </div>,
    );
  }

  if (!me) {
    return renderShell(
      <p className="font-display text-base tracking-wide text-cream/70">
        Preparing your portal…
      </p>,
    );
  }

  if (!me.participant) {
    return renderShell(
      <div className="max-w-xs rounded-2xl border border-cream/15 bg-surface/80 p-6 text-center backdrop-blur-md">
        <h1 className="font-display text-xl font-medium text-cream">
          Not in the draw yet
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-cream/70">
          You have not joined the active event yet. Enter the club join code on
          the home page.
        </p>
        <Link
          href="/"
          className="mt-4 inline-block rounded-xl bg-gold px-5 py-2.5 text-xs font-semibold text-night"
        >
          Return to join page
        </Link>
      </div>,
    );
  }

  // Step 4D — Exact Pending screen copy when inactive
  if (!me.participant.active) {
    return renderShell(
      <div className="flex w-full max-w-[340px] flex-col items-center gap-4 rounded-2xl border border-cream/15 bg-surface/82 px-6 py-9 text-center shadow-2xl backdrop-blur-xl">
        <div
          aria-hidden="true"
          className="flex h-12 w-12 items-center justify-center rounded-full border border-gold/40 bg-gold/10 text-gold"
        >
          <span className="font-display text-lg">XR</span>
        </div>
        <h1 className="font-display text-2xl font-medium leading-snug text-cream">
          You&apos;re in. Waiting for the organizer to add you.
        </h1>
      </div>,
    );
  }

  const revealTimeMs = me.event?.reveal_at
    ? new Date(me.event.reveal_at).getTime()
    : null;
  const revealTimeReached = revealTimeMs === null || revealTimeMs <= Date.now();
  const revealUnlocked =
    me.event?.status === "drawn" &&
    me.participant.active &&
    me.participant.assignment_version > 0 &&
    revealTimeReached;
  const isReturningUser =
    me.participant.seen_version >= me.participant.assignment_version &&
    me.participant.assignment_version > 0;
  const canEditProfile =
    me.event?.status === "open" && !me.event.wishlists_frozen;
  const hasWishlist = Boolean(me.participant.wishlist?.trim());

  // Clean Step 4C Wishlist form (one primary text input, clear Save, visible Saved badge, frozen state)
  const wishlistCard = (
    <section className="w-full max-w-[350px] rounded-2xl border border-cream/15 bg-surface/84 p-5 text-left shadow-xl backdrop-blur-xl">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-lg font-medium text-cream">
          Your Wishlist
        </h2>
        {!canEditProfile ? (
          <span className="rounded-full border border-gold/35 bg-gold/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold">
            Locked
          </span>
        ) : savedBadge ? (
          <span
            role="status"
            className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200"
          >
            Saved
          </span>
        ) : hasWishlist ? (
          <span className="rounded-full border border-cream/20 bg-cream/10 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-cream/80">
            Added
          </span>
        ) : (
          <span className="rounded-full border border-seal-red/40 bg-seal-red/15 px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-cream/85">
            Missing
          </span>
        )}
      </div>

      {!canEditProfile && (
        <p className="mt-1.5 text-xs text-gold/85">
          Wishlists are frozen and can no longer be edited.
        </p>
      )}

      <form onSubmit={saveWishlist} className="mt-3.5 flex flex-col gap-3">
        <fieldset disabled={busy || !canEditProfile} className="flex flex-col gap-3">
          {!canEditProfile ? (
            <div className="rounded-xl border border-cream/15 bg-night/60 px-3.5 py-2.5 text-sm leading-relaxed text-cream/85 whitespace-pre-wrap break-words">
              {wishlist.trim() ? wishlist : "No wishlist saved before lock."}
            </div>
          ) : (
            <label className="flex flex-col gap-1.5 text-xs text-cream/75">
              <span>What would you like to receive?</span>
              <input
                type="text"
                value={wishlist}
                onChange={(e) => {
                  setWishlist(e.target.value);
                  setSavedBadge(false);
                }}
                placeholder="e.g. Books, coffee beans, desk gadgets…"
                maxLength={1500}
                className="w-full rounded-xl border border-cream/20 bg-night/75 px-3.5 py-2.5 text-sm text-cream placeholder:text-cream/40 focus-visible:border-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 disabled:opacity-65"
              />
            </label>
          )}

          {canEditProfile && (
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] w-full rounded-xl bg-gold px-4 py-2.5 text-sm font-semibold text-night transition hover:bg-[#ffd472] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {busy ? "Saving…" : "Save wishlist"}
            </button>
          )}
        </fieldset>
      </form>

      {/* Optional existing profile fields kept cleanly collapsible */}
      <button
        type="button"
        onClick={() => setShowProfileExtras((v) => !v)}
        className="mt-3 text-[11px] font-medium text-cream/55 underline underline-offset-4 transition hover:text-cream"
      >
        {showProfileExtras ? "Hide profile details" : "Edit name, branch, or avatar"}
      </button>

      {showProfileExtras && (
        <form onSubmit={saveWishlist} className="mt-3 border-t border-cream/10 pt-3">
          <fieldset disabled={busy || !canEditProfile} className="flex flex-col gap-2.5">
            <label className="flex flex-col gap-1 text-xs text-cream/70">
              Name
              <input
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setSavedBadge(false);
                }}
                className="rounded-lg border border-cream/18 bg-night/75 px-3 py-2 text-sm text-cream focus:border-gold focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-cream/70">
              Branch / Year
              <input
                type="text"
                value={branchYear}
                onChange={(e) => {
                  setBranchYear(e.target.value);
                  setSavedBadge(false);
                }}
                className="rounded-lg border border-cream/18 bg-night/75 px-3 py-2 text-sm text-cream focus:border-gold focus:outline-none"
              />
            </label>
            <div className="flex flex-col gap-1.5 text-xs text-cream/70">
              <span>Optional Avatar (WebP &lt;= 50 KB)</span>
              <label className="inline-flex min-h-[40px] w-fit cursor-pointer items-center rounded-lg border border-cream/25 bg-night/70 px-3 py-1.5 text-xs font-medium text-cream/90 transition hover:border-gold hover:text-gold focus-within:ring-2 focus-within:ring-gold/50">
                <span>Choose photo…</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const compressed = await compressFileToWebpDataUrl(file);
                      setPhotoDataUrl(compressed);
                      setSavedBadge(false);
                      setMessage("Avatar compressed to WebP.");
                    } catch (err) {
                      setMessage(
                        err instanceof Error
                          ? err.message
                          : "Photo compression failed.",
                      );
                    }
                  }}
                />
              </label>
            </div>
            {photoDataUrl && (
              <div className="flex items-center gap-3">
                <img
                  src={photoDataUrl}
                  alt="Your avatar preview"
                  width={44}
                  height={44}
                  className="h-11 w-11 rounded-full border border-gold/50 object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl(null)}
                  className="text-xs text-cream/65 underline"
                >
                  Remove Avatar
                </button>
              </div>
            )}
            <button
              type="submit"
              className="rounded-xl border border-cream/20 px-3 py-2 text-xs font-medium text-cream/90 transition hover:border-gold/50"
            >
              Save profile details
            </button>
          </fieldset>
        </form>
      )}
    </section>
  );

  return renderShell(
    <div className="flex w-full flex-col items-center gap-5">
      <div className="text-center">
        <h1 className="font-display text-[1.75rem] font-normal leading-tight text-cream sm:text-[2.2rem]">
          {revealUnlocked ? (
            <>
              Secret Santa{" "}
              <em className="font-display italic text-gold">for you</em>
            </>
          ) : (
            <>
              Secret Santa{" "}
              <em className="font-display italic text-gold">Hub</em>
            </>
          )}
        </h1>
      </div>

      {message && (
        <p
          role="status"
          className="max-w-sm rounded-xl border border-gold/30 bg-gold/10 px-4 py-2 text-center text-xs text-cream/92"
        >
          {message}
        </p>
      )}

      {/* Primary Stage: Reveal when unlocked, or Step 4B Home Screen (IST Countdown + Budget + Wishlist status) */}
      {revealUnlocked ? (
        <EnvelopeReveal
          isReturningUser={isReturningUser}
          giftBought={me.participant.gift_bought}
          busy={busy}
          onRequestMatch={requestMatch}
          onMatchVisible={acknowledgeSeen}
          onConfirmGiftBought={confirmGiftBought}
        />
      ) : (
        <div className="flex w-full flex-col items-center gap-4">
          {/* Step 4B Home Status Card */}
          <section className="flex w-full max-w-[350px] flex-col gap-4 rounded-2xl border border-cream/15 bg-surface/80 p-5 shadow-xl backdrop-blur-xl">
            <IstCountdown revealAt={me.event?.reveal_at} />

            <div className="grid grid-cols-2 gap-2.5 border-t border-cream/10 pt-3.5 text-center">
              <div className="rounded-xl border border-cream/10 bg-night/60 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cream/50">
                  Budget
                </p>
                <p className="mt-1 text-xs font-medium text-cream/92">
                  {me.event?.budget_note?.trim() || "TBD"}
                </p>
              </div>
              <div className="rounded-xl border border-cream/10 bg-night/60 px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-cream/50">
                  Wishlist
                </p>
                <p
                  className={`mt-1 text-xs font-semibold ${
                    hasWishlist ? "text-emerald-300" : "text-gold"
                  }`}
                >
                  {hasWishlist ? "Complete" : "Not added"}
                </p>
              </div>
            </div>

            {me.event?.status === "archived" && (
              <p className="text-center text-xs text-cream/65">
                This Secret Santa event has been archived.
              </p>
            )}
          </section>

          {/* Step 4C Wishlist Card */}
          {wishlistCard}
        </div>
      )}

      {/* Secondary controls: Event & wishlist toggle (reveal mode) + always-available zero-spoiler Share & Story Card PNG */}
      <div className="mt-1 flex w-full max-w-[350px] flex-col items-center gap-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          {revealUnlocked && (
            <button
              type="button"
              onClick={() => setShowWishlistSheet((v) => !v)}
              className="min-h-[38px] rounded-full border border-cream/18 bg-[#0d1433]/80 px-4 py-1.5 text-xs font-medium text-cream/85 transition hover:border-cream/35 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {showWishlistSheet ? "Hide details" : "Event & wishlist"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void copyShareText()}
            className="min-h-[38px] rounded-full border border-cream/18 bg-[#0d1433]/80 px-4 py-1.5 text-xs font-medium text-cream/85 transition hover:border-gold/40 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Share
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPassport()}
            className="min-h-[38px] rounded-full border border-gold/30 bg-[#0d1433]/80 px-4 py-1.5 text-xs font-medium text-gold/90 transition hover:bg-gold hover:text-night focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Story Card PNG
          </button>
        </div>

        {revealUnlocked && showWishlistSheet && (
          <div className="flex w-full flex-col items-center gap-3">
            <div className="w-full rounded-2xl border border-cream/15 bg-surface/80 p-4 backdrop-blur-xl">
              <IstCountdown revealAt={me.event?.reveal_at} />
              <p className="mt-3 text-center text-xs text-cream/70">
                Budget:{" "}
                <strong className="text-cream">
                  {me.event?.budget_note?.trim() || "TBD"}
                </strong>{" "}
                · Wishlist:{" "}
                <strong
                  className={hasWishlist ? "text-emerald-300" : "text-gold"}
                >
                  {hasWishlist ? "Complete" : "Not added"}
                </strong>
              </p>
            </div>
            {wishlistCard}
          </div>
        )}
      </div>
    </div>,
  );
}
