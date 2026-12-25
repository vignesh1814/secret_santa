"use client";
import { Festivities } from "./Festivities";
import { ChristmasRoom } from "./ChristmasRoom";

import { ChristmasIntro } from "./ChristmasIntro";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { signInWithGoogle, signOutUser } from "@/lib/auth-client";
import { MatchPanel } from "../MatchPanel";
import { ChristmasLetter } from "./ChristmasLetter";
import styles from "./PostOffice.module.css";
import { IstCountdown } from "./IstCountdown";
import { MusicToggle } from "./MusicToggle";

export interface HomeUser {
  name: string;
  email: string;
  role: "member" | "admin";
}

interface MeEventData {
  status: "open" | "drawn" | "archived";
  wishlists_frozen: boolean;
  reveal_at: string | null;
  budget_note: string | null;
  join_open: boolean;
}

interface MeParticipantData {
  id: string;
  name: string;
  branch_year: string | null;
  wishlist: string | null;
  photo_data_url: string | null;
  active: boolean;
  gift_bought: boolean;
  assignment_version: number;
  seen_version: number;
}

type ViewStage = "intro" | "home" | "wishlist" | "profile";

const INTRO_SEEN_KEY = "xplor-santa-intro-seen";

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
    if (
      dataUrl.startsWith("data:image/webp;base64,") &&
      approxBytes <= 50 * 1024
    ) {
      return dataUrl;
    }
  }
  throw new Error("Image could not be compressed to <= 50 KB WebP.");
}

function GoogleIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4.5 w-4.5 shrink-0"
    >
      <path
        fill="#4285F4"
        d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4-3.1z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.1C6.23 6.86 8.88 4.75 12 4.75z"
      />
    </svg>
  );
}

export function HomeExperience({
  user,
  configMissing,
  missingEnvKeys,
}: {
  user: HomeUser | null;
  configMissing?: boolean;
  missingEnvKeys?: string[];
}) {
  const reducedMotion = Boolean(useReducedMotion());
  const [stage, setStage] = useState<ViewStage>(user ? "home" : "intro");
  const [transitioning, setTransitioning] = useState(false);

  const finishTurn = useCallback(() => setTransitioning(false), []);
  const [failed, setFailed] = useState(false);
  const [clock, setClock] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  // Live participant / event state (fetched via GET /api/me only when signed in)
  const [eventData, setEventData] = useState<MeEventData | null>(null);
  const [participant, setParticipant] = useState<MeParticipantData | null>(
    null,
  );
  const [meLoaded, setMeLoaded] = useState(!user);

  // Join & Details form states
  const [joinCode, setJoinCode] = useState("");
  const [joinBranchYear, setJoinBranchYear] = useState("");
  const [profileName, setProfileName] = useState(user?.name ?? "");
  const [profileBranchYear, setProfileBranchYear] = useState("");
  const [wishlist, setWishlist] = useState("");
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  // Skip intro on repeat visits within the same browser session
  useEffect(() => {
    try {
      if (user || window.sessionStorage.getItem(INTRO_SEEN_KEY) === "1") {
        setStage("home");
      }
    } catch {
      // Ignore storage errors
    }
  }, [user]);

  const loadMe = useCallback(
    async (refresh = false) => {
      if (!user) return;
      try {
        const res = await fetch("/api/me", { cache: "no-store" });
        if (!res.ok) throw new Error();
        const json = (await res.json()) as {
          event: MeEventData | null;
          participant: MeParticipantData | null;
        };
        setClock(Date.now());
        setFailed(false);
        setEventData(json.event);
        setParticipant(json.participant);
        if (json.participant && !refresh) {
          setProfileName(json.participant.name);
          setProfileBranchYear(json.participant.branch_year ?? "");
          setWishlist(json.participant.wishlist ?? "");
          setPhotoDataUrl(json.participant.photo_data_url);
        }
      } catch {
        if (!refresh) setFailed(true);
      } finally {
        setMeLoaded(true);
      }
    },
    [user],
  );

  useEffect(() => {
    if (user) void loadMe();
  }, [user, loadMe]);

  const enterHome = useCallback(() => {
    if (transitioning) return;
    try {
      window.sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    } catch {
      // Ignore
    }
    setTransitioning(!reducedMotion);
    setStage("home");
  }, [reducedMotion, transitioning]);

  const replayIntro = useCallback(() => {
    window.scrollTo(0, 0);
    setFeedback(null);
    setStage("intro");
  }, []);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/event/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          join_code: joinCode,
          branch_year: joinBranchYear.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          kind: "err",
          text:
            data.message ??
            data.error ??
            "Invalid join code or joining closed.",
        });
      } else {
        setJoinCode("");
        await loadMe();
        setFeedback({
          kind: "ok",
          text: data.pendingLateJoiner
            ? "Your organizer needs to confirm your place."
            : "You’re in! Add a few gift ideas.",
        });
      }
    } catch {
      setFeedback({ kind: "err", text: "Network error while joining." });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(stage === "profile"
            ? {
                name: profileName.trim(),
                branch_year: profileBranchYear.trim() || null,
                photo_data_url: photoDataUrl,
              }
            : { wishlist: wishlist.trim() || null }),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          kind: "err",
          text: data.message ?? data.error ?? "Could not save profile.",
        });
      } else {
        await loadMe();
        if (stage !== "profile") setSkipped(true);
        setStage("home");
        setFeedback({
          kind: "ok",
          text: stage === "profile" ? "Profile saved" : "Wishlist saved",
        });
      }
    } catch {
      setFeedback({ kind: "err", text: "Network error while saving." });
    } finally {
      setBusy(false);
    }
  }

  const revealMs = eventData?.reveal_at
    ? new Date(eventData.reveal_at).getTime()
    : null;
  const revealReached = revealMs === null || revealMs <= (clock ?? Date.now());
  const isDrawLiveForUser = Boolean(
    participant?.active &&
      eventData?.status === "drawn" &&
      participant.assignment_version > 0 &&
      revealReached,
  );
  const canEditProfile =
    Boolean(participant) &&
    eventData?.status === "open" &&
    !eventData?.wishlists_frozen;
  const hasWishlist = Boolean(participant?.wishlist?.trim());

  const waiting =
    !!user &&
    !!participant &&
    !isDrawLiveForUser &&
    eventData?.status !== "archived";
  const firstWishlist = !!user && !hasWishlist && canEditProfile && !skipped;
  const view = stage === "home" && firstWishlist ? "wishlist" : stage;

  // Meet-day tabs can stay open across the draw. Never poll for a recipient.
  useEffect(() => {
    if (!waiting || view !== "home") return;
    function refresh() {
      if (document.visibilityState === "visible") {
        setClock(Date.now());
        void loadMe(true);
      }
    }
    setClock(Date.now());
    const interval = window.setInterval(refresh, 45000);
    const until = revealMs === null ? 0 : revealMs - Date.now();
    const timer =
      until > 0 && until < 2147483000
        ? window.setTimeout(refresh, until + 100)
        : undefined;
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [waiting, view, revealMs, loadMe]);

  function navigate(next: ViewStage) {
    if (busy) return;
    window.scrollTo(0, 0);
    setFeedback(null);
    if (next === "home") setSkipped(true);
    setStage(next);
  }
  const notice = feedback && (
    <p
      className={styles.notice}
      role={feedback.kind === "err" ? "alert" : "status"}
    >
      {feedback.text}
    </p>
  );
  async function login() {
    setSigningIn(true);
    try {
      const result = await signInWithGoogle("/");
      if (result.error) throw new Error();
    } catch {
      setFeedback({
        kind: "err",
        text: "Couldn’t connect to Google. Please try again.",
      });
    } finally {
      setSigningIn(false);
    }
  }
  const profile = view === "profile";
  const guest = !user || configMissing;
  const title = guest
    ? "Secret Santa"
    : profile
      ? "My profile"
      : !participant
        ? "Join the draw"
        : "My wishlist";
  const desk =
    !guest && meLoaded && !failed && !!participant && view === "home";
  const turnPage = reducedMotion
    ? undefined
    : { rotateY: -16, y: 18, scale: 0.96, opacity: 0 };

  return (
    <div
      className={styles.room}
      data-room=""
      data-view={desk ? "desk" : view}
      data-invitation={!user && !configMissing}
    >
      <ChristmasRoom ornaments={stage !== "intro" && !transitioning} />
      <div
        className={stage === "intro" ? "music-corner" : "ornament-menu"}
        hidden={transitioning}
      >
        {stage !== "intro" && (
          <Festivities participantName={participant?.name} />
        )}
        <MusicToggle className={styles.music} />
      </div>
      {(stage === "intro" || transitioning) && (
        <ChristmasIntro
          reduced={reducedMotion}
          opening={transitioning}
          onOpen={enterHome}
          onFinish={finishTurn}
        />
      )}
      {stage !== "intro" && (
        <>
          <header inert={transitioning} className={styles.chrome}>
            <button
              aria-label="Replay Christmas greeting"
              onClick={replayIntro}
              disabled={busy}
            >
              XploR XR
            </button>
            <div>
              {user?.role === "admin" && <Link href="/admin">Admin</Link>}
            </div>
          </header>
          <div className={styles.stage} data-stage="" inert={transitioning}>
            <AnimatePresence mode="wait" initial={false}>
              {desk ? (
                <motion.div
                  key="desk"
                  className={styles.desk}
                  initial={turnPage}
                  animate={{ rotateY: 0, scale: 1, y: 0, opacity: 1 }}
                  transition={{ duration: 0.38 }}
                >
                  {isDrawLiveForUser ? (
                    <MatchPanel userRole={user.role} embedded />
                  ) : (
                    <>
                      <h1 className={styles.script}>Secret Santa</h1>
                      <ChristmasLetter
                        phase="sealed"
                        to={participant.name}
                        locked
                        label="Sealed until the meetup"
                      />
                      <div className={styles.schedule}>
                        {notice}
                        {eventData?.status === "archived" ? (
                          <p>This exchange has ended.</p>
                        ) : !participant.active ? (
                          <p>
                            Waiting for the organizer to add you to the draw.
                          </p>
                        ) : eventData?.reveal_at && !revealReached ? (
                          <IstCountdown revealAt={eventData.reveal_at} />
                        ) : (
                          <p>We’ll open our letters together at the meetup.</p>
                        )}
                        {eventData?.budget_note && (
                          <p>Budget · {eventData.budget_note}</p>
                        )}
                        <Link href="/match">Event details</Link>
                      </div>
                    </>
                  )}
                </motion.div>
              ) : (
                <motion.div
                  data-letter=""
                  key={failed ? "error" : !meLoaded ? "loading" : title}
                  className={styles.card}
                  initial={turnPage}
                  animate={{ opacity: 1, y: 0, scale: 1, rotateY: 0 }}
                  transition={{ duration: 0.36 }}
                >
                  <div className={styles.postmark} aria-hidden>
                    <img src="/christmas/postcard.jpg" alt="" />
                  </div>
                  {failed ? (
                    <>
                      <p role="alert">We couldn’t load your invitation.</p>
                      <button
                        className={styles.primary}
                        onClick={() => void loadMe()}
                      >
                        Retry
                      </button>
                    </>
                  ) : !meLoaded ? (
                    <p role="status">Finding your invitation…</p>
                  ) : (
                    <>
                      {!user && !configMissing && <div className={styles.stationery} aria-hidden><ChristmasLetter phase="sealed" to="" label="" locked /></div>}
<h1>{title}</h1>
                      {notice}
                      {configMissing ? (
                        <p role="alert">
                          Sign-in is unavailable. Missing settings:{" "}
                          {missingEnvKeys?.join(", ")}
                        </p>
                      ) : !user ? (
                        <>
                          <p>
                            Write your wishlist.
                            <br />
                            Open your letter at the meetup.
                          </p>
                          <button
                            type="button"
                            disabled={signingIn}
                            className={styles.google}
                            onClick={login}
                          >
                            <GoogleIcon />
                            {signingIn ? "Connecting…" : "Sign in with Google"}
                          </button>
                        </>
                      ) : profile || (participant && view === "wishlist") ? (
                        <>
                          {profile && (
                            <p className={styles.account}>{user.email}</p>
                          )}
                          {participant && (
                            <form onSubmit={handleSaveProfile}>
                              {profile ? (
                                <>
                                  <label>
                                    Name
                                    <input
                                      required
                                      disabled={!canEditProfile}
                                      maxLength={100}
                                      value={profileName}
                                      onChange={(e) =>
                                        setProfileName(e.target.value)
                                      }
                                    />
                                  </label>
                                  <label>
                                    Branch &amp; year
                                    <input
                                      disabled={!canEditProfile}
                                      maxLength={80}
                                      placeholder="CSE, second year"
                                      value={profileBranchYear}
                                      onChange={(e) =>
                                        setProfileBranchYear(e.target.value)
                                      }
                                    />
                                  </label>
                                  {photoDataUrl && (
                                    <div className={styles.photo}>
                                      <img
                                        src={photoDataUrl}
                                        width="52"
                                        height="52"
                                        alt="Profile"
                                      />
                                      {canEditProfile && (
                                        <button
                                          type="button"
                                          onClick={() => setPhotoDataUrl(null)}
                                        >
                                          Remove photo
                                        </button>
                                      )}
                                    </div>
                                  )}
                                  {canEditProfile && (
                                    <label>
                                      Photo
                                      <input
                                        type="file"
                                        accept="image/*"
                                        onChange={async (e) => {
                                          const file = e.target.files?.[0];
                                          if (!file) return;
                                          setBusy(true);
                                          try {
                                            setPhotoDataUrl(
                                              await compressFileToWebpDataUrl(
                                                file,
                                              ),
                                            );
                                            setFeedback(null);
                                          } catch {
                                            setFeedback({
                                              kind: "err",
                                              text: "Try a smaller photo.",
                                            });
                                          } finally {
                                            setBusy(false);
                                          }
                                        }}
                                      />
                                    </label>
                                  )}
                                </>
                              ) : (
                                <>
                                  {eventData?.budget_note && (
                                    <p>Budget · {eventData.budget_note}</p>
                                  )}
                                  <label>
                                    Dear Santa,
                                    <textarea
                                      rows={4}
                                      maxLength={1500}
                                      disabled={!canEditProfile}
                                      value={wishlist}
                                      onChange={(e) =>
                                        setWishlist(e.target.value)
                                      }
                                      placeholder="A book, a favourite snack, something for my desk…"
                                    />
                                  </label>
                                </>
                              )}
                              {canEditProfile ? (
                                <button
                                  className={styles.primary}
                                  disabled={busy || !profileName.trim()}
                                >
                                  {busy
                                    ? "Saving…"
                                    : profile
                                      ? "Save profile"
                                      : "Save wishlist"}
                                </button>
                              ) : (
                                <p>Editing is closed for this draw.</p>
                              )}
                            </form>
                          )}
                          {profile && (
                            <button
                              className={styles.link}
                              onClick={async () => {
                                await signOutUser();
                                window.location.href = "/";
                              }}
                            >
                              Sign out
                            </button>
                          )}
                          {firstWishlist && !profile && (
                            <button
                              className={styles.link}
                              onClick={() => navigate("home")}
                            >
                              Write later
                            </button>
                          )}
                        </>
                      ) : eventData?.join_open === false ? (
                        <p>Sign-ups are closed. Contact your organizer.</p>
                      ) : (
                        <form onSubmit={handleJoin}>
                          <label>
                            Club code
                            <input
                              required
                              autoComplete="off"
                              value={joinCode}
                              onChange={(e) => setJoinCode(e.target.value)}
                              placeholder="From your organizer"
                            />
                          </label>
                          <label>
                            Branch &amp; year (optional)
                            <input
                              maxLength={80}
                              value={joinBranchYear}
                              onChange={(e) =>
                                setJoinBranchYear(e.target.value)
                              }
                              placeholder="CSE, second year"
                            />
                          </label>
                          <button className={styles.primary} disabled={busy}>
                            {busy ? "Joining…" : "Join Secret Santa"}
                          </button>
                        </form>
                      )}
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {user && meLoaded && !failed && (
            <nav
              className={styles.dock}
              data-dock=""
              aria-label="Secret Santa"
              inert={transitioning}
            >
              <button
                onClick={() => navigate("home")}
                aria-current={view === "home" ? "page" : undefined}
              >
                {participant ? "Letter" : "Join"}
              </button>
              {participant && (
                <button
                  onClick={() => navigate("wishlist")}
                  aria-current={view === "wishlist" ? "page" : undefined}
                >
                  Wishlist
                </button>
              )}
              <button
                onClick={() => navigate("profile")}
                aria-current={profile ? "page" : undefined}
              >
                Profile
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
