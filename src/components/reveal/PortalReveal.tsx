"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SnowBackdrop } from "./SnowBackdrop";

export interface PortalRevealProps {
  /** Authorized fetch of GET /api/match — preserved for States 2–5. */
  onRequestMatch: () => Promise<unknown>;
  /** Fires strictly after match name is visible (State 5). */
  onMatchVisible: (assignmentVersion: number) => void;
  /** Executes PATCH /api/me { gift_bought: true } after confirmation (State 5). */
  onConfirmGiftBought: () => Promise<void>;
  /** Returning users (seen_version >= assignment_version) skip sealed replay. */
  isReturningUser?: boolean;
  giftBought?: boolean;
  busy?: boolean;
}

/**
 * STATE 1 — Sealed envelope, idle, gently breathing.
 * Strict 100dvh three-zone grid:
 *   Top 20%:    Title & quiet club mark
 *   Middle 60%: Hero object (~85% viewport width on 390px, 440px centered stage on desktop)
 *   Bottom 20%: Thumb-reach primary action + quiet secondary text link
 *
 * Uses flex/grid exclusively (zero absolute pixel layout placement).
 * 8px spacing scale, 24px side margins, safe-area padding.
 */
export function PortalReveal({
  onRequestMatch,
  isReturningUser = false,
}: PortalRevealProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [logoFailed, setLogoFailed] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [sealPressed, setSealPressed] = useState(false);

  // Show subtle hesitation instruction ONLY after 2 seconds of idle
  useEffect(() => {
    if (isReturningUser) return;
    const timer = window.setTimeout(() => {
      setShowHint(true);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [isReturningUser]);

  const handleSealDown = () => {
    setSealPressed(true);
    setShowHint(false);
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(12);
    }
  };

  const handleSealUp = () => {
    setSealPressed(false);
  };

  return (
    <div className="relative flex min-h-[100dvh] w-full items-stretch justify-center overflow-x-hidden bg-night text-cream">
      {/* Full-bleed atmospheric backdrop (fills desktop margins gracefully) */}
      <SnowBackdrop count={26} />

      {/* Warm single-direction studio light washing from upper-left across the stage */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse 90% 65% at 32% 18%, rgba(255, 226, 178, 0.11) 0%, rgba(65, 134, 174, 0.08) 40%, rgba(7, 11, 36, 0) 72%)",
        }}
      />

      {/* Centered 440px stage on desktop, full width on mobile — 3-zone grid */}
      <main className="relative z-10 grid h-[100dvh] w-full max-w-[440px] grid-rows-[20%_60%_20%] px-6 pt-[max(16px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]">
        {/* ZONE 1: TITLE (TOP 20%) */}
        <header className="flex flex-col items-center justify-end gap-2 pb-2 text-center">
          <div className="flex items-center gap-2">
            {!logoFailed ? (
              <img
                src="/xplor-logo.png"
                alt="XploR XR"
                className="h-8 w-8 object-contain select-none"
                draggable={false}
                onError={() => setLogoFailed(true)}
              />
            ) : null}
            <span className="font-sans text-[11px] font-medium uppercase tracking-[0.2em] text-cream/65">
              XploR XR
            </span>
          </div>

          <h1 className="font-display text-[1.75rem] font-normal leading-tight tracking-[-0.015em] text-cream">
            Secret Santa{" "}
            <em className="font-display italic text-gold">for you</em>
          </h1>
        </header>

        {/* ZONE 2: HERO OBJECT (MIDDLE 60%) */}
        <section
          aria-label="Sealed Secret Santa envelope"
          className="flex flex-col items-center justify-center gap-4"
        >
          {/* Breathing envelope wrapper — fills 100% of 342px inner width (~88% of 390px) */}
          <motion.div
            animate={
              reducedMotion
                ? undefined
                : sealPressed
                  ? { scale: 0.985, y: 2, rotate: 0 }
                  : {
                      scale: [1, 1.01, 1],
                      y: [0, -6, 0],
                      rotate: [-0.25, 0.25, -0.25],
                    }
            }
            transition={
              sealPressed
                ? { type: "spring", stiffness: 520, damping: 28, mass: 0.6 }
                : {
                    duration: 5.6,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }
            }
            className="w-full"
          >
            {/* Heavy 400gsm cotton envelope body (one-direction upper-left studio light) */}
            <div
              className="relative grid aspect-[1.52/1] w-full place-items-center overflow-hidden rounded-[6px]"
              style={{
                backgroundColor: "#f7efe0",
                backgroundImage: [
                  "linear-gradient(148deg, #fffdf8 0%, #f6ede0 46%, #e7d8be 100%)",
                  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 240 240' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='p'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23p)' opacity='0.07'/%3E%3C/svg%3E\")",
                ].join(", "),
                boxShadow:
                  "18px 34px 52px -8px rgba(2, 3, 12, 0.78), 6px 12px 20px -4px rgba(2, 3, 12, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.9), inset 1px 0 0 rgba(255, 253, 248, 0.65), inset -1px -2px 4px rgba(132, 98, 52, 0.24)",
              }}
            >
              {/* Layered folded flaps & subtle creases (single SVG aligned 1:1 with aspect ratio) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 360 237"
                className="pointer-events-none col-start-1 row-start-1 h-full w-full"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="leftFlapShade" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="rgba(255,253,246,0.35)" />
                    <stop offset="100%" stopColor="rgba(218,199,166,0.22)" />
                  </linearGradient>
                  <linearGradient id="rightFlapShade" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="rgba(222,204,172,0.18)" />
                    <stop offset="100%" stopColor="rgba(164,132,88,0.26)" />
                  </linearGradient>
                  <linearGradient id="bottomFlapShade" x1="50%" y1="0%" x2="50%" y2="100%">
                    <stop offset="0%" stopColor="rgba(255,252,244,0.36)" />
                    <stop offset="100%" stopColor="rgba(182,150,104,0.24)" />
                  </linearGradient>
                  <linearGradient id="topFlapBody" x1="20%" y1="0%" x2="80%" y2="100%">
                    <stop offset="0%" stopColor="#fffdf7" />
                    <stop offset="55%" stopColor="#f7eee0" />
                    <stop offset="100%" stopColor="#ebdcc3" />
                  </linearGradient>
                  <filter id="flapCastShadow" x="-10%" y="-10%" width="120%" height="140%">
                    <feDropShadow dx="1" dy="5" stdDeviation="4.5" floodColor="#5c4220" floodOpacity="0.24" />
                  </filter>
                  <filter id="waxCastShadow" x="-40%" y="-40%" width="180%" height="180%">
                    <feDropShadow dx="3" dy="7" stdDeviation="5" floodColor="#3b0c12" floodOpacity="0.46" />
                  </filter>
                </defs>

                {/* Left, right, bottom pocket flaps */}
                <polygon points="0,0 184,122 0,237" fill="url(#leftFlapShade)" />
                <polygon points="360,0 176,122 360,237" fill="url(#rightFlapShade)" />
                <polygon points="0,237 180,108 360,237" fill="url(#bottomFlapShade)" />

                {/* Diagonal pocket fold creases */}
                <path
                  d="M0,237 L180,108 L360,237"
                  fill="none"
                  stroke="rgba(116,86,48,0.22)"
                  strokeWidth="1.2"
                />
                <path
                  d="M1,237 L180,109.5 L359,237"
                  fill="none"
                  stroke="rgba(255,253,248,0.65)"
                  strokeWidth="0.9"
                />

                {/* Top triangular flap with soft cast shadow onto lower pocket */}
                <g filter="url(#flapCastShadow)">
                  <path
                    d="M0,0 L360,0 L189,129 Q180,136 171,129 Z"
                    fill="url(#topFlapBody)"
                  />
                </g>

                {/* Embossed double-hairline stationery border on top flap */}
                <path
                  d="M14,2 L173,121 Q180,126 187,121 L346,2"
                  fill="none"
                  stroke="rgba(146,116,72,0.28)"
                  strokeWidth="1.1"
                />
                <path
                  d="M16.5,2 L174.5,119.5 Q180,123.5 185.5,119.5 L343.5,2"
                  fill="none"
                  stroke="rgba(255,253,248,0.75)"
                  strokeWidth="0.9"
                />
              </svg>

              {/* Corner debossed letterpress addressing — anchored via flex inside grid cell */}
              <div className="pointer-events-none col-start-1 row-start-1 flex h-full w-full items-end justify-between px-4 pb-3 select-none">
                <div className="text-left leading-tight">
                  <span className="block font-display text-[10px] text-[#7c6649]/65">
                    To
                  </span>
                  <span className="font-display text-[12px] font-semibold tracking-[-0.01em] text-[#5e4a32]/82">
                    Secret Santa
                  </span>
                </div>
                <div className="text-right leading-tight">
                  <span className="block font-display text-[10px] text-[#7c6649]/65">
                    From
                  </span>
                  <span className="font-display text-[12px] font-semibold tracking-[-0.01em] text-[#5e4a32]/82">
                    XploR XR
                  </span>
                </div>
              </div>

              {/* Center interactive sculpted red wax seal (aligned cleanly via grid!) */}
              <motion.button
                type="button"
                aria-label="Press and hold the wax seal to open your Secret Santa envelope"
                onPointerDown={handleSealDown}
                onPointerUp={handleSealUp}
                onPointerLeave={handleSealUp}
                onPointerCancel={handleSealUp}
                animate={
                  sealPressed
                    ? { scale: 0.92 }
                    : { scale: 1 }
                }
                transition={{ type: "spring", stiffness: 600, damping: 26, mass: 0.5 }}
                className="col-start-1 row-start-1 mt-[6%] flex h-[88px] w-[88px] cursor-pointer touch-none select-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
                style={{
                  filter: sealPressed
                    ? "drop-shadow(1px 3px 6px rgba(42, 6, 12, 0.6)) drop-shadow(0 0 18px rgba(246, 196, 83, 0.35))"
                    : "drop-shadow(3px 8px 10px rgba(42, 6, 12, 0.52))",
                }}
              >
                <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden="true">
                  <defs>
                    <radialGradient id="s1WaxBase" cx="34%" cy="28%" r="68%">
                      <stop offset="0%" stopColor="#ee4a65" />
                      <stop offset="42%" stopColor="#cb223e" />
                      <stop offset="76%" stopColor="#941227" />
                      <stop offset="100%" stopColor="#5c0716" />
                    </radialGradient>
                    <radialGradient id="s1WaxBasin" cx="40%" cy="34%" r="62%">
                      <stop offset="0%" stopColor="#a3152c" />
                      <stop offset="68%" stopColor="#c8243f" />
                      <stop offset="100%" stopColor="#720c1e" />
                    </radialGradient>
                    <linearGradient id="s1WaxRimShine" x1="15%" y1="5%" x2="85%" y2="95%">
                      <stop offset="0%" stopColor="rgba(255,235,230,0.58)" />
                      <stop offset="32%" stopColor="rgba(255,215,210,0.16)" />
                      <stop offset="70%" stopColor="rgba(60,4,14,0)" />
                    </linearGradient>
                  </defs>

                  {/* Organic hand-poured melted wax silhouette */}
                  <path
                    d="M60 6 C73 5, 84 11, 94 18 C105 26, 113 38, 112 52 C115 66, 109 81, 99 93 C89 105, 74 112, 60 112 C45 114, 30 107, 20 96 C9 85, 5 70, 7 55 C5 40, 12 24, 24 16 C35 8, 47 7, 60 6 Z"
                    fill="url(#s1WaxBase)"
                  />

                  {/* Soft wet specular sheen wrapping upper-left wax lobe */}
                  <path
                    d="M25 26 C37 11, 66 9, 86 21 C72 24, 46 22, 27 44 C22 39, 20 32, 25 26 Z"
                    fill="url(#s1WaxRimShine)"
                  />
                  {/* Micro pinpoint studio catchlight */}
                  <ellipse
                    cx="40"
                    cy="24"
                    rx="7"
                    ry="2.6"
                    transform="rotate(-24 40 24)"
                    fill="rgba(255,244,240,0.62)"
                  />

                  {/* Pillowy raised inner rim */}
                  <circle
                    cx="60"
                    cy="59"
                    r="38"
                    fill="none"
                    stroke="rgba(255,204,208,0.34)"
                    strokeWidth="3.2"
                  />
                  <circle
                    cx="60"
                    cy="59"
                    r="35.5"
                    fill="url(#s1WaxBasin)"
                    stroke="rgba(72,4,16,0.48)"
                    strokeWidth="1.8"
                  />

                  {/* Upright embossed XR monogram */}
                  <text
                    x="60"
                    y="67"
                    textAnchor="middle"
                    fontFamily="Georgia, serif"
                    fontStyle="italic"
                    fontWeight="700"
                    fontSize="28"
                    fill="rgba(255,232,226,0.88)"
                    style={{
                      filter: "drop-shadow(1px 1.5px 1px rgba(58,4,14,0.82))",
                    }}
                  >
                    XR
                  </text>
                </svg>
              </motion.button>
            </div>
          </motion.div>

          {/* Hesitation instruction: hidden initially, fades in ONLY after 2s idle */}
          <motion.p
            aria-live="polite"
            initial={false}
            animate={{
              opacity: showHint ? 1 : 0,
              y: showHint ? 0 : 6,
            }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="min-h-[20px] text-center text-[13px] font-medium tracking-[0.01em] text-cream/72"
          >
            Press &amp; hold the seal
          </motion.p>
        </section>

        {/* ZONE 3: ACTION (BOTTOM 20%, THUMB REACH) */}
        <footer className="flex flex-col items-center justify-start gap-3 pt-2 text-center">
          <motion.button
            type="button"
            onPointerDown={handleSealDown}
            onPointerUp={handleSealUp}
            onPointerLeave={handleSealUp}
            onPointerCancel={handleSealUp}
            onClick={() => {
              // Preserved hook for State 2 transition (wired in next step)
              void onRequestMatch;
            }}
            whileTap={{ scale: 0.96 }}
            transition={{ type: "spring", stiffness: 520, damping: 28 }}
            className="inline-flex min-h-[48px] w-full max-w-[264px] items-center justify-center gap-2 rounded-full border border-cream/20 bg-surface/80 px-6 text-[14px] font-medium tracking-[0.01em] text-cream shadow-[0_8px_28px_rgba(2,3,12,0.55)] backdrop-blur-md transition-colors hover:border-gold/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-seal-red shadow-[0_0_8px_rgba(200,36,63,0.85)]"
            />
            <span>Hold the seal to open</span>
          </motion.button>

          <button
            type="button"
            className="text-[12px] font-normal text-cream/55 underline underline-offset-4 transition-colors hover:text-cream/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Reveal without animation
          </button>

          <span className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-cream/35">
            XploR XR · VNRVJIET
          </span>
        </footer>
      </main>
    </div>
  );
}
