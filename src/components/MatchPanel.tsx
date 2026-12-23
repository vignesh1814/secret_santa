"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { formatUtcToIstDisplay } from "@/lib/time";
import { BrandFooter, BrandLogo } from "./reveal/BrandChrome";
import { EnvelopeReveal, type RevealedMatchData } from "./reveal/EnvelopeReveal";
import { SnowBackdrop } from "./reveal/SnowBackdrop";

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
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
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

  // Authorized match fetch — called strictly when user completes wax seal hold or clicks fallback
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

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          branch_year: branchYear.trim() || null,
          wishlist: wishlist.trim() || null,
          photo_data_url: photoDataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.message ?? data.error ?? "Update failed.");
      } else {
        setMessage("Profile saved.");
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

  // Shared midnight stage shell
  const renderShell = (content: React.ReactNode) => (
    <div className="relative flex min-h-[100dvh] w-full flex-col justify-between overflow-x-hidden bg-night text-cream">
      <SnowBackdrop count={34} />

      <header className="relative z-20 mx-auto flex w-full max-w-2xl items-center justify-between px-4 pt-4 sm:pt-6">
        <Link href="/" className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold">
          <BrandLogo size="sm" />
        </Link>
        <nav className="flex items-center gap-3 text-xs font-medium text-cream/75">
          <Link href="/" className="transition hover:text-cream">
            Home
          </Link>
          {userRole === "admin" && (
            <Link href="/admin" className="transition hover:text-gold">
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
        Preparing your envelope…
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

  return renderShell(
    <div className="flex w-full flex-col items-center gap-6">
      {/* Editorial Header */}
      <div className="text-center">
        <h1 className="font-display text-[1.75rem] font-normal leading-tight text-cream sm:text-[2.2rem]">
          {revealUnlocked ? (
            <>
              Secret Santa{" "}
              <em className="font-display italic text-gold">for you</em>
            </>
          ) : !me.participant.active ? (
            "You're in"
          ) : (
            "Secret Santa"
          )}
        </h1>
        {me.event?.budget_note && (
          <p className="mt-1 text-xs text-cream/55">
            Budget: {me.event.budget_note}
            {me.event.reveal_at && !revealUnlocked
              ? ` · Reveal: ${formatUtcToIstDisplay(me.event.reveal_at)}`
              : ""}
          </p>
        )}
      </div>

      {message && (
        <p
          role="status"
          className="max-w-sm rounded-xl border border-gold/30 bg-gold/10 px-4 py-2 text-center text-xs text-cream/92"
        >
          {message}
        </p>
      )}

      {/* Primary Reveal Stage */}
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
        <div className="w-full max-w-[340px] rounded-2xl border border-cream/15 bg-surface/75 p-6 text-center shadow-xl backdrop-blur-md">
          {!me.participant.active ? (
            <p className="font-display text-lg text-cream">
              You&apos;re in. Waiting for the organizer to add you.
            </p>
          ) : me.event?.status === "archived" ? (
            <p className="text-sm text-cream/80">
              This Secret Santa event has been archived.
            </p>
          ) : me.event?.status !== "drawn" ? (
            <p className="text-sm text-cream/82">
              The draw hasn&apos;t happened yet. Check back soon and make sure
              your wishlist is ready.
            </p>
          ) : (
            <p className="text-sm text-cream/82">
              Reveal unlocks at{" "}
              <span className="font-medium text-gold">
                {formatUtcToIstDisplay(me.event?.reveal_at)}
              </span>
              .
            </p>
          )}
        </div>
      )}

      {/* Restrained Secondary Controls (Wishlist/Profile + Zero-Spoiler Share) */}
      <div className="mt-2 flex w-full max-w-[350px] flex-col items-center gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowProfileDrawer((v) => !v)}
            className="rounded-full border border-cream/18 bg-[#0d1433]/75 px-4 py-1.5 text-xs font-medium text-cream/80 transition hover:border-cream/35 hover:text-cream"
          >
            {showProfileDrawer ? "Close wishlist" : "My wishlist & profile"}
          </button>
          <button
            type="button"
            onClick={() => void copyShareText()}
            className="rounded-full border border-cream/18 bg-[#0d1433]/75 px-4 py-1.5 text-xs font-medium text-cream/80 transition hover:border-gold/40 hover:text-gold"
          >
            Share
          </button>
        </div>

        {showProfileDrawer && (
          <section className="w-full rounded-2xl border border-cream/15 bg-surface/88 p-5 text-left shadow-xl backdrop-blur-xl">
            <h2 className="font-display text-lg font-medium text-cream">
              Your Profile &amp; Wishlist
            </h2>
            {!canEditProfile && (
              <p className="mt-1 text-xs text-gold/85">
                Profile and wishlist editing is currently locked.
              </p>
            )}
            <form onSubmit={saveProfile} className="mt-3">
              <fieldset
                disabled={busy || !canEditProfile}
                className="flex flex-col gap-3"
              >
                <label className="flex flex-col gap-1 text-xs text-cream/75">
                  Name
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="rounded-lg border border-cream/18 bg-night/70 px-3 py-2 text-sm text-cream focus:border-gold focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-cream/75">
                  Branch / Year
                  <input
                    type="text"
                    value={branchYear}
                    onChange={(e) => setBranchYear(e.target.value)}
                    className="rounded-lg border border-cream/18 bg-night/70 px-3 py-2 text-sm text-cream focus:border-gold focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-cream/75">
                  Wishlist
                  <textarea
                    rows={3}
                    value={wishlist}
                    onChange={(e) => setWishlist(e.target.value)}
                    placeholder="Books, snacks, gadgets, desk items…"
                    className="rounded-lg border border-cream/18 bg-night/70 px-3 py-2 text-sm text-cream placeholder:text-cream/35 focus:border-gold focus:outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-xs text-cream/75">
                  Optional Avatar (WebP &lt;= 50 KB)
                  <input
                    type="file"
                    accept="image/*"
                    className="text-xs text-cream/70"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      try {
                        const compressed = await compressFileToWebpDataUrl(file);
                        setPhotoDataUrl(compressed);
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
                {photoDataUrl && (
                  <div className="flex items-center gap-3">
                    <img
                      src={photoDataUrl}
                      alt="Your avatar preview"
                      width={48}
                      height={48}
                      className="h-12 w-12 rounded-full border border-gold/50 object-cover"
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
                  className="mt-1 rounded-xl bg-gold px-4 py-2.5 text-xs font-semibold text-night transition hover:bg-[#ffd472] disabled:opacity-50"
                >
                  Save Profile
                </button>
              </fieldset>
            </form>
          </section>
        )}
      </div>
    </div>,
  );
}
