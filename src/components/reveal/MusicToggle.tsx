"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Gentle public-domain holiday music-box / celesta synthesizer (pure Web Audio API).
 * Melodies: "Silent Night" (Franz Xaver Gruber, 1818 — Public Domain) and
 * "Jingle Bells" (James Lord Pierpont, 1857 — Public Domain).
 * Zero external MP3 downloads, zero copyright risk, muted by default.
 */
const SILENT_NIGHT: Array<[number, number]> = [
  // [MIDI note (0 = rest), duration in beats]
  [67, 1.5], [69, 0.5], [67, 1], [64, 3],
  [67, 1.5], [69, 0.5], [67, 1], [64, 3],
  [74, 2], [74, 1], [71, 3],
  [72, 2], [72, 1], [67, 3],
  [69, 2], [69, 1], [72, 1.5], [71, 0.5], [69, 1],
  [67, 1.5], [69, 0.5], [67, 1], [64, 3],
];

const JINGLE_BELLS: Array<[number, number]> = [
  [64, 1], [64, 1], [64, 2],
  [64, 1], [64, 1], [64, 2],
  [64, 1], [67, 1], [60, 1.5], [62, 0.5], [64, 4],
  [65, 1], [65, 1], [65, 1.5], [65, 0.5],
  [65, 1], [64, 1], [64, 1], [64, 0.5], [64, 0.5],
  [64, 1], [62, 1], [62, 1], [64, 1], [62, 2], [67, 2],
];

const TRACKS = [
  { name: "Silent Night", bpm: 108, notes: SILENT_NIGHT },
  { name: "Jingle Bells", bpm: 132, notes: JINGLE_BELLS },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function MusicToggle({ className = "" }: { className?: string }) {
  const [playing, setPlaying] = useState(false);
  const [trackIdx, setTrackIdx] = useState(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<number | null>(null);
  const stepRef = useRef(0);
  const playingRef = useRef(false);
  const trackIdxRef = useRef(0);

  const stopAudio = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (ctxRef.current) {
      void ctxRef.current.close().catch(() => {});
      ctxRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopAudio();
    };
  }, [stopAudio]);

  const scheduleNextNote = useCallback(() => {
    if (!playingRef.current || !ctxRef.current) return;
    const ctx = ctxRef.current;
    const track = TRACKS[trackIdxRef.current];
    const [midi, beats] = track.notes[stepRef.current];
    const beatMs = (60 / track.bpm) * 1000;
    const durSec = (beats * beatMs) / 1000;

    if (midi > 0) {
      const now = ctx.currentTime;
      const freq = midiToFreq(midi);

      // Soft warm music-box fundamental + gentle shimmer harmonic
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      osc1.type = "sine";
      osc2.type = "triangle";
      osc1.frequency.setValueAtTime(freq, now);
      osc2.frequency.setValueAtTime(freq * 2, now);

      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.08, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.065, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.25, durSec * 1.15));

      osc1.connect(gain);
      osc2.connect(g2);
      g2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + durSec * 1.25);
      osc2.stop(now + durSec * 1.25);
    }

    stepRef.current += 1;
    if (stepRef.current >= track.notes.length) {
      stepRef.current = 0;
      trackIdxRef.current = (trackIdxRef.current + 1) % TRACKS.length;
      setTrackIdx(trackIdxRef.current);
    }

    timerRef.current = window.setTimeout(scheduleNextNote, beats * beatMs);
  }, []);

  const toggleMusic = useCallback(() => {
    if (playingRef.current) {
      stopAudio();
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    ctxRef.current = ctx;
    playingRef.current = true;
    stepRef.current = 0;
    setPlaying(true);
    scheduleNextNote();
  }, [scheduleNextNote, stopAudio]);

  return (
    <button
      type="button"
      onClick={toggleMusic}
      aria-pressed={playing}
      aria-label={
        playing
          ? `Mute holiday music (${TRACKS[trackIdx].name})`
          : "Play gentle public-domain Christmas music"
      }
      title={playing ? `Playing: ${TRACKS[trackIdx].name}` : "Play holiday music"}
      className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-full border border-cream/18 bg-[#0d1433]/80 px-2.5 text-[11px] font-medium text-cream/80 backdrop-blur-md transition hover:border-gold/50 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-3.5 w-3.5"
      >
        <path d="M11 5 6 9H2v6h4l5 4V5Z" />
        {playing ? (
          <>
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </>
        ) : (
          <path d="m22 9-6 6M16 9l6 6" />
        )}
      </svg>
      <span className="hidden sm:inline">{playing ? "Sound on" : "Sound off"}</span>
    </button>
  );
}
