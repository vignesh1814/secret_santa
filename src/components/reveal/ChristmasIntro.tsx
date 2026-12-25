"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useEffect, useRef, useState } from "react";
import "@fontsource/great-vibes/latin-400.css";
import styles from "./ChristmasIntro.module.css";

function StillLogo() {
  return <img className={styles.still} src="/xplor-logo.png" alt="" />;
}

export const Logo = dynamic(
  () => import("./XplorLogo3D").then((m) => m.XplorLogo3D),
  {
    ssr: false,
    loading: StillLogo,
  },
);

// A short gust of filtered noise and the inharmonic resonance of tapped glass.
function glassTap(opening: boolean) {
  try {
    const audio = new AudioContext();
    const t = audio.currentTime;
    const length = opening ? 1.3 : 0.42;
    const noise = audio.createBuffer(
      1,
      Math.floor(audio.sampleRate * length),
      audio.sampleRate,
    );
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const wind = audio.createBufferSource();
    wind.buffer = noise;
    const filter = audio.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(350, t);
    filter.frequency.exponentialRampToValueAtTime(3300, t + length * 0.65);
    const swell = audio.createGain();
    swell.gain.setValueAtTime(0, t);
    swell.gain.linearRampToValueAtTime(
      opening ? 0.068 : 0.015,
      t + length * 0.45,
    );
    swell.gain.linearRampToValueAtTime(0, t + length);
    wind.connect(filter).connect(swell).connect(audio.destination);
    wind.onended = () => void audio.close();
    wind.start();
    for (const frequency of [1360, 2978, 4830]) {
      const mode = audio.createOscillator();
      const gain = audio.createGain();
      mode.frequency.value = frequency;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(56 / frequency, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.00001, t + length * 0.95);
      mode.connect(gain).connect(audio.destination);
      mode.start();
      mode.stop(t + length);
    }
    return audio;
  } catch {
    // Opening remains available without Web Audio.
  }
}

function Snow({ opening }: { opening: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let w = 0,
      h = 0,
      frame = 0,
      originX = 0,
      originY = 0;
    function resize() {
      w = el.clientWidth;
      h = el.clientHeight;
      const css = getComputedStyle(el);
      originX = (w * parseFloat(css.getPropertyValue("--x"))) / 100;
      originY = (h * parseFloat(css.getPropertyValue("--y"))) / 100;
      const ratio = Math.min(devicePixelRatio, 1.5);
      el.width = w * ratio;
      el.height = h * ratio;
      ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    resize();
    const flakes = Array.from(
      { length: opening ? 320 : Math.min(200, Math.round(w / 5 + 45)) },
      () => ({
        x: Math.random(),
        y: Math.random(),
        depth: Math.random() ** 2,
        phase: Math.random() * 6.28,
      }),
    );
    const start = performance.now();
    function draw(now: number) {
      const t = (now - start) / 1000;
      const c = ctx!;
      c.clearRect(0, 0, w, h);
      for (const { x, y, depth, phase } of flakes) {
        const r = 0.6 + depth * 2.1;
        c.globalAlpha = 0.46 + 0.28 * Math.sin(phase + t * 1.5);
        if (opening) {
          const dist =
            (0.04 + y * 0.12 + t ** 3 * (0.12 + depth)) * Math.max(w, h);
          const angle = phase + t * 0.48;
          c.strokeStyle = x > 0.5 ? "#fff0bb" : "#fff";
          c.lineWidth = r;
          c.beginPath();
          for (const f of [1, 1 + t * 0.11]) {
            c.lineTo(
              originX + Math.cos(angle) * dist * f,
              originY + Math.sin(angle) * dist * f,
            );
          }
          c.stroke();
        } else {
          c.fillStyle = "#fff";
          c.beginPath();
          c.arc(
            x * (w + 40) - 20 + 18 * Math.sin(phase + t * 0.5),
            ((y * (h + 16) + t * (13 + depth * 52)) % (h + 16)) - 8,
            r,
            0,
            Math.PI * 2,
          );
          c.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    }
    frame = requestAnimationFrame(draw);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [opening]);
  return <canvas ref={canvas} className={styles.snow} aria-hidden />;
}

export function ChristmasIntro({
  opening,
  reduced,
  onOpen,
  onFinish,
}: {
  opening: boolean;
  reduced: boolean;
  onOpen: () => void;
  onFinish: () => void;
}) {
  const scene = useRef<HTMLElement>(null);

  const sound = useRef<AudioContext | undefined>(undefined);
  const [unsupported, setUnsupported] = useState(false);
  useEffect(() => {
    const context = document.createElement("canvas").getContext("webgl2");
    setUnsupported(!context);
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  }, []);
  useLayoutEffect(() => {
    if (!opening) return;
    const front = scene.current;
    const back = document.querySelector<HTMLElement>("[data-letter]");
    if (!front || !back || reduced || !front.animate) {
      onFinish();
      return;
    }

    const box = back.getBoundingClientRect();
    const x = box.left + box.width / 2 - innerWidth / 2;
    const y = box.top + box.height / 2 - innerHeight / 2;
    const sx = box.width / Math.max(1, innerWidth);
    const sy = box.height / Math.max(1, innerHeight);
    const fit = `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    const center = `perspective(2200px) translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) `;
    const easeOut = "cubic-bezier(.22,.78,.28,1)";
    const timing = { duration: 1450, fill: "both" as const };

    // Prevent GPU compositor slicing/flicker between front & back faces at 90deg.
    const prevFrontBackface = front.style.backfaceVisibility;
    const prevBackBackface = back.style.backfaceVisibility;
    const prevFrontWill = front.style.willChange;
    const prevBackWill = back.style.willChange;
    const prevFrontOrigin = front.style.transformOrigin;
    const prevBackOrigin = back.style.transformOrigin;
    front.style.backfaceVisibility = "hidden";
    back.style.backfaceVisibility = "hidden";
    front.style.willChange = "transform, opacity, filter";
    back.style.willChange = "transform, opacity, filter";
    front.style.transformOrigin = "50% 50%";
    back.style.transformOrigin = "50% 50%";

    // Phase 1 (0 -> 0.42): shrink full village greeting cleanly onto postcard frame.
    // Phase 2 (0.42 -> 0.68): turn postcard edge-on to +90deg, then hide completely
    // BEFORE the cream letter starts swinging in from -90deg (zero slicing!).
    const turn = front.animate(
      [
        {
          transform: "perspective(2200px) translate3d(0, 0, 0) rotateZ(0deg) rotateY(0deg) scale(1, 1)",
          filter: "brightness(1)",
          opacity: 1,
          visibility: "visible",
          offset: 0,
        },
        {
          transform: "perspective(2200px) translate3d(0, 0, 0) rotateZ(0deg) rotateY(0deg) scale(1, 1)",
          filter: "brightness(1)",
          opacity: 1,
          visibility: "visible",
          offset: 0.08,
          easing: easeOut,
        },
        {
          transform: `${center}rotateZ(-3deg) rotateY(0deg) ${fit}`,
          filter: "brightness(0.96)",
          opacity: 1,
          visibility: "visible",
          offset: 0.44,
          easing: "cubic-bezier(.45,0,.78,.38)",
        },
        {
          transform: `${center}rotateZ(-1deg) rotateY(89deg) ${fit}`,
          filter: "brightness(0.68)",
          opacity: 1,
          visibility: "visible",
          offset: 0.675,
        },
        {
          transform: `${center}rotateZ(-1deg) rotateY(90deg) ${fit}`,
          filter: "brightness(0.62)",
          opacity: 0,
          visibility: "hidden",
          offset: 0.68,
        },
        {
          transform: `${center}rotateZ(-1deg) rotateY(90deg) ${fit}`,
          filter: "brightness(0.62)",
          opacity: 0,
          visibility: "hidden",
          offset: 1,
        },
      ],
      timing,
    );

    // Phase 3 (0.68 -> 1.0): reveal cream letter from -90deg with subtle spring settle.
    const reverse = back.animate(
      [
        {
          transform: "perspective(2200px) rotateZ(-1deg) rotateY(-90deg)",
          filter: "brightness(0.72)",
          opacity: 0,
          visibility: "hidden",
          offset: 0,
        },
        {
          transform: "perspective(2200px) rotateZ(-1deg) rotateY(-90deg)",
          filter: "brightness(0.72)",
          opacity: 0,
          visibility: "hidden",
          offset: 0.679,
        },
        {
          transform: "perspective(2200px) rotateZ(-1deg) rotateY(-89deg)",
          filter: "brightness(0.74)",
          opacity: 1,
          visibility: "visible",
          offset: 0.68,
          easing: "cubic-bezier(.16,.84,.28,1)",
        },
        {
          transform: "perspective(2200px) rotateZ(0.6deg) rotateY(3.5deg)",
          filter: "brightness(1)",
          opacity: 1,
          visibility: "visible",
          offset: 0.91,
          easing: "ease-out",
        },
        {
          transform: "perspective(2200px) rotateZ(0deg) rotateY(0deg)",
          filter: "brightness(1)",
          opacity: 1,
          visibility: "visible",
          offset: 1,
        },
      ],
      timing,
    );

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      onFinish();
    };
    reverse.onfinish = done;
    const timeout = window.setTimeout(done, 1650);
    return () => {
      window.clearTimeout(timeout);
      turn.cancel();
      reverse.cancel();
      front.style.backfaceVisibility = prevFrontBackface;
      back.style.backfaceVisibility = prevBackBackface;
      front.style.willChange = prevFrontWill;
      back.style.willChange = prevBackWill;
      front.style.transformOrigin = prevFrontOrigin;
      back.style.transformOrigin = prevBackOrigin;
    };
  }, [opening, reduced, onFinish]);

  return (
    <section ref={scene} className={styles.scene} data-opening={opening}>
      <link rel="license" href="/christmas/credits.txt" />
      <div className={styles.village}>
        <div className={styles.light} />
      </div>
      <h1 className={styles.greeting}>
        <span>Merry</span> Christmas
      </h1>
      <button
        type="button"
        className={styles.medallion}
        aria-label="Open XploR XR Secret Santa"
        disabled={opening}
        onClick={() => {
          if (
            document
              .querySelector("[data-carols]")
              ?.getAttribute("aria-pressed") === "true"
          )
            sound.current = glassTap(true);
          onOpen();
        }}
      >
        <span className={styles.logo} aria-hidden>
          {unsupported ? (
            <StillLogo />
          ) : (
            <Logo
              gilded
              showMedallion
              interactive
              reducedMotion={reduced}
              burstTrigger={Number(opening)}
            />
          )}
        </span>
        <span className={styles.holly} aria-hidden />
      </button>
      {!reduced && <Snow opening={opening} />}
    </section>
  );
}
