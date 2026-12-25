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
    const fit =
      "scale(" + box.width / innerWidth + "," + box.height / innerHeight + ")";
    const center = "perspective(1350px) translate(" + x + "px," + y + "px) ";
    const ease = "cubic-bezier(.23,.72,.26,1)";
    const timing = { duration: 1820, fill: "both" as const };
    const turn = front.animate(
      [
        {
          transform:
            "perspective(1350px) translate(0,0) rotateY(0deg) rotateZ(0deg) scale(1,1)",
          offset: 0.14,
          easing: ease,
        },
        {
          transform: center + "rotateY(0deg) rotateZ(-5deg) " + fit,
          offset: 0.49,
          easing: "ease-in",
        },
        {
          transform: center + "rotateY(90deg) rotateZ(-2deg) " + fit,
          offset: 0.72,
        },
        { transform: center + "rotateY(90deg) rotateZ(-2deg) " + fit },
      ],
      timing,
    );
    const reverse = back.animate(
      [
        {
          transform: "perspective(1350px) rotateY(-90deg) rotateZ(-2deg)",
          visibility: "hidden",
        },
        {
          transform: "perspective(1350px) rotateY(-90deg) rotateZ(-2deg)",
          visibility: "hidden",
          offset: 0.719,
        },
        {
          transform: "perspective(1350px) rotateY(-90deg) rotateZ(-2deg)",
          visibility: "visible",
          offset: 0.72,
          easing: ease,
        },
        {
          transform: "perspective(1350px) rotateY(4deg) rotateZ(1deg)",
          visibility: "visible",
          offset: 0.94,
        },
        {
          transform: "perspective(1350px) rotateY(0deg) rotateZ(0deg)",
          visibility: "visible",
        },
      ],
      timing,
    );
    reverse.onfinish = onFinish;
    const timeout = window.setTimeout(onFinish, 2000);
    return () => {
      window.clearTimeout(timeout);
      turn.cancel();
      reverse.cancel();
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
