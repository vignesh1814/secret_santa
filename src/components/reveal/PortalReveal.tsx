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
 *   Middle 60%: Hero object (~88% width on 390px, 440px centered stage on desktop)
 *   Bottom 20%: Thumb-reach primary action + quiet secondary link + micro-footer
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

  // Hesitation instruction appears ONLY after 2 seconds of idle from first paint
  useEffect(() => {
    if (isReturningUser) return;
    let timerId: number | undefined;
    const rafId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        setShowHint(true);
      }, 2000);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      if (timerId !== undefined) window.clearTimeout(timerId);
    };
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
      {/* Full-bleed atmospheric backdrop (fills desktop margins seamlessly) */}
      <SnowBackdrop count={28} />

      {/* Warm single-direction studio light washing softly from upper-left */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            "radial-gradient(ellipse 100% 70% at 28% 14%, rgba(255, 224, 172, 0.13) 0%, rgba(65, 134, 174, 0.09) 42%, rgba(7, 11, 36, 0) 76%)",
        }}
      />

      {/* Centered 440px stage on desktop, full width on mobile — 3-zone grid */}
      <div className="relative z-10 grid h-[100dvh] w-full max-w-[440px] grid-rows-[20%_60%_20%] px-6 pt-[max(24px,env(safe-area-inset-top))] pb-[max(20px,env(safe-area-inset-bottom))]">
        {/* ZONE 1: TITLE (TOP 20%) */}
        <header className="flex flex-col items-center justify-end gap-3 pb-4 text-center">
          {!logoFailed ? (
            <img
              src="/xplor-logo.png"
              alt="XploR XR"
              className="h-9 w-9 object-contain select-none drop-shadow-[0_0_14px_rgba(65,134,174,0.35)]"
              draggable={false}
              onError={() => setLogoFailed(true)}
            />
          ) : (
            <span className="font-sans text-[11px] font-medium uppercase tracking-[0.22em] text-cream/70">
              XploR XR
            </span>
          )}

          <h1 className="font-display text-[1.8rem] font-normal leading-[1.15] tracking-[-0.02em] text-cream">
            Secret Santa{" "}
            <em className="font-display italic text-gold">for you</em>
          </h1>
        </header>

        {/* ZONE 2: HERO OBJECT (MIDDLE 60%) */}
        <section
          aria-label="Sealed Secret Santa envelope"
          className="flex flex-col items-center justify-center gap-4"
        >
          {/* Breathing envelope wrapper — fills 100% of inner width (~88% of 390px) */}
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
                    duration: 5.8,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }
            }
            className="w-full"
          >
            {/* Heavy 400gsm warm ivory cotton envelope (single upper-left key light) */}
            <div
              className="relative grid aspect-[1.52/1] w-full place-items-center overflow-hidden rounded-[4px]"
              style={{
                backgroundColor: "#efe4d0",
                backgroundImage: [
                  "linear-gradient(150deg, #f8f1e4 0%, #efe4d0 48%, #e2d1b4 100%)",
                  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 240 240' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='p'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23p)' opacity='0.09'/%3E%3C/svg%3E\")",
                ].join(", "),
                boxShadow:
                  "22px 42px 64px -10px rgba(2, 3, 12, 0.86), 8px 16px 26px -6px rgba(2, 3, 12, 0.62), inset 0 1px 0 rgba(255, 252, 244, 0.82), inset 1px 0 0 rgba(255, 250, 240, 0.55), inset -1px -2px 5px rgba(118, 86, 44, 0.28)",
              }}
            >
              {/* Layered folded flaps & soft ambient-occlusion shadows */}
              <svg
                aria-hidden="true"
                viewBox="0 0 360 237"
                className="pointer-events-none col-start-1 row-start-1 h-full w-full"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="leftFlapShade" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="rgba(255,250,240,0.28)" />
                    <stop offset="100%" stopColor="rgba(202,180,144,0.26)" />
                  </linearGradient>
                  <linearGradient id="rightFlapShade" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="rgba(210,190,156,0.2)" />
                    <stop offset="100%" stopColor="rgba(154,122,78,0.28)" />
                  </linearGradient>
                  <linearGradient id="bottomFlapShade" x1="50%" y1="0%" x2="50%" y2="100%">
                    <stop offset="0%" stopColor="rgba(255,250,238,0.28)" />
                    <stop offset="100%" stopColor="rgba(170,138,94,0.26)" />
                  </linearGradient>
                  <linearGradient id="topFlapBody" x1="18%" y1="0%" x2="82%" y2="100%">
                    <stop offset="0%" stopColor="#faf3e6" />
                    <stop offset="52%" stopColor="#f0e5d1" />
                    <stop offset="100%" stopColor="#e2d2b6" />
                  </linearGradient>
                  <filter id="flapCastShadow" x="-12%" y="-12%" width="124%" height="148%">
                    <feDropShadow
                      dx="1.5"
                      dy="5.5"
                      stdDeviation="4.8"
                      floodColor="#513819"
                      floodOpacity="0.28"
                    />
                  </filter>
                </defs>

                {/* Left, right, bottom pocket flaps */}
                <polygon points="0,0 184,122 0,237" fill="url(#leftFlapShade)" />
                <polygon points="360,0 176,122 360,237" fill="url(#rightFlapShade)" />
                <polygon points="0,237 180,108 360,237" fill="url(#bottomFlapShade)" />

                {/* Soft diagonal pocket fold creases */}
                <path
                  d="M0,237 L180,108 L360,237"
                  fill="none"
                  stroke="rgba(108,78,42,0.24)"
                  strokeWidth="1.2"
                />
                <path
                  d="M1,237 L180,109.5 L359,237"
                  fill="none"
                  stroke="rgba(255,251,242,0.62)"
                  strokeWidth="0.85"
                />

                {/* Top triangular flap with soft directional cast shadow */}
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
                  stroke="rgba(138,108,64,0.3)"
                  strokeWidth="1.1"
                />
                <path
                  d="M16.5,2 L174.5,119.5 Q180,123.5 185.5,119.5 L343.5,2"
                  fill="none"
                  stroke="rgba(255,251,242,0.72)"
                  strokeWidth="0.85"
                />
              </svg>

              {/* Corner debossed letterpress addressing — anchored via flex inside grid cell */}
              <div className="pointer-events-none col-start-1 row-start-1 flex h-full w-full items-end justify-between px-4 pb-3 select-none">
                <div className="text-left leading-tight">
                  <span className="block font-display text-[10px] text-[#745e42]/65">
                    To
                  </span>
                  <span className="font-display text-[12px] font-semibold tracking-[-0.01em] text-[#56432d]/82">
                    Secret Santa
                  </span>
                </div>
                <div className="text-right leading-tight">
                  <span className="block font-display text-[10px] text-[#745e42]/65">
                    From
                  </span>
                  <span className="font-display text-[12px] font-semibold tracking-[-0.01em] text-[#56432d]/82">
                    XploR XR
                  </span>
                </div>
              </div>

              {/* Center monochrome sculpted beeswax seal (no cartoon white text!) */}
              <motion.button
                type="button"
                aria-label="Press and hold the wax seal to open your Secret Santa envelope"
                onPointerDown={handleSealDown}
                onPointerUp={handleSealUp}
                onPointerLeave={handleSealUp}
                onPointerCancel={handleSealUp}
                animate={sealPressed ? { scale: 0.92 } : { scale: 1 }}
                transition={{ type: "spring", stiffness: 600, damping: 26, mass: 0.5 }}
                className="col-start-1 row-start-1 mt-[6%] flex h-[92px] w-[92px] cursor-pointer touch-none select-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold"
                style={{
                  filter: sealPressed
                    ? "drop-shadow(1px 3px 6px rgba(42, 6, 12, 0.62)) drop-shadow(0 0 18px rgba(246, 196, 83, 0.35))"
                    : "drop-shadow(4px 9px 11px rgba(42, 6, 12, 0.56))",
                }}
              >
                <svg viewBox="0 0 128 128" className="h-full w-full" aria-hidden="true">
                  <defs>
                    {/* Rich real-wax crimson gradients */}
                    <radialGradient id="s1WaxBody" cx="35%" cy="29%" r="68%">
                      <stop offset="0%" stopColor="#df3550" />
                      <stop offset="38%" stopColor="#bf1f39" />
                      <stop offset="72%" stopColor="#8f1125" />
                      <stop offset="92%" stopColor="#a91a32" />
                      <stop offset="100%" stopColor="#580714" />
                    </radialGradient>
                    <radialGradient id="s1WaxValley" cx="42%" cy="36%" r="64%">
                      <stop offset="0%" stopColor="#941226" />
                      <stop offset="68%" stopColor="#b91d36" />
                      <stop offset="100%" stopColor="#690a1a" />
                    </radialGradient>
                    <radialGradient id="s1WaxRimGlow" cx="30%" cy="22%" r="48%">
                      <stop offset="0%" stopColor="rgba(255,214,210,0.44)" />
                      <stop offset="48%" stopColor="rgba(255,190,192,0.12)" />
                      <stop offset="100%" stopColor="rgba(255,190,192,0)" />
                    </radialGradient>
                    {/* Subtle organic surface grain so wax never looks like flat plastic */}
                    <filter id="waxGrain" x="-5%" y="-5%" width="110%" height="110%">
                      <feTurbulence
                        type="fractalNoise"
                        baseFrequency="0.14"
                        numOctaves="2"
                        seed="7"
                        result="noise"
                      />
                      <feColorMatrix
                        type="matrix"
                        values="0 0 0 0 0.25  0 0 0 0 0.02  0 0 0 0 0.05  0 0 0 0.14 0"
                        in="noise"
                        result="tinted"
                      />
                      <feComposite in="tinted" in2="SourceGraphic" operator="atop" />
                    </filter>
                  </defs>

                  <g filter="url(#waxGrain)">
                    {/* Organic hand-poured melted wax silhouette with natural uneven lobes */}
                    <path
                      d="M64 7 C77 5, 86 12, 95 16 C105 21, 114 31, 116 42 C119 52, 121 63, 116 74 C112 85, 108 98, 97 106 C87 114, 75 121, 61 119 C48 121, 35 113, 25 104 C15 95, 8 81, 9 67 C6 54, 11 40, 18 29 C25 18, 36 13, 47 9 C53 7, 59 8, 64 7 Z"
                      fill="url(#s1WaxBody)"
                    />

                    {/* Thick soft melted wax sheen on upper-left rolled rim */}
                    <path
                      d="M22 36 C28 19, 52 9, 77 14 C64 21, 41 25, 29 48 C24 44, 21 41, 22 36 Z"
                      fill="url(#s1WaxRimGlow)"
                    />

                    {/* Outer pillowy ridge ring */}
                    <circle
                      cx="64"
                      cy="63"
                      r="41.5"
                      fill="none"
                      stroke="rgba(255,196,198,0.22)"
                      strokeWidth="4.5"
                    />
                    <circle
                      cx="64"
                      cy="63"
                      r="39"
                      fill="none"
                      stroke="rgba(68,4,15,0.52)"
                      strokeWidth="2.2"
                    />

                    {/* Recessed circular stamp basin */}
                    <circle
                      cx="64"
                      cy="63"
                      r="36.5"
                      fill="url(#s1WaxValley)"
                    />

                    {/* Fine inner debossed seal ring */}
                    <circle
                      cx="64"
                      cy="63"
                      r="31"
                      fill="none"
                      stroke="rgba(68,4,15,0.4)"
                      strokeWidth="1.4"
                    />
                    <circle
                      cx="63.3"
                      cy="62.3"
                      r="31"
                      fill="none"
                      stroke="rgba(255,180,185,0.18)"
                      strokeWidth="1.1"
                    />

                    {/* True monochrome wax-relief XR monogram (NO bright white ink!) */}
                    {/* Cast shadow side (bottom-right) */}
                    <text
                      x="65.2"
                      y="73.2"
                      textAnchor="middle"
                      fontFamily="Georgia, serif"
                      fontStyle="italic"
                      fontWeight="700"
                      fontSize="31"
                      fill="rgba(54, 4, 12, 0.72)"
                    >
                      XR
                    </text>
                    {/* Lit bevel edge (top-left) */}
                    <text
                      x="62.8"
                      y="70.8"
                      textAnchor="middle"
                      fontFamily="Georgia, serif"
                      fontStyle="italic"
                      fontWeight="700"
                      fontSize="31"
                      fill="rgba(252, 168, 178, 0.48)"
                    >
                      XR
                    </text>
                    {/* Main embossed crimson wax face */}
                    <text
                      x="64"
                      y="72"
                      textAnchor="middle"
                      fontFamily="Georgia, serif"
                      fontStyle="italic"
                      fontWeight="700"
                      fontSize="31"
                      fill="#bc1e37"
                    >
                      XR
                    </text>

                    {/* Tiny subtle specular gleam along top-left rim */}
                    <path
                      d="M36 27 Q52 17 70 20"
                      fill="none"
                      stroke="rgba(255,228,224,0.42)"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                  </g>
                </svg>
              </motion.button>
            </div>
          </motion.div>

          {/* Hesitation instruction: hidden strictly until 2s idle, sits beside the envelope */}
          <motion.p
            aria-live="polite"
            data-testid="hesitation-hint"
            initial={{ opacity: 0, y: 6 }}
            animate={{
              opacity: showHint ? 1 : 0,
              y: showHint ? 0 : 6,
            }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="flex min-h-[20px] items-center justify-center gap-2 text-center text-[13px] font-medium tracking-[0.01em] text-cream/76"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-gold/80"
            />
            <span>Hold the wax seal for 1.2s</span>
          </motion.p>
        </section>

        {/* ZONE 3: ACTION (BOTTOM 20%, THUMB REACH, GENEROUS 8PX RHYTHM) */}
        <footer className="flex flex-col items-center justify-start gap-4 pt-2 text-center">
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
            className="inline-flex min-h-[48px] w-full max-w-[264px] items-center justify-center gap-2.5 rounded-full border border-cream/22 bg-surface/85 px-6 text-[14px] font-medium tracking-[0.01em] text-cream shadow-[0_10px_30px_rgba(2,3,12,0.58)] backdrop-blur-md transition-colors hover:border-gold/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 rounded-full bg-seal-red shadow-[0_0_8px_rgba(200,36,63,0.88)]"
            />
            <span>Break the seal</span>
          </motion.button>

          <button
            type="button"
            className="text-[12px] font-normal text-cream/55 underline underline-offset-4 transition-colors hover:text-cream/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Reveal without animation
          </button>

          <span className="mt-auto text-[10px] font-medium uppercase tracking-[0.22em] text-cream/32">
            XploR XR · VNRVJIET
          </span>
        </footer>
      </div>
    </div>
  );
}
