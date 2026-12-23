"use client";

import { useMemo } from "react";

interface Flake {
  id: number;
  left: number;
  size: number;
  opacity: number;
  blur: number;
  dur: number;
  delay: number;
  drift: number;
}

// Deterministic pseudo-random generator avoids React hydration mismatches
function seeded(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function SnowBackdrop({ count = 34 }: { count?: number }) {
  const flakes = useMemo<Flake[]>(() => {
    return Array.from({ length: count }, (_, i) => {
      const layer = seeded(i, 1);
      const isForeground = layer > 0.78;
      const isMid = layer > 0.38 && !isForeground;
      return {
        id: i,
        left: Math.round(seeded(i, 2) * 1000) / 10,
        size: isForeground
          ? 6 + seeded(i, 3) * 6
          : isMid
            ? 3.2 + seeded(i, 3) * 2.8
            : 1.8 + seeded(i, 3) * 1.6,
        opacity: isForeground
          ? 0.55 + seeded(i, 4) * 0.25
          : isMid
            ? 0.45 + seeded(i, 4) * 0.3
            : 0.28 + seeded(i, 4) * 0.22,
        blur: isForeground ? 2.2 : isMid ? 0.9 : 0.2,
        dur: isForeground
          ? 9 + seeded(i, 5) * 6
          : isMid
            ? 12 + seeded(i, 5) * 7
            : 16 + seeded(i, 5) * 9,
        delay: -seeded(i, 6) * 20,
        drift: (seeded(i, 7) - 0.5) * (isForeground ? 42 : 24),
      };
    });
  }, [count]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden midnight-damask"
    >
      {/* Portal glow orbs extracted from public/xplor-logo.png */}
      <div
        className="portal-glow-orb absolute left-1/2 top-[28%] h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[110px]"
        style={{
          background:
            "radial-gradient(circle, rgba(65,134,174,0.34) 0%, rgba(72,56,178,0.18) 45%, transparent 74%)",
        }}
      />
      <div
        className="portal-glow-orb absolute right-[-12%] top-[10%] h-[320px] w-[320px] rounded-full blur-[100px]"
        style={{
          background:
            "radial-gradient(circle, rgba(154,41,128,0.22) 0%, transparent 70%)",
          animationDelay: "-3.5s",
        }}
      />

      {/* Bokeh falling snow */}
      {flakes.map((f) => (
        <span
          key={f.id}
          className="snowflake"
          style={
            {
              left: `${f.left}%`,
              width: `${f.size}px`,
              height: `${f.size}px`,
              opacity: f.opacity,
              filter: `blur(${f.blur}px)`,
              "--snow-dur": `${f.dur}s`,
              "--snow-delay": `${f.delay}s`,
              "--snow-drift": `${f.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
