"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

const SnowGlobeScene = dynamic(
  () => import("./SnowGlobeScene").then((m) => m.SnowGlobeScene),
  { ssr: false },
);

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
  /** Returning users enter directly into the snow globe with the gift tag covered. */
  isReturningUser: boolean;
  giftBought: boolean;
  busy: boolean;
  /** Authorized fetch of GET /api/match — ONLY called after hold completes, fallback clicked, or returning reveal. */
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
  | "card_zoom"
  | "globe_ready"
  | "globe_shaking"
  | "revealed"
  | "covered";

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
  const [webglOk, setWebglOk] = useState(true);
  const [phase, setPhase] = useState<RevealPhase>(
    isReturningUser ? "covered" : "sealed",
  );
  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [matchData, setMatchData] = useState<RevealedMatchData | null>(null);
  const [shakeToken, setShakeToken] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confettiKey, setConfettiKey] = useState<number | null>(null);
  const [globeShownOnce, setGlobeShownOnce] = useState(isReturningUser);

  const rafRef = useRef<number | null>(null);
  const startTimeRef = useRef<number | null>(null);
  const holdingRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const playedConfettiVersionsRef = useRef<Set<number>>(new Set());
  const ackedVersionsRef = useRef<Set<number>>(new Set());
  const giftBoughtBtnRef = useRef<HTMLButtonElement | null>(null);
  const modalCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const confettiPieces = useMemo(() => makeConfettiPieces(28), []);

  // Detect WebGL availability safely before mounting the canvas
  useEffect(() => {
    try {
      const c = document.createElement("canvas");
      const gl =
        c.getContext("webgl2") ||
        c.getContext("webgl") ||
        c.getContext("experimental-webgl");
      if (!gl) setWebglOk(false);
    } catch {
      setWebglOk(false);
    }
  }, []);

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

  // Accessible dialog: Escape to close, focus Cancel on open, restore trigger focus on close
  useEffect(() => {
    if (!showConfirmModal) return;
    modalCancelBtnRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        setShowConfirmModal(false);
        window.requestAnimationFrame(() => giftBoughtBtnRef.current?.focus());
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showConfirmModal, busy]);

  // Acknowledge seen STRICTLY AFTER match name is actually visible in DOM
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

  const executeRevealFromEnvelope = useCallback(
    async (skipAnimation: boolean) => {
      cancelHold();
      clearTimers();
      setErrorMsg(null);
      setLoadingMatch(true);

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

      // Direct HTML fallback when skipping animation, reduced motion, or WebGL unavailable
      if (skipAnimation || reducedMotion || !webglOk) {
        setPhase("revealed");
        return;
      }

      // Coordinated Step 3 transition (< 1.5s card-to-globe):
      // seal crack (220ms) -> flap open (460ms) -> card zoom into globe (520ms) -> globe interactive
      setGlobeShownOnce(true);
      timersRef.current.push(
        window.setTimeout(() => setPhase("opening"), 220),
        window.setTimeout(() => setPhase("card_zoom"), 680),
        window.setTimeout(() => setPhase("globe_ready"), 1220),
      );
    },
    [
      cancelHold,
      clearTimers,
      isReturningUser,
      onRequestMatch,
      phase,
      reducedMotion,
      webglOk,
    ],
  );

  const startHold = useCallback(() => {
    if (phase !== "sealed" || loadingMatch || holdingRef.current) return;
    holdingRef.current = true;
    setIsHolding(true);
    setErrorMsg(null);
    startTimeRef.current = performance.now();

    const tick = (now: number) => {
      if (!holdingRef.current || startTimeRef.current === null) return;
      const pct = Math.min(1, (now - startTimeRef.current) / HOLD_DURATION_MS);
      setHoldProgress(pct);
      if (pct >= 1) {
        void executeRevealFromEnvelope(false);
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [executeRevealFromEnvelope, loadingMatch, phase]);

  const handleShakeButton = useCallback(async () => {
    setErrorMsg(null);
    // Ensure match data is fetched before dropping tag (returning users enter globe without preloading)
    if (!matchData) {
      setLoadingMatch(true);
      const data = await onRequestMatch();
      setLoadingMatch(false);
      if (!data) {
        setErrorMsg("Could not retrieve your match right now. Please try again.");
        return;
      }
      setMatchData(data);
    }

    if (reducedMotion || !webglOk) {
      setPhase("revealed");
      return;
    }

    setPhase("globe_shaking");
    setShakeToken((n) => n + 1);
  }, [matchData, onRequestMatch, reducedMotion, webglOk]);

  const handleSwipeShake = useCallback(() => {
    if (phase === "globe_ready") {
      void handleShakeButton();
    }
  }, [phase, handleShakeButton]);

  const handleShakeComplete = useCallback(() => {
    setPhase("revealed");
  }, []);

  const handleHide = useCallback(() => {
    setPhase("covered");
  }, []);

  const handleRevealAgain = useCallback(async () => {
    setErrorMsg(null);
    if (!matchData) {
      setLoadingMatch(true);
      const data = await onRequestMatch();
      setLoadingMatch(false);
      if (!data) {
        setErrorMsg("Could not retrieve your match right now. Please try again.");
        return;
      }
      setMatchData(data);
    }
    setPhase("revealed");
  }, [matchData, onRequestMatch]);

  const effectiveBought = giftBought || Boolean(matchData?.giftBought);
  const strokeOffset = RING_CIRCUMFERENCE * (1 - holdProgress);

  const showEnvelope =
    phase === "sealed" ||
    phase === "cracking" ||
    phase === "opening" ||
    phase === "card_zoom";

  const showGlobeLayer =
    webglOk &&
    !reducedMotion &&
    (globeShownOnce ||
      phase === "globe_ready" ||
      phase === "globe_shaking" ||
      phase === "covered" ||
      phase === "revealed");

  const globeActive =
    phase === "globe_ready" ||
    phase === "globe_shaking" ||
    phase === "covered" ||
    phase === "revealed";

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

      {/* Pre-warmed 3D Snow Globe layer (keeps globe mounted during Hide/re-reveal with zero flash) */}
      {showGlobeLayer && (
        <motion.div
          initial={false}
          animate={{
            opacity: globeActive ? 1 : 0,
            scale: phase === "globe_ready" || phase === "globe_shaking" ? 1 : 0.94,
          }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className={`${
            globeActive
              ? "relative h-[300px] w-full max-w-[390px] sm:h-[360px]"
              : "pointer-events-none fixed inset-0 -z-10 opacity-0"
          }`}
          style={{
            filter:
              phase === "revealed" || phase === "covered"
                ? "brightness(0.58) blur(2px)"
                : "none",
            transition: "filter 0.35s ease",
          }}
        >
          <SnowGlobeScene
            shakeToken={shakeToken}
            reducedMotion={reducedMotion}
            onSwipeShake={handleSwipeShake}
            onShakeComplete={handleShakeComplete}
            onWebGLFail={() => setWebglOk(false)}
          />
        </motion.div>
      )}

      {/* Scene Overlay Controls */}
      <AnimatePresence mode="wait">
        {/* SCENES 1–3: THE SEALED COTTON ENVELOPE */}
        {showEnvelope && (
          <motion.div
            key="envelope-stage"
            initial={reducedMotion ? false : { opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 1.05 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="flex w-full max-w-[350px] flex-col items-center gap-6"
          >
            <div
              className={`relative w-full ${
                phase === "sealed" && !isHolding ? "envelope-float" : ""
              }`}
              style={{ perspective: "1200px" }}
            >
              <div className="studio-envelope-shadow paper-texture relative aspect-[1.54/1] w-full rounded-[5px]">
                {/* Deep velvet-crimson & gold-foil snowflake inner liner */}
                <div
                  className="absolute inset-[3px] overflow-hidden rounded-[3px]"
                  style={{
                    backgroundColor: "#892038",
                    backgroundImage:
                      "radial-gradient(circle at 20% 28%, rgba(246,206,118,0.45) 0 1.5px, transparent 2px), radial-gradient(circle at 75% 22%, rgba(246,206,118,0.5) 0 2px, transparent 2.5px), radial-gradient(circle at 50% 62%, rgba(246,206,118,0.4) 0 1.5px, transparent 2px), linear-gradient(145deg, #a8324b 0%, #892038 50%, #641326 100%)",
                  }}
                />

                {/* Rising Pine-Green & Gold-Foil Keepsake Card that zooms into the Snow Globe */}
                <motion.div
                  aria-hidden="true"
                  animate={
                    phase === "card_zoom"
                      ? { y: "-30%", scale: 3.1, opacity: 0 }
                      : phase === "opening"
                        ? { y: "-26%", scale: 1.02, opacity: 1 }
                        : { y: "0%", scale: 0.97, opacity: 1 }
                  }
                  transition={{
                    duration: phase === "card_zoom" ? 0.52 : 0.42,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute inset-x-[7%] bottom-[8%] top-[10%] z-10 flex flex-col items-center justify-center rounded-[4px] border border-gold/70 px-4 text-center shadow-[0_14px_32px_rgba(2,4,16,0.45)]"
                  style={{
                    background:
                      "linear-gradient(155deg, #24644c 0%, #1c4e3b 55%, #123628 100%)",
                    boxShadow:
                      "inset 0 0 0 5px #1a4937, inset 0 0 0 6px rgba(246,196,83,0.42), 0 14px 32px rgba(2,4,16,0.45)",
                  }}
                >
                  <span className="font-display text-[10px] uppercase tracking-[0.26em] text-gold/90">
                    XploR XR
                  </span>
                  <span className="mt-1.5 font-display text-lg font-medium italic text-[#f8d784]">
                    Secret Santa
                  </span>
                  <span className="mt-2 h-[1px] w-12 bg-gold/50" />
                  <span className="mt-2 text-[10px] tracking-[0.14em] uppercase text-gold/70">
                    2026 · VNRVJIET
                  </span>
                </motion.div>

                {/* Left, Right & Bottom Folded Cotton Flaps */}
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
                <div
                  aria-hidden="true"
                  className="paper-texture absolute inset-0 z-20 rounded-[5px]"
                  style={{
                    clipPath: "polygon(0 100%, 50% 45%, 100% 100%)",
                    boxShadow: "inset 0 2px 10px rgba(120, 88, 44, 0.14)",
                  }}
                />
                <svg
                  aria-hidden="true"
                  viewBox="0 0 350 227"
                  className="pointer-events-none absolute inset-0 z-20 h-full w-full"
                >
                  <line x1="0" y1="227" x2="175" y2="102" stroke="rgba(128,98,58,0.22)" strokeWidth="1" />
                  <line x1="350" y1="227" x2="175" y2="102" stroke="rgba(128,98,58,0.22)" strokeWidth="1" />
                </svg>

                {/* Embossed Corner Letterpress Addressing (zero spoilers) */}
                <div className="pointer-events-none absolute bottom-3.5 left-4 z-20 select-none text-left">
                  <p className="font-display text-[10px] tracking-wide text-[#7a6448]/80">To</p>
                  <p className="font-display text-[13px] font-semibold tracking-tight text-[#5a4730]/90">
                    Secret Santa
                  </p>
                </div>
                <div className="pointer-events-none absolute bottom-3.5 right-4 z-20 select-none text-right">
                  <p className="font-display text-[10px] tracking-wide text-[#7a6448]/80">From</p>
                  <p className="font-display text-[13px] font-semibold tracking-tight text-[#5a4730]/90">
                    XploR XR
                  </p>
                </div>

                {/* Hinged Top Triangular Flap */}
                <motion.div
                  aria-hidden="true"
                  animate={{
                    rotateX: phase === "opening" || phase === "card_zoom" ? -172 : 0,
                  }}
                  transition={{ duration: 0.44, ease: [0.32, 0.72, 0, 1] }}
                  style={{
                    transformOrigin: "top center",
                    transformStyle: "preserve-3d",
                  }}
                  className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[59%]"
                >
                  <div
                    className="paper-texture absolute inset-0"
                    style={{
                      clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                      backfaceVisibility: "hidden",
                      filter: "drop-shadow(0 6px 8px rgba(68, 46, 20, 0.24))",
                    }}
                  >
                    <svg viewBox="0 0 350 134" className="h-full w-full" preserveAspectRatio="none">
                      <polygon
                        points="6,2 344,2 175,128"
                        fill="none"
                        stroke="rgba(162,126,70,0.34)"
                        strokeWidth="1.2"
                      />
                    </svg>
                  </div>
                  <div
                    className="absolute inset-0"
                    style={{
                      clipPath: "polygon(0 0, 100% 0, 50% 100%)",
                      transform: "rotateX(180deg)",
                      backfaceVisibility: "hidden",
                      background:
                        "radial-gradient(circle at 30% 35%, rgba(246,206,118,0.5) 0 1.8px, transparent 2.4px), radial-gradient(circle at 68% 42%, rgba(246,206,118,0.48) 0 2px, transparent 2.6px), radial-gradient(circle at 50% 70%, rgba(246,206,118,0.45) 0 1.6px, transparent 2.2px), linear-gradient(155deg, #a8324b 0%, #861f36 52%, #601224 100%)",
                    }}
                  />
                </motion.div>

                {/* Sculpted Organic Red Wax Seal + 1.2s Circular Hold Progress Ring */}
                <div className="absolute left-1/2 top-[56%] z-40 -translate-x-1/2 -translate-y-1/2">
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 108 108"
                    className="pointer-events-none absolute -inset-3.5 h-[108px] w-[108px] -rotate-90"
                  >
                    <circle cx="54" cy="54" r={RING_RADIUS} fill="none" stroke="rgba(246,196,83,0.18)" strokeWidth="3" />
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
                      style={{ filter: "drop-shadow(0 0 6px rgba(246,196,83,0.75))" }}
                    />
                  </svg>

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
                        void executeRevealFromEnvelope(false);
                      }
                    }}
                    animate={
                      phase === "cracking"
                        ? { scale: [1, 1.08, 0.9], opacity: [1, 1, 0], rotate: -14 }
                        : phase === "opening" || phase === "card_zoom"
                          ? { scale: 0.4, opacity: 0 }
                          : isHolding
                            ? { scale: 0.93 }
                            : { scale: 1, opacity: 1 }
                    }
                    transition={{ duration: phase === "cracking" ? 0.24 : 0.16, ease: "easeOut" }}
                    className="relative flex h-20 w-20 cursor-pointer touch-none select-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
                    style={{ filter: "drop-shadow(2px 6px 8px rgba(42, 8, 16, 0.58))" }}
                  >
                    <svg viewBox="0 0 100 100" className="h-full w-full" aria-hidden="true">
                      <defs>
                        <radialGradient id="waxBodyMatch" cx="38%" cy="32%" r="65%">
                          <stop offset="0%" stopColor="#e8405a" />
                          <stop offset="48%" stopColor="#c8243f" />
                          <stop offset="82%" stopColor="#8d1025" />
                          <stop offset="100%" stopColor="#5e0716" />
                        </radialGradient>
                        <radialGradient id="waxInnerMatch" cx="42%" cy="38%" r="58%">
                          <stop offset="0%" stopColor="#a7152d" />
                          <stop offset="70%" stopColor="#c8243f" />
                          <stop offset="100%" stopColor="#770d20" />
                        </radialGradient>
                        <linearGradient id="waxSpecMatch" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="rgba(255,255,255,0.48)" />
                          <stop offset="55%" stopColor="rgba(255,255,255,0)" />
                        </linearGradient>
                      </defs>
                      <path
                        d="M50 5 C62 4, 71 9, 80 15 C89 22, 95 34, 94 46 C96 58, 91 71, 83 81 C74 91, 61 95, 49 95 C37 97, 25 91, 16 82 C7 72, 4 58, 6 46 C4 33, 10 20, 20 13 C29 6, 39 6, 50 5 Z"
                        fill="url(#waxBodyMatch)"
                      />
                      <path
                        d="M22 24 C32 10, 56 8, 72 18 C62 22, 40 20, 24 38 C20 34, 18 29, 22 24 Z"
                        fill="url(#waxSpecMatch)"
                      />
                      <circle cx="50" cy="50" r="31" fill="url(#waxInnerMatch)" stroke="rgba(255,190,198,0.28)" strokeWidth="1.8" />
                      <circle cx="50" cy="50" r="26" fill="none" stroke="rgba(90,6,20,0.48)" strokeWidth="1.4" />
                      <text
                        x="50"
                        y="57"
                        textAnchor="middle"
                        fontFamily="Georgia, serif"
                        fontStyle="italic"
                        fontWeight="700"
                        fontSize="24"
                        fill="rgba(255,220,210,0.85)"
                        style={{ filter: "drop-shadow(0 1px 1px rgba(60,4,14,0.8))" }}
                      >
                        XR
                      </text>
                    </svg>
                  </motion.button>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center gap-3 text-center">
              <button
                type="button"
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
                    void executeRevealFromEnvelope(false);
                  }
                }}
                aria-live="polite"
                className="relative inline-flex min-h-[44px] items-center gap-2 overflow-hidden rounded-full border border-cream/22 bg-[#0b1130]/82 px-5 py-2 text-xs font-medium text-cream/95 shadow-md backdrop-blur-md transition hover:border-gold/55 disabled:opacity-65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                <span
                  aria-hidden="true"
                  className="inline-block h-2 w-2 rounded-full bg-seal-red shadow-[0_0_8px_rgba(200,36,63,0.9)]"
                />
                <span>
                  {loadingMatch
                    ? "Opening your secret letter…"
                    : holdProgress > 0
                      ? `Keep holding… ${Math.round(holdProgress * 100)}%`
                      : "Press & hold the wax seal to open"}
                </span>
                {holdProgress > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2.5px] bg-gold transition-none"
                    style={{ width: `${holdProgress * 100}%` }}
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => void executeRevealFromEnvelope(true)}
                disabled={loadingMatch}
                className="text-xs font-medium text-cream/65 underline underline-offset-4 transition hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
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

        {/* SCENE 4: INTERACTIVE SNOW GLOBE SHAKE CONTROLS */}
        {(phase === "globe_ready" || phase === "globe_shaking") && (
          <motion.div
            key="globe-controls"
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-2 flex flex-col items-center gap-3 text-center"
          >
            <button
              type="button"
              disabled={phase === "globe_shaking" || loadingMatch}
              onClick={() => void handleShakeButton()}
              className="inline-flex items-center gap-2 rounded-full border border-gold/55 bg-gold px-6 py-2.5 text-sm font-semibold text-night shadow-[0_8px_24px_rgba(246,196,83,0.3)] transition hover:bg-[#ffd472] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {phase === "globe_shaking"
                ? "Shaking snow globe…"
                : "Shake to reveal match"}
            </button>
            <p className="text-[11px] text-cream/60">
              Drag to rotate · Swipe quickly or tap Shake
            </p>
            <button
              type="button"
              onClick={() => void executeRevealFromEnvelope(true)}
              className="text-xs font-medium text-cream/60 underline underline-offset-4 transition hover:text-gold"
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
          </motion.div>
        )}

        {/* COVERED GIFT TAG (Returning users & after Hide — layered over globe) */}
        {phase === "covered" && (
          <motion.div
            key="covered-tag"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.35 }}
            className={`${
              showGlobeLayer ? "-mt-40 z-20" : ""
            } paper-texture letterpress-border studio-envelope-shadow relative flex w-full max-w-[330px] flex-col items-center gap-3.5 rounded-2xl px-6 py-7 text-center text-[#2c2217]`}
          >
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
              Your Secret Santa match is tucked away safely. Reveal it again
              without replaying the envelope.
            </p>

            <button
              type="button"
              onClick={() => void handleRevealAgain()}
              disabled={loadingMatch}
              className="mt-1 w-full rounded-xl bg-seal-red px-5 py-3 text-sm font-semibold text-cream shadow-md transition hover:bg-[#d82c48] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              {loadingMatch ? "Loading…" : "Reveal my match"}
            </button>

            {showGlobeLayer && !reducedMotion && (
              <button
                type="button"
                onClick={() => void handleShakeButton()}
                disabled={loadingMatch}
                className="min-h-[36px] text-xs font-medium text-[#5d472c] underline underline-offset-4 transition hover:text-[#2c2217] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Shake snow globe instead
              </button>
            )}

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

        {/* SCENE 5: THE GOLD GIFT TAG MATCH REVEAL (Normal HTML text layered over globe) */}
        {phase === "revealed" && matchData && (
          <motion.div
            key="revealed-tag"
            initial={reducedMotion ? false : { opacity: 0, y: -24, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className={`${
              showGlobeLayer ? "-mt-44 z-20" : ""
            } paper-texture letterpress-border studio-envelope-shadow relative flex w-full max-w-[345px] flex-col items-center gap-3.5 rounded-2xl px-6 py-7 text-center text-[#2c2217]`}
          >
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
                width={80}
                height={80}
                className="h-20 w-20 rounded-full border-2 border-gold/80 object-cover shadow-md"
              />
            )}

            <div className="w-full min-w-0">
              <h2 className="max-w-full break-words font-display text-[1.95rem] font-semibold leading-tight text-[#1e1710] [overflow-wrap:anywhere] sm:text-[2.1rem]">
                {matchData.match.name}
              </h2>
              {matchData.match.branchYear && (
                <p className="mt-1 break-words text-xs font-medium text-[#6b573d] [overflow-wrap:anywhere]">
                  {matchData.match.branchYear}
                </p>
              )}
            </div>

            <div className="w-full rounded-xl border border-[#b8975d]/30 bg-white/60 px-4 py-3 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7a613a]">
                Wishlist
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#2c2217]">
                {matchData.match.wishlist?.trim()
                  ? matchData.match.wishlist
                  : "No wishlist added yet."}
              </p>
            </div>

            <div className="mt-1 flex w-full flex-col gap-2.5">
              <button
                ref={giftBoughtBtnRef}
                type="button"
                disabled={busy || effectiveBought}
                onClick={() => setShowConfirmModal(true)}
                className={`min-h-[46px] w-full rounded-xl px-4 py-3 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                  effectiveBought
                    ? "bg-pine text-cream opacity-95"
                    : "bg-pine text-cream shadow-md hover:bg-[#256f53] disabled:opacity-60"
                }`}
              >
                {effectiveBought ? "Gift marked as bought" : "Mark gift as bought"}
              </button>

              <button
                type="button"
                onClick={handleHide}
                className="min-h-[44px] w-full rounded-xl border border-[#9d835a]/45 bg-transparent px-4 py-2.5 text-sm font-medium text-[#4a3a26] transition hover:bg-[#efe2ca] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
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
              <h3 id="confirm-gift-title" className="font-display text-xl font-medium text-cream">
                Mark gift as bought?
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-cream/72">
                Confirming locks your Secret Santa assignment so it will not be
                changed by future pool repairs.
              </p>
              <div className="mt-5 flex gap-2.5">
                <button
                  ref={modalCancelBtnRef}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setShowConfirmModal(false);
                    window.requestAnimationFrame(() => giftBoughtBtnRef.current?.focus());
                  }}
                  className="min-h-[42px] flex-1 rounded-xl border border-cream/20 px-3 py-2.5 text-xs font-medium text-cream/85 transition hover:border-cream/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    await onConfirmGiftBought();
                    setShowConfirmModal(false);
                    window.requestAnimationFrame(() => giftBoughtBtnRef.current?.focus());
                  }}
                  className="min-h-[42px] flex-1 rounded-xl bg-gold px-3 py-2.5 text-xs font-semibold text-night transition hover:bg-[#ffd472] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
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
