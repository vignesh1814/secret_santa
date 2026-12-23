"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

export interface RevealedMatchData {
  assignmentVersion: number;
  wasUpdated: boolean;
  giftBought: boolean;
  budgetNote?: string | null;
  match: {
    name: string;
    branchYear: string | null;
    wishlist: string | null;
    photoDataUrl: string | null;
  };
}

interface EnvelopeRevealProps {
  /** Returning users (seen_version >= assignment_version) enter with the tag covered, skipping envelope replay. */
  isReturningUser: boolean;
  giftBought: boolean;
  busy: boolean;
  /** Authorized fetch of GET /api/match — ONLY invoked after hold completes, fallback clicked, or returning reveal. */
  onRequestMatch: () => Promise<RevealedMatchData | null>;
  /** Fires strictly AFTER the match name is visibly rendered in the DOM (calls POST /api/match/seen). */
  onMatchVisible: (assignmentVersion: number) => void;
  /** Executes PATCH /api/me { gift_bought: true } after explicit user confirmation. */
  onConfirmGiftBought: () => Promise<void>;
}

const HOLD_DURATION_MS = 1200;
const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

type RevealPhase =
  | "sealed"
  | "cracking"
  | "opening"
  | "card_rising"
  | "revealed"
  | "covered";

// Deterministic confetti burst geometry (zero external packages)
function makeConfettiPieces(count = 28) {
  const colors = ["#F6C453", "#C8243F", "#FFF6E5", "#1F5C45", "#48B8E8"];
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.2;
    const dist = 75 + ((i * 37) % 100);
    return {
      id: i,
      color: colors[i % colors.length],
      cx: Math.round(Math.cos(angle) * dist),
      cy: Math.round(Math.sin(angle) * dist - 95),
      cr: ((i * 97) % 720) - 360,
      w: i % 3 === 0 ? 10 : 7,
      h: i % 3 === 0 ? 5 : 7,
      dur: 1.7 + ((i * 19) % 10) * 0.08,
    };
  });
}

export function EnvelopeReveal({
  isReturningUser,
  giftBought,
  busy,
  onRequestMatch,
  onMatchVisible,
  onConfirmGiftBought,
}: EnvelopeRevealProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [phase, setPhase] = useState<RevealPhase>(
    isReturningUser ? "covered" : "sealed",
  );
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [matchData, setMatchData] = useState<RevealedMatchData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confettiKey, setConfettiKey] = useState<number | null>(null);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const holdingRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const playedConfettiVersionsRef = useRef<Set<number>>(new Set());
  const ackedVersionsRef = useRef<Set<number>>(new Set());

  const confettiPieces = useMemo(() => makeConfettiPieces(28), []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const cancelHold = useCallback(() => {
    holdingRef.current = false;
    setIsHolding(false);
    startTimeRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHoldProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      cancelHold();
      clearTimers();
    };
  }, [cancelHold, clearTimers]);

  // Acknowledge seen ONLY after match name is actually visible in the DOM
  useEffect(() => {
    if (phase === "revealed" && matchData) {
      const ver = matchData.assignmentVersion;
      if (!ackedVersionsRef.current.has(ver)) {
        ackedVersionsRef.current.add(ver);
        onMatchVisible(ver);
      }
      if (!reducedMotion && !playedConfettiVersionsRef.current.has(ver)) {
        playedConfettiVersionsRef.current.add(ver);
        setConfettiKey(ver);
        const t = window.setTimeout(() => setConfettiKey(null), 2600);
        timersRef.current.push(t);
      }
    }
  }, [phase, matchData, onMatchVisible, reducedMotion]);

  const executeReveal = useCallback(
    async (skipAnimation: boolean) => {
      cancelHold();
      clearTimers();
      setErrorMsg(null);
      setLoadingMatch(true);

      // Start physical wax crack immediately for tactile responsiveness
      if (!skipAnimation && !reducedMotion && phase === "sealed") {
        setPhase("cracking");
      }

      const data = await onRequestMatch();
      setLoadingMatch(false);

      if (!data) {
        setErrorMsg("Could not retrieve your match right now. Please try again.");
        setPhase(isReturningUser ? "covered" : "sealed");
        return;
      }

      setMatchData(data);

      if (skipAnimation || reducedMotion || phase === "covered") {
        setPhase("revealed");
        return;
      }

      // Coordinated choreography: seal crack -> flap opens -> card rises -> revealed tag
      timersRef.current.push(
        window.setTimeout(() => setPhase("opening"), 260),
        window.setTimeout(() => setPhase("card_rising"), 780),
        window.setTimeout(() => setPhase("revealed"), 1520),
      );
    },
    [cancelHold, clearTimers, isReturningUser, onRequestMatch, phase, reducedMotion],
  );

  const startHold = useCallback(() => {
    if (phase !== "sealed" || loadingMatch || holdingRef.current) return;
    holdingRef.current = true;
    setIsHolding(true);
    setErrorMsg(null);
    startTimeRef.current = performance.now();

    const tick = (now: number) => {
      if (!holdingRef.current || startTimeRef.current === null) return;
      const elapsed = now - startTimeRef.current;
      const pct = Math.min(1, elapsed / HOLD_DURATION_MS);
      setHoldProgress(pct);
      if (pct >= 1) {
        void executeReveal(false);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [executeReveal, loadingMatch, phase]);

  const handleHide = useCallback(() => {
    setPhase("covered");
  }, []);

  const handleRevealAgain = useCallback(() => {
    if (matchData) {
      setPhase("revealed");
      return;
    }
    void executeReveal(true);
  }, [executeReveal, matchData]);

  const effectiveBought = giftBought || Boolean(matchData?.giftBought);
  const strokeOffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  return (
    <div className="relative flex w-full flex-col items-center justify-center px-2">
      {/* One-time confetti layer */}
      {confettiKey !== null && (
        <div
          key={confettiKey}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
        >
          {confettiPieces.map((c) => (
            <span
              key={c.id}
              className="confetti-piece rounded-[2px]"
              style={
                {
                  width: `${c.w}px`,
                  height: `${c.h}px`,
                  backgroundColor: c.color,
                  "--cx": `${c.cx}px`,
                  "--cy": `${c.cy}px`,
                  "--cr": `${c.cr}deg`,
                  "--cdur": `${c.dur}s`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Main Stage */}
      <AnimatePresence mode="wait">
        {/* SCENES 1–3: THE SEALED COTTON ENVELOPE */}
        {(phase === "sealed" ||
          phase === "cracking" ||
          phase === "opening" ||
          phase === "card_rising") && (
          <motion.div
            key="envelope-stage"
            initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 1.06 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="flex w-full max-w-[350px] flex-col items-center gap-6"
          >
            {/* Floating Studio Envelope */}
            <div
              className={`relative w-full ${
                phase === "sealed" && !isHolding ? "envelope-float" : ""
              }`}
              style={{ perspective: "1200px" }}
            >
              <div className="studio-envelope-shadow paper-texture relative aspect-[1.54/1] w-full rounded-[5px]">
                {/* Inner gold-foil back liner visible when flap opens */}
                <div
                  className="absolute inset-[3px] overflow-hidden rounded-[3px]"
                  style={{
                    background:
                      "linear-gradient(135deg, #f3c861 0%, #c89027 42%, #fbe4a4 70%, #9f6d17 100%)",
                  }}
                />

                {/* Rising Cream Invitation Card */}
                <motion.div
                  aria-hidden="true"
                  animate={
                    phase === "card_rising"
                      ? { y: "-52%", scale: 1.04 }
                      : phase === "opening"
                        ? { y: "-14%", scale: 1 }
                        : { y: "0%", scale: 0.97 }
                  }
                  transition={{
                    duration: phase === "card_rising" ? 0.68 : 0.45,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="paper-texture letterpress-border absolute inset-x-[7%] bottom-[8%] top-[10%] z-10 flex flex-col items-center justify-center rounded-[4px] px-4 text-center shadow-[0_14px_32px_rgba(2,4,16,0.35)]"
                >
                  <span className="font-display text-[10px] uppercase tracking-[0.26em] text-gold-deep/85">
                    XploR XR
                  </span>
                  <span className="mt-1.5 font-display text-lg font-medium text-[#2c2217]">
                    Secret Santa
                  </span>
                  <span className="mt-2 h-[1px] w-12 bg-gold-deep/45" />
                  <span className="mt-2 text-[11px] tracking-wide text-[#6b573d]">
                    Opening your gift…
                  </span>
                </motion.div>

                {/* Left & Right Folded Cotton Flaps */}
                <div
                  aria-hidden="true"
                  className="paper-texture absolute inset-0 z-20 rounded-[5px]"
                  style={{
                    clipPath: "polygon(0 0, 52% 52%, 0 100%)",
                    filter: "brightness(0.97)",
                  }}
                />
                <div
                  aria-hidden="true"
                  className="paper-texture absolute inset-0 z-20 rounded-[5px]"
                  style={{
                    clipPath: "polygon(100% 0, 48% 52%, 100% 100%)",
                    filter: "brightness(0.93)",
                  }}
                />

                {/* Bottom Folded Pocket Flap */}
                <div
                  aria-hidden="true"
                  className="paper-texture absolute inset-0 z-20 rounded-[5px]"
                  style={{
                    clipPath: "polygon(0 100%, 50% 45%, 100% 100%)",
                    boxShadow: "inset 0 2px 10px rgba(120, 88, 44, 0.14)",
                  }}
                />

                {/* Subtle embossed diagonal fold crease lines */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 350 227"
                  className="pointer-events-none absolute inset-0 z-20 h-full w-full"
                >
                  <line
                    x1="0"
                    y1="227"
                    x2="175"
                    y2="102"
                    stroke="rgba(128,98,58,0.22)"
                    strokeWidth="1"
                  />
                  <line
                    x1="350"
                    y1="227"
                    x2="175"
                    y2="102"
                    stroke="rgba(128,98,58,0.22)"
                    strokeWidth="1"
                  />
                </svg>

                {/* Embossed Corner Letterpress Addressing (zero spoilers) */}
                <div className="pointer-events-none absolute bottom-3.5 left-4 z-20 select-none text-left">
                  <p className="font-display text-[10px] tracking-wide text-[#7a6448]/80">
                    To
                  </p>
                  <p className="font-display text-[13px] font-semibold tracking-tight text-[#5a4730]/90">
                    Secret Santa
                  </p>
                </div>
                <div className="pointer-events-none absolute bottom-3.5 right-4 z-20 select-none text-right">
                  <p className="font-display text-[10px] tracking-wide text-[#7a6448]/80">
                    From
                  </p>
                  <p className="font-display text-[13px] font-semibold tracking-tight text-[#5a4730]/90">
                    XploR XR
                  </p>
                </div>

                {/* Hinged Top Triangular Flap (3D perspective unfold) */}
                <motion.div
                  aria-hidden="true"
                  animate={{
                    rotateX:
                      phase === "opening" || phase === "card_rising" ? -172 : 0,
                  }}
                  transition={{
                    duration: 0.62,
                    ease: [0.32, 0.72, 0, 1],
                  }}
                  style={{
                    transformOrigin: "top center",
                    transformStyle: "preserve-3d",
                  }}
                  className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[59%]"
                >
                  {/* Outer cream paper flap face */}
                  <div
                    className="paper-texture absolute inset-0"
                    style={{
                      clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                      backfaceVisibility: "hidden",
                      filter:
                        "drop-shadow(0 6px 8px rgba(68, 46, 20, 0.24))",
                    }}
                  >
                    {/* Crisp double-embossed flap border */}
                    <svg
                      viewBox="0 0 350 134"
                      className="h-full w-full"
                      preserveAspectRatio="none"
                    >
                      <polygon
                        points="6,2 344,2 175,128"
                        fill="none"
                        stroke="rgba(162,126,70,0.34)"
                        strokeWidth="1.2"
                      />
                    </svg>
                  </div>
                  {/* Gold-foil underside face shown when flap opens */}
                  <div
                    className="absolute inset-0"
                    style={{
                      clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                      transform: "rotateX(180deg)",
                      backfaceVisibility: "hidden",
                      background:
                        "linear-gradient(150deg, #fae29c 0%, #d1992d 48%, #a67217 100%)",
                    }}
                  />
                </motion.div>

                {/* Sculpted Organic Red Wax Seal + 1.2s Circular Hold Progress Ring */}
                <div className="absolute left-1/2 top-[56%] z-40 -translate-x-1/2 -translate-y-1/2">
                  {/* SVG Circular Hold Progress Ring */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 108 108"
                    className="pointer-events-none absolute -inset-3.5 h-[108px] w-[108px] -rotate-90"
                  >
                    <circle
                      cx="54"
                      cy="54"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="rgba(246,196,83,0.18)"
                      strokeWidth="3"
                    />
                    <circle
                      cx="54"
                      cy="54"
                      r={RING_RADIUS}
                      fill="none"
                      stroke="#F6C453"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      strokeDasharray={RING_CIRCUMFERENCE}
                      strokeDashoffset={strokeOffset}
                      style={{
                        filter: "drop-shadow(0 0 6px rgba(246,196,83,0.75))",
                      }}
                    />
                  </svg>

                  {/* Interactive Wax Seal Button */}
                  <motion.button
                    type="button"
                    aria-label="Press and hold the wax seal for 1.2 seconds to open your Secret Santa match"
                    disabled={phase !== "sealed" || loadingMatch}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture?.(e.pointerId);
                      startHold();
                    }}
                    onPointerUp={cancelHold}
                    onPointerCancel={cancelHold}
                    onPointerLeave={cancelHold}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        void executeReveal(false);
                      }
                    }}
                    animate={
                      phase === "cracking"
                        ? { scale: [1, 1.08, 0.9], opacity: [1, 1, 0], rotate: -14 }
                        : phase === "opening" || phase === "card_rising"
                          ? { scale: 0.4, opacity: 0 }
                          : isHolding
                            ? { scale: 0.93 }
                            : { scale: 1, opacity: 1 }
                    }
                    transition={{
                      duration: phase === "cracking" ? 0.34 : 0.18,
                      ease: "easeOut",
                    }}
                    className="relative flex h-20 w-20 cursor-pointer touch-none select-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
                    style={{
                      filter:
                        "drop-shadow(2px 6px 8px rgba(42, 8, 16, 0.58))",
                    }}
                  >
                    {/* Organic hand-poured melted wax SVG */}
                    <svg
                      viewBox="0 0 100 100"
                      className="h-full w-full"
                      aria-hidden="true"
                    >
                      <defs>
                        <radialGradient id="waxBody" cx="38%" cy="32%" r="65%">
                          <stop offset="0%" stopColor="#e8405a" />
                          <stop offset="48%" stopColor="#c8243f" />
                          <stop offset="82%" stopColor="#8d1025" />
                          <stop offset="100%" stopColor="#5e0716" />
                        </radialGradient>
                        <radialGradient id="waxInner" cx="42%" cy="38%" r="58%">
                          <stop offset="0%" stopColor="#a7152d" />
                          <stop offset="70%" stopColor="#c8243f" />
                          <stop offset="100%" stopColor="#770d20" />
                        </radialGradient>
                        <linearGradient id="waxSpec" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="rgba(255,255,255,0.48)" />
                          <stop offset="55%" stopColor="rgba(255,255,255,0)" />
                        </linearGradient>
                      </defs>

                      {/* Asymmetric organic poured wax puddle */}
                      <path
                        d="M50 5 C62 4, 71 9, 80 15 C89 22, 95 34, 94 46 C96 58, 91 71, 83 81 C74 91, 61 95, 49 95 C37 97, 25 91, 16 82 C7 72, 4 58, 6 46 C4 33, 10 20, 20 13 C29 6, 39 6, 50 5 Z"
                        fill="url(#waxBody)"
                      />
                      {/* Glossy wet highlight lobe */}
                      <path
                        d="M22 24 C32 10, 56 8, 72 18 C62 22, 40 20, 24 38 C20 34, 18 29, 22 24 Z"
                        fill="url(#waxSpec)"
                      />
                      {/* Recessed circular stamp rim */}
                      <circle
                        cx="50"
                        cy="50"
                        r="31"
                        fill="url(#waxInner)"
                        stroke="rgba(255,190,198,0.28)"
                        strokeWidth="1.8"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r="26"
                        fill="none"
                        stroke="rgba(90,6,20,0.48)"
                        strokeWidth="1.4"
                      />
                      {/* Embossed XR monogram */}
                      <text
                        x="50"
                        y="57"
                        textAnchor="middle"
                        fontFamily="Georgia, serif"
                        fontStyle="italic"
                        fontWeight="700"
                        fontSize="24"
                        fill="rgba(255,220,210,0.85)"
                        style={{
                          filter: "drop-shadow(0 1px 1px rgba(60,4,14,0.8))",
                        }}
                      >
                        XR
                      </text>
                    </svg>
                  </motion.button>
                </div>
              </div>
            </div>

            {/* Clean Hint Pill + Always-Visible No-Animation Fallback */}
            <div className="flex flex-col items-center gap-3 text-center">
              <div
                aria-live="polite"
                className="inline-flex items-center gap-2 rounded-full border border-cream/18 bg-[#0b1130]/78 px-4 py-2 text-xs font-medium text-cream/92 shadow-md backdrop-blur-md"
              >
                {loadingMatch
                  ? "Opening your secret letter…"
                  : holdProgress > 0
                    ? `Keep holding… ${Math.round(holdProgress * 100)}%`
                    : "Press & hold the wax seal to open"}
              </div>

              <button
                type="button"
                onClick={() => void executeReveal(true)}
                disabled={loadingMatch}
                className="text-xs font-medium text-cream/60 underline underline-offset-4 transition hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Reveal without animation
              </button>

              {errorMsg && (
                <p
                  role="alert"
                  className="max-w-xs rounded-lg border border-seal-red/40 bg-seal-red/15 px-3 py-2 text-xs text-cream"
                >
                  {errorMsg}
                </p>
              )}
            </div>
          </motion.div>
        )}

        {/* COVERED GIFT TAG (Returning users & after Hide) */}
        {phase === "covered" && (
          <motion.div
            key="covered-tag"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.35 }}
            className="paper-texture letterpress-border studio-envelope-shadow relative flex w-full max-w-[340px] flex-col items-center gap-4 rounded-2xl px-6 py-8 text-center text-[#2c2217]"
          >
            {/* Gold eyelet detail at top of gift tag */}
            <div
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-gold-deep bg-night shadow-inner"
            />
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-deep">
              Match Sealed
            </p>
            <h2 className="font-display text-2xl font-medium text-[#2c2217]">
              Ready when you are
            </h2>
            <p className="max-w-[230px] text-xs leading-relaxed text-[#6b573d]">
              Your Secret Santa match is tucked away safely. Tap below to reveal
              it again.
            </p>

            <button
              type="button"
              onClick={handleRevealAgain}
              disabled={loadingMatch}
              className="mt-2 w-full rounded-xl bg-seal-red px-5 py-3 text-sm font-semibold text-cream shadow-md transition hover:bg-[#d82c48] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {loadingMatch ? "Loading…" : "Reveal my match"}
            </button>

            <button
              type="button"
              onClick={() => void executeReveal(true)}
              disabled={loadingMatch}
              className="text-[11px] font-medium text-[#6b573d] underline underline-offset-4 transition hover:text-[#2c2217]"
            >
              Reveal without animation
            </button>

            {errorMsg && (
              <p
                role="alert"
                className="w-full rounded-lg border border-seal-red/40 bg-seal-red/10 px-3 py-2 text-xs text-seal-dark"
              >
                {errorMsg}
              </p>
            )}
          </motion.div>
        )}

        {/* SCENE 5: THE GOLD GIFT TAG MATCH REVEAL */}
        {phase === "revealed" && matchData && (
          <motion.div
            key="revealed-tag"
            initial={reducedMotion ? false : { opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="paper-texture letterpress-border studio-envelope-shadow relative flex w-full max-w-[350px] flex-col items-center gap-4 rounded-2xl px-6 py-7 text-center text-[#2c2217]"
          >
            {/* Gold gift tag ribbon eyelet */}
            <div
              aria-hidden="true"
              className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-gold-deep bg-night shadow-inner"
            />

            {matchData.assignmentVersion > 1 && (
              <p
                role="note"
                className="rounded-full border border-gold-deep/40 bg-gold/25 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#5d420a]"
              >
                Your match was updated
              </p>
            )}

            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-deep">
              You are gifting
            </p>

            {matchData.match.photoDataUrl && (
              <img
                src={matchData.match.photoDataUrl}
                alt={`${matchData.match.name}'s avatar`}
                width={84}
                height={84}
                className="h-21 w-21 rounded-full border-2 border-gold/80 object-cover shadow-md"
              />
            )}

            {/* Match name as normal HTML text layered cleanly */}
            <div>
              <h2 className="font-display text-[2rem] font-semibold leading-tight text-[#1e1710]">
                {matchData.match.name}
              </h2>
              {matchData.match.branchYear && (
                <p className="mt-1 text-xs font-medium text-[#6b573d]">
                  {matchData.match.branchYear}
                </p>
              )}
            </div>

            {/* Wishlist display */}
            <div className="w-full rounded-xl border border-[#b8975d]/30 bg-white/55 px-4 py-3 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7a613a]">
                Wishlist
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#2c2217]">
                {matchData.match.wishlist?.trim()
                  ? matchData.match.wishlist
                  : "No wishlist added yet."}
              </p>
            </div>

            {/* Actions: Mark gift as bought + Hide */}
            <div className="mt-1 flex w-full flex-col gap-2.5">
              <button
                type="button"
                disabled={busy || effectiveBought}
                onClick={() => setShowConfirmModal(true)}
                className={`w-full rounded-xl px-4 py-3 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                  effectiveBought
                    ? "bg-pine text-cream opacity-95"
                    : "bg-pine text-cream shadow-md hover:bg-[#256f53] disabled:opacity-60"
                }`}
              >
                {effectiveBought
                  ? "Gift marked as bought"
                  : "Mark gift as bought"}
              </button>

              <button
                type="button"
                onClick={handleHide}
                className="w-full rounded-xl border border-[#9d835a]/45 bg-transparent px-4 py-2.5 text-sm font-medium text-[#4a3a26] transition hover:bg-[#efe2ca] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Hide match
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Gift Purchase Confirmation Dialog */}
      <AnimatePresence>
        {showConfirmModal && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-gift-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-night/75 px-4 backdrop-blur-sm"
          >
            <motion.div
              initial={reducedMotion ? false : { scale: 0.94, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={reducedMotion ? undefined : { scale: 0.94, y: 8 }}
              className="w-full max-w-xs rounded-2xl border border-cream/20 bg-surface p-5 text-cream shadow-2xl"
            >
              <h3
                id="confirm-gift-title"
                className="font-display text-xl font-medium text-cream"
              >
                Mark gift as bought?
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-cream/72">
                Confirming locks your Secret Santa assignment so it will not be
                changed by future pool repairs.
              </p>
              <div className="mt-5 flex gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowConfirmModal(false)}
                  className="flex-1 rounded-xl border border-cream/20 px-3 py-2.5 text-xs font-medium text-cream/85 transition hover:border-cream/40"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onConfirmGiftBought();
                    setShowConfirmModal(false);
                  }}
                  className="flex-1 rounded-xl bg-gold px-3 py-2.5 text-xs font-semibold text-night transition hover:bg-[#ffd472] disabled:opacity-60"
                >
                  {busy ? "Saving…" : "Confirm"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
