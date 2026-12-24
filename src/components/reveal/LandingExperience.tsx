"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BrandFooter, BrandLogo } from "./BrandChrome";
import { MusicToggle } from "./MusicToggle";
import { SnowBackdrop } from "./SnowBackdrop";
import type { HeroMode } from "./LandingScene3D";

function StaticEnvelopeFallback() {
  return (
    <div
      aria-hidden="true"
      className="flex h-full w-full items-center justify-center px-6"
    >
      <div className="studio-envelope-shadow paper-texture relative aspect-[1.5/1] w-full max-w-[390px] overflow-hidden rounded-[5px]">
        <div className="pointer-events-none absolute inset-[5px] rounded-[3px] border border-[#ad8e5d]/30 shadow-[inset_0_1px_2px_rgba(255,255,255,0.65)]" />
        <div
          className="paper-texture absolute inset-0"
          style={{
            clipPath: "polygon(0 0, 52% 52%, 0 100%)",
            filter: "brightness(0.96)",
          }}
        />
        <div
          className="paper-texture absolute inset-0"
          style={{
            clipPath: "polygon(100% 0, 48% 52%, 100% 100%)",
            filter: "brightness(0.91)",
          }}
        />
        <div
          className="paper-texture absolute inset-0"
          style={{
            clipPath: "polygon(0 100%, 50% 45%, 100% 100%)",
            filter: "brightness(0.97)",
          }}
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 390 260"
          className="pointer-events-none absolute inset-0 h-full w-full"
          preserveAspectRatio="none"
        >
          <path
            d="M4 4H386L195 151 4 4ZM4 256 195 151 386 256"
            fill="none"
            stroke="rgba(128,98,58,0.25)"
            strokeWidth="1.2"
          />
          <path
            d="M11 11H379L195 149"
            fill="none"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="1"
          />
        </svg>
        <div
          className="paper-texture absolute inset-x-0 top-0 h-[59%] drop-shadow-[0_5px_7px_rgba(68,46,20,0.22)]"
          style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
        />
        <div className="absolute left-1/2 top-[56%] flex h-[66px] w-[66px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-[3px] border-[#8d1025] bg-[radial-gradient(circle_at_36%_28%,#e8405a,#c8243f_55%,#740d20)] font-display text-lg font-bold italic text-[#ffcfc8] shadow-[0_8px_14px_rgba(48,8,18,0.48),inset_0_2px_3px_rgba(255,255,255,0.35)]">
          <span className="flex h-[48px] w-[48px] items-center justify-center rounded-full border border-[#f5b3b7]/45 shadow-[inset_0_0_0_3px_rgba(80,5,18,0.2)]">
            XR
          </span>
        </div>
        <div className="absolute bottom-3 left-4 text-left font-display text-[10px] tracking-wide text-[#7a6448]/80">
          To
          <strong className="block text-[13px] tracking-tight text-[#5a4730]/90">
            Secret Santa
          </strong>
        </div>
        <div className="absolute bottom-3 right-4 text-right font-display text-[10px] tracking-wide text-[#7a6448]/80">
          From
          <strong className="block text-[13px] tracking-tight text-[#5a4730]/90">
            XploR XR
          </strong>
        </div>
      </div>
    </div>
  );
}

const LandingScene3D = dynamic(
  () => import("./LandingScene3D").then((m) => m.LandingScene3D),
  { ssr: false, loading: () => <StaticEnvelopeFallback /> },
);

const HOLD_MS = 1200;

interface LandingExperienceProps {
  children: React.ReactNode;
}

export function LandingExperience({ children }: LandingExperienceProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const [mode, setMode] = useState<HeroMode>("envelope");
  const [holdProgress, setHoldProgress] = useState(0);
  const [shakeToken, setShakeToken] = useState(0);
  const [webglOk, setWebglOk] = useState(true);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef<number | null>(null);
  const holdingRef = useRef(false);

  useEffect(() => {
    try {
      const canvas = document.createElement("canvas");
      const gl =
        canvas.getContext("webgl2") ||
        canvas.getContext("webgl") ||
        canvas.getContext("experimental-webgl");
      if (!gl) setWebglOk(false);
    } catch {
      setWebglOk(false);
    }
  }, []);

  const stopHold = useCallback(() => {
    holdingRef.current = false;
    startRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHoldProgress(0);
  }, []);

  const triggerOpen = useCallback(() => {
    stopHold();
    if (reducedMotion || !webglOk) {
      setMode("globe");
      return;
    }
    setMode("opening");
  }, [stopHold, reducedMotion, webglOk]);

  const startHold = useCallback(() => {
    if (mode !== "envelope") return;
    holdingRef.current = true;
    startRef.current = performance.now();

    const tick = (now: number) => {
      if (!holdingRef.current || startRef.current === null) return;
      const pct = Math.min(1, (now - startRef.current) / HOLD_MS);
      setHoldProgress(pct);
      if (pct >= 1) {
        triggerOpen();
        return;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [mode, triggerOpen]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const handleEnvelopeOpened = useCallback(() => {
    setMode("globe");
  }, []);

  const handleShake = useCallback(() => {
    setShakeToken((n) => n + 1);
  }, []);

  const handleReturnToEnvelope = useCallback(() => {
    setMode("envelope");
  }, []);

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-night text-cream">
      {/* Warm winter stationery + restrained XploR portal glow */}
      <SnowBackdrop count={webglOk ? 18 : 34} variant="holiday" />

      {/* Quiet brand chrome keeps the invitation as the focal point */}
      <header className="relative z-20 mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-5">
        <BrandLogo size="sm" />
        <MusicToggle />
      </header>

      {/* Editorial Headline */}
      <div className="relative z-20 mx-auto mt-5 max-w-2xl px-4 text-center sm:mt-7">
        <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.34em] text-gold/85 sm:text-xs">
          A little wonder for the holidays
        </p>
        <motion.h1
          initial={reducedMotion ? false : { opacity: 0, y: 14, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{
            type: "spring",
            stiffness: 220,
            damping: 26,
            mass: 1.05,
          }}
          className="font-display text-[1.72rem] font-normal leading-tight tracking-tight text-cream sm:text-[2.7rem]"
        >
          Secret Santa{" "}
          <em className="whitespace-nowrap font-display italic text-gold">
            from XploR XR
          </em>
        </motion.h1>
        <p className="mt-2 text-xs tracking-wide text-cream/70 sm:text-sm">
          A thoughtful surprise, wrapped just for you.
        </p>
      </div>

      {/* Interactive 3D Hero Stage */}
      <div className="relative z-10 mx-auto h-[340px] w-full max-w-5xl sm:h-[430px]">
        {webglOk ? (
          <LandingScene3D
            mode={mode}
            holdProgress={holdProgress}
            shakeToken={shakeToken}
            reducedMotion={reducedMotion}
            onWebGLFail={() => setWebglOk(false)}
            onSealPointerDown={startHold}
            onSealPointerUp={stopHold}
            onEnvelopeOpened={handleEnvelopeOpened}
          />
        ) : (
          <StaticEnvelopeFallback />
        )}
      </div>

      {/* Contextual control pill cleanly below 3D stage (zero overlap) */}
      <div className="relative z-20 mt-2 flex justify-center px-4">
          {mode === "envelope" ? (
            <button
              type="button"
              onPointerDown={startHold}
              onPointerUp={stopHold}
              onPointerLeave={stopHold}
              onPointerCancel={stopHold}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  triggerOpen();
                }
              }}
              aria-label="Press and hold the wax seal for 1.2 seconds to preview the snow globe"
              className="pointer-events-auto relative inline-flex items-center gap-2.5 overflow-hidden rounded-full border border-cream/20 bg-[#0b1130]/80 px-5 py-2.5 text-xs font-medium tracking-wide text-cream shadow-lg backdrop-blur-md transition hover:border-gold/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
            >
              <span
                aria-hidden="true"
                className="inline-block h-2.5 w-2.5 rounded-full bg-seal-red shadow-[0_0_8px_rgba(200,36,63,0.9)]"
              />
              <span>
                {holdProgress > 0
                  ? `Breaking seal… ${Math.round(holdProgress * 100)}%`
                  : "Hold the wax seal to peek inside"}
              </span>
              {holdProgress > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-gold transition-none"
                  style={{ width: `${holdProgress * 100}%` }}
                />
              )}
            </button>
          ) : mode === "globe" ? (
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleShake}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-gold/40 bg-[#2a101c]/82 px-5 py-2.5 text-xs font-medium tracking-wide text-gold shadow-lg backdrop-blur-md transition hover:bg-gold hover:text-night focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Shake Snow Globe
              </button>
              <button
                type="button"
                onClick={handleReturnToEnvelope}
                className="inline-flex min-h-[44px] items-center rounded-full border border-cream/20 bg-[#2a101c]/72 px-4 py-2.5 text-xs font-medium tracking-wide text-cream/85 shadow-lg backdrop-blur-md transition hover:border-gold/50 hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Return to invitation
              </button>
            </div>
          ) : null}
      </div>

      {/* Preserved Auth / Join Glass Panel */}
      <section className="relative z-20 mx-auto mt-4 w-full max-w-md px-4 pb-6">
        <div className="rounded-2xl border border-gold/20 bg-[#2a101c]/78 p-5 shadow-[0_20px_50px_rgba(16,4,12,0.62)] backdrop-blur-xl sm:p-6">
          {children}
        </div>
        <BrandFooter className="mt-5" />
      </section>
    </div>
  );
}
