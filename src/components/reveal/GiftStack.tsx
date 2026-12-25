"use client";
import { useRef, useState, useEffect, type CSSProperties } from "react";
import css from "./Festivities.module.css";

type Gift = { x: number; width: number };
const first = { x: 24, width: 52 };
export function Parcel({
  box,
  level,
  moving = false,
}: {
  box: Gift;
  level: number;
  moving?: boolean;
}) {
  return (
    <div
      className={css.parcel}
      data-moving={moving}
      style={
        {
          "--paper": ["#9d1528", "#155b42", "#a55d21", "#263969"][level % 4],
          width: box.width + "%",
          left: box.x + "%",
          bottom: 6 + level * 8.8 + (moving ? 7 : 0) + "%",
        } as CSSProperties
      }
    >
      <i />
      <b />
      <span />
    </div>
  );
}

export function GiftStack({ reward }: { reward: React.ReactNode }) {
  const [tower, setTower] = useState<Gift[]>([first]),
    [phase, setPhase] = useState<"ready" | "moving" | "miss" | "done">("ready");
  const [x, setX] = useState(0),
    [perfect, setPerfect] = useState(false);
  const last = tower[tower.length - 1];
  useEffect(() => {
    if (phase !== "moving") return;
    let id = 0,
      start = performance.now();
    const draw = (now: number) => {
      const period = Math.max(760, 1800 - tower.length * 110);
      const t = (now - start) / period;
      setX(((100 - last.width) * (1 - Math.cos(t * Math.PI))) / 2);
      id = requestAnimationFrame(draw);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }, [phase, tower.length, last.width]);
  function drop() {
    if (phase !== "moving") {
      setX(0);
      setPerfect(false);
      setTower([first]);
      setPhase("moving");
      return;
    }
    const aligned = Math.abs(x - last.x) < 3;
    const left = aligned ? last.x : Math.max(last.x, x);
    const width = aligned
      ? last.width
      : Math.min(last.x + last.width, x + last.width) - left;
    if (width < 4) {
      setPhase("miss");
      return;
    }
    setPerfect(aligned);
    setTower([...tower, { x: left, width }]);
    setX(0);
    if (tower.length === 8) setPhase("done");
  }
  return (
    <>
      {phase === "done" && reward}
      <p aria-live="polite">
        {phase === "ready"
          ? "Stack eight gifts. Only the overlap stays."
          : phase === "done"
            ? "Eight gifts stacked!"
            : phase === "miss"
              ? "Tower toppled · " + (tower.length - 1) + " / 8"
              : (perfect ? "Perfect! · " : "") +
                (tower.length - 1) +
                " / 8 gifts"}
      </p>
      <button
        className={css.stack}
        aria-label={phase === "moving" ? "Drop gift" : "Start stacking"}
        onClick={drop}
      >
        {tower.map((box, i) => (
          <Parcel key={i} box={box} level={i} />
        ))}
        {phase === "moving" && (
          <Parcel box={{ x, width: last.width }} level={tower.length} moving />
        )}
      </button>
      <button className={css.gold} onClick={drop}>
        {phase === "moving"
          ? "Drop"
          : phase === "ready"
            ? "Start"
            : "Play again"}
      </button>
    </>
  );
}
