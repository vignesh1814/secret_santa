"use client";

import { useRef, type CSSProperties } from "react";
import css from "./Letter.module.css";

export type LetterPhase =
  | "sealed"
  | "cracking"
  | "opening"
  | "pull"
  | "card_zoom";

const cracks = [
  "0 0,54% 0,46% 26%,54% 42%,46% 51%,0 36%",
  "54% 0,100% 0,100% 40%,76% 44%,67% 37%,46% 51%,54% 42%,46% 26%",
  "100% 40%,100% 100%,70% 100%,64% 73%,46% 51%,67% 37%,76% 44%",
  "70% 100%,26% 100%,37% 78%,29% 64%,46% 51%,64% 73%",
  "26% 100%,0 100%,0 36%,46% 51%,29% 64%,37% 78%",
];

export function ChristmasLetter({
  phase,
  to,
  onSeal,
  onPull,
  pending,
  locked,
  label,
}: {
  phase: LetterPhase;
  to: string;
  locked?: boolean;
  onSeal?: () => void;
  onPull?: () => void;
  pending?: boolean;
  label: string;
}) {
  const start = useRef<number | null>(null);
  const pulled = phase === "pull";
  const sealed = phase === "sealed";
  return (
    <div
      className={css.letter}
      data-letter=""
      data-step={phase}
      data-locked={!!locked}
    >
      <div className={css.liner} />
      <div className={css.lid}>
        <div />
        <div />
      </div>
      <button
        type="button"
        disabled={!pulled}
        aria-hidden={!pulled}
        className={css.paper}
        aria-label="Take out the Christmas card"
        onClick={onPull}
        onPointerDown={(e) => {
          if (!pulled) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = e.clientY;
        }}
        onPointerMove={(e) => {
          if (start.current === null) return;
          const dist = Math.min(115, Math.max(0, start.current - e.clientY));
          e.currentTarget.style.setProperty("--pull", dist + "px");
        }}
        onPointerUp={(e) => {
          if (start.current !== null && start.current - e.clientY > 35)
            onPull?.();
          start.current = null;
          e.currentTarget.style.removeProperty("--pull");
        }}
        onPointerCancel={(e) => {
          start.current = null;
          e.currentTarget.style.removeProperty("--pull");
        }}
      >
        <span className={css.insert}>Secret Santa</span>
      </button>
      <div className={css.folds}>
        <div />
        <div />
        <div />
      </div>
      {to && <> <div className={css.address}>
        <small>To</small>
        <strong>{to}</strong>
      </div>
      <div className={css.sender}>
        <small>From</small>
        <strong>XploR XR</strong>
      </div>
      </>}<div className={css.seal} aria-hidden>
        {(sealed ? [""] : cracks).map((shape, i) => (
          <div
            key={shape}
            className={css.piece}
            style={
              {
                clipPath: shape ? "polygon(" + shape + ")" : undefined,
                "--dx": [-80, 84, 94, -22, -104][i] + "%",
                "--dy": [-115, -85, 55, 130, 41][i] + "%",
                "--spin": (i % 2 ? 1 : -1) * (35 + i * 17) + "deg",
              } as CSSProperties
            }
          >
            <span>
              <img src="/xplor-logo.png" alt="" />
            </span>
          </div>
        ))}
      </div>
      {sealed && !locked && (
        <button
          type="button"
          className={css.touch}
          aria-label={label}
          onClick={onSeal}
        />
      )}
      {!locked && (
        <p className={css.prompt} aria-live="polite">
          {pending
            ? "Opening…"
            : sealed
              ? "Press the seal"
              : pulled
                ? "Pull out the card"
                : ""}
        </p>
      )}
    </div>
  );
}
