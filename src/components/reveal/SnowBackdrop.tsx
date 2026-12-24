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

interface Star {
  id: number;
  left: number;
  top: number;
  size: number;
  delay: number;
  dur: number;
  opacity: number;
}

interface BokehOrb {
  id: number;
  left: number;
  top: number;
  size: number;
  color: string;
  opacity: number;
  dur: number;
  delay: number;
}

// Deterministic pseudo-random generator avoids React hydration mismatches
function seeded(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function SnowBackdrop({
  count = 36,
  variant = "midnight",
}: {
  count?: number;
  variant?: "midnight" | "holiday";
}) {
  const flakes = useMemo<Flake[]>(() => {
    return Array.from({ length: count }, (_, i) => {
      const layer = seeded(i, 1);
      const isForeground = layer > 0.78;
      const isMid = layer > 0.36 && !isForeground;
      return {
        id: i,
        left: Math.round(seeded(i, 2) * 1000) / 10,
        size: isForeground
          ? 6 + seeded(i, 3) * 7
          : isMid
            ? 3.2 + seeded(i, 3) * 2.8
            : 1.8 + seeded(i, 3) * 1.6,
        opacity: isForeground
          ? 0.5 + seeded(i, 4) * 0.25
          : isMid
            ? 0.45 + seeded(i, 4) * 0.3
            : 0.26 + seeded(i, 4) * 0.22,
        blur: isForeground ? 2.4 : isMid ? 0.85 : 0.2,
        dur: isForeground
          ? 9 + seeded(i, 5) * 6
          : isMid
            ? 12 + seeded(i, 5) * 7
            : 16 + seeded(i, 5) * 9,
        delay: -seeded(i, 6) * 20,
        drift: (seeded(i, 7) - 0.5) * (isForeground ? 44 : 26),
      };
    });
  }, [count]);

  const stars = useMemo<Star[]>(() => {
    return Array.from({ length: 42 }, (_, i) => ({
      id: i,
      left: Math.round(seeded(i, 11) * 1000) / 10,
      top: Math.round(seeded(i, 12) * 720) / 10,
      size: seeded(i, 13) > 0.84 ? 2.5 : 1.5,
      delay: -seeded(i, 14) * 8,
      dur: 3.2 + seeded(i, 15) * 4.5,
      opacity: 0.25 + seeded(i, 16) * 0.55,
    }));
  }, []);

  // Warm holiday fairy-light / window bokeh orbs softly out of focus in the far background
  const bokehOrbs = useMemo<BokehOrb[]>(() => {
    const palette = [
      "rgba(246, 196, 83, 0.22)",
      "rgba(255, 224, 158, 0.16)",
      "rgba(65, 134, 174, 0.2)",
      "rgba(154, 41, 128, 0.16)",
      "rgba(31, 92, 69, 0.2)",
    ];
    return Array.from({ length: 10 }, (_, i) => ({
      id: i,
      left: Math.round(seeded(i, 21) * 1000) / 10,
      top: 10 + Math.round(seeded(i, 22) * 820) / 10,
      size: 64 + Math.round(seeded(i, 23) * 96),
      color: palette[i % palette.length],
      opacity: 0.55 + seeded(i, 24) * 0.35,
      dur: 9 + seeded(i, 25) * 8,
      delay: -seeded(i, 26) * 10,
    }));
  }, []);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 overflow-hidden ${
        variant === "holiday" ? "holiday-stationery" : "midnight-damask"
      }`}
    >
      {/* Subtle northern aurora ribbon drifting slowly across the upper night sky */}
      <div
        className="aurora-drift absolute -left-[15%] -top-[18%] h-[58vh] w-[130vw] blur-[88px]"
        style={{
          background:
            variant === "holiday"
              ? "linear-gradient(112deg, transparent 8%, rgba(246,196,83,0.1) 28%, rgba(65,134,174,0.18) 50%, rgba(154,41,128,0.18) 68%, rgba(200,36,63,0.12) 82%, transparent 94%)"
              : "linear-gradient(112deg, transparent 8%, rgba(31,92,69,0.22) 28%, rgba(65,134,174,0.28) 50%, rgba(72,56,178,0.2) 68%, rgba(154,41,128,0.16) 82%, transparent 94%)",
        }}
      />

      {/* Warm hearth glow rising softly from behind the lower horizon */}
      <div
        className="absolute inset-x-0 bottom-[-12%] h-[46vh] blur-[90px]"
        style={{
          background:
            variant === "holiday"
              ? "radial-gradient(ellipse 72% 85% at 50% 100%, rgba(246,196,83,0.2) 0%, rgba(200,36,63,0.17) 42%, transparent 74%)"
              : "radial-gradient(ellipse 72% 85% at 50% 100%, rgba(246,196,83,0.14) 0%, rgba(200,36,63,0.08) 42%, transparent 74%)",
        }}
      />

      {/* Soft twinkling winter starfield */}
      {stars.map((s) => (
        <span
          key={s.id}
          className="twinkle-star"
          style={
            {
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: `${s.size}px`,
              height: `${s.size}px`,
              opacity: s.opacity,
              "--tw-dur": `${s.dur}s`,
              "--tw-delay": `${s.delay}s`,
            } as React.CSSProperties
          }
        />
      ))}

      {/* Out-of-focus fairy-light bokeh orbs */}
      {bokehOrbs.map((b) => (
        <span
          key={b.id}
          className="bokeh-orb"
          style={
            {
              left: `${b.left}%`,
              top: `${b.top}%`,
              width: `${b.size}px`,
              height: `${b.size}px`,
              background: `radial-gradient(circle, ${b.color} 0%, transparent 72%)`,
              opacity: b.opacity,
              "--bk-dur": `${b.dur}s`,
              "--bk-delay": `${b.delay}s`,
            } as React.CSSProperties
          }
        />
      ))}

      {/* Primary portal glow orb extracted from public/xplor-logo.png */}
      <div
        className="portal-glow-orb absolute left-1/2 top-[30%] h-[440px] w-[440px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[112px]"
        style={{
          background:
            variant === "holiday"
              ? "radial-gradient(circle, rgba(246,196,83,0.12) 0%, rgba(200,36,63,0.2) 38%, rgba(65,134,174,0.2) 62%, transparent 78%)"
              : "radial-gradient(circle, rgba(65,134,174,0.34) 0%, rgba(72,56,178,0.18) 45%, transparent 74%)",
        }}
      />

      {/* Soft silhouette pine horizon ridge anchored cleanly to bottom edge */}
      <svg
        viewBox="0 0 1440 160"
        preserveAspectRatio="xMidYMax slice"
        className="absolute inset-x-0 bottom-0 h-[120px] w-full opacity-[0.22]"
      >
        <path
          d="M0,160 L0,118 L28,88 L46,112 L72,62 L98,112 L120,92 L152,126 L210,122 Q320,104 450,124 L478,94 L500,116 L524,78 L548,118 Q720,98 920,122 L944,90 L968,114 L992,66 L1018,114 L1042,96 L1076,126 Q1240,106 1350,124 L1378,84 L1404,112 L1440,86 L1440,160 Z"
          fill="#0b1530"
        />
      </svg>

      {/* Depth-of-field falling snow */}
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
