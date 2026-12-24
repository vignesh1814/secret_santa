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
    <div className="flex h-full w-full items-center justify-center px-6">
      <div className="studio-envelope-shadow paper-texture relative aspect-[1.56/1] w-full max-w-[320px] rounded-[4px]">
        <div
          className="absolute inset-x-0 top-0 h-[56%] bg-gradient-to-b from-[#fffaf0] to-[#e9dac0]"
          style={{ clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
        />
        <div className="absolute left-1/2 top-[52%] flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-seal-red font-display text-lg font-bold italic text-[#ffcfc8] shadow-lg">
          XR
        </div>
        <div className="absolute bottom-3 left-4 font-display text-xs text-[#6f5a3e]">
          To <strong className="block text-sm">Secret Santa</strong>
        </div>
        <div className="absolute bottom-3 right-4 text-right font-display text-xs text-[#6f5a3e]">
          From <strong className="block text-sm">XploR XR</strong>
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

  return (
    <div className="relative min-h-[100dvh] w-full overflow-x-hidden bg-night text-cream">
      {/* Atmospheric midnight damask + logo-extracted portal glow */}
      <SnowBackdrop count={webglOk ? 18 : 34} />

      {/* Top Brand Header + Audio Toggle + 3D View Switcher */}
      <header className="relative z-20 mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-4 pt-4 sm:px-6 sm:pt-5">
        <BrandLogo size="sm" />
        <div className="flex items-center gap-2">
          <MusicToggle />
          <div
            className="inline-flex items-center rounded-full border border-cream/15 bg-[#0d1433]/75 p-1 backdrop-blur-md"
            role="group"
            aria-label="3D preview mode"
          >
            <button
              type="button"
              onClick={() => setMode("envelope")}
              className={`min-h-[32px] rounded-full px-3 py-1 text-[11px] font-medium tracking-wide transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                mode !== "globe"
                  ? "bg-cream text-night shadow-sm"
                  : "text-cream/75 hover:text-cream"
              }`}
            >
              Envelope
            </button>
            <button
              type="button"
              onClick={() => setMode("globe")}
              className={`min-h-[32px] rounded-full px-3 py-1 text-[11px] font-medium tracking-wide transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                mode === "globe"
                  ? "bg-cream text-night shadow-sm"
                  : "text-cream/75 hover:text-cream"
              }`}
            >
              Globe
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Headline */}
      <div className="relative z-20 mx-auto mt-3 max-w-2xl px-4 text-center sm:mt-4">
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
                className="inline-flex items-center gap-2 rounded-full border border-gold/40 bg-[#0b1130]/82 px-5 py-2.5 text-xs font-medium tracking-wide text-gold shadow-lg backdrop-blur-md transition hover:bg-gold hover:text-night focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Shake Snow Globe
              </button>
            </div>
          ) : null}
      </div>

      {/* Preserved Auth / Join Glass Panel */}
      <section className="relative z-20 mx-auto mt-4 w-full max-w-md px-4 pb-6">
        <div className="rounded-2xl border border-cream/14 bg-[#0d1433]/78 p-5 shadow-[0_20px_50px_rgba(2,4,16,0.65)] backdrop-blur-xl sm:p-6">
          {children}
        </div>
        <BrandFooter className="mt-5" />
      </section>
    </div>
  );
}
