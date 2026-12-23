"use client";

import { useEffect, useState } from "react";
import { formatUtcToIstDisplay } from "@/lib/time";

interface IstCountdownProps {
  revealAt: string | null | undefined;
}

interface TimeParts {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  done: boolean;
}

function computeRemaining(targetMs: number): TimeParts {
  const diff = targetMs - Date.now();
  if (diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, done: true };
  }
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  return { days, hours, minutes, seconds, done: false };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function IstCountdown({ revealAt }: IstCountdownProps) {
  const targetMs = revealAt ? new Date(revealAt).getTime() : null;
  const validTarget = targetMs !== null && !Number.isNaN(targetMs);

  const [parts, setParts] = useState<TimeParts | null>(null);

  useEffect(() => {
    if (!validTarget || targetMs === null) {
      setParts(null);
      return;
    }
    setParts(computeRemaining(targetMs));
    const id = window.setInterval(() => {
      setParts(computeRemaining(targetMs));
    }, 1000);
    return () => window.clearInterval(id);
  }, [validTarget, targetMs]);

  if (!validTarget) {
    return (
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold/80">
          Reveal Schedule (IST)
        </span>
        <span className="font-display text-lg text-cream/90">
          Date to be announced
        </span>
      </div>
    );
  }

  if (!parts) {
    return (
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold/80">
          Reveal Schedule (IST)
        </span>
        <span className="font-display text-base text-cream/75">
          {formatUtcToIstDisplay(revealAt)}
        </span>
      </div>
    );
  }

  if (parts.done) {
    return (
      <div className="flex flex-col items-center gap-1 text-center">
        <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
          Reveal Live (IST)
        </span>
        <span className="font-display text-lg font-medium text-cream">
          {formatUtcToIstDisplay(revealAt)}
        </span>
      </div>
    );
  }

  const cells = [
    { label: "Days", value: pad2(parts.days) },
    { label: "Hrs", value: pad2(parts.hours) },
    { label: "Min", value: pad2(parts.minutes) },
    { label: "Sec", value: pad2(parts.seconds) },
  ];

  return (
    <div className="flex flex-col items-center gap-2.5 text-center">
      <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-gold/85">
        Countdown to Reveal · IST
      </span>
      <div className="grid grid-cols-4 gap-2" aria-live="off">
        {cells.map((c) => (
          <div
            key={c.label}
            className="flex min-w-[58px] flex-col items-center rounded-xl border border-cream/12 bg-night/75 px-2.5 py-2"
          >
            <span className="font-display text-xl font-semibold tabular-nums text-cream">
              {c.value}
            </span>
            <span className="text-[9px] uppercase tracking-[0.16em] text-cream/50">
              {c.label}
            </span>
          </div>
        ))}
      </div>
      <span className="text-[11px] text-cream/55">
        {formatUtcToIstDisplay(revealAt)}
      </span>
    </div>
  );
}
