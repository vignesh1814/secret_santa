"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Gentle public-domain holiday music-box / celesta synthesizer (pure Web Audio API).
 * Melodies: "Silent Night" (Franz Xaver Gruber, 1818 — Public Domain) and
 * "Jingle Bells" (James Lord Pierpont, 1857 — Public Domain).
 * Zero external MP3 downloads, zero copyright risk, starts on the first user gesture.
 */
const SILENT_NIGHT: Array<[number, number]> = [
  // [MIDI note (0 = rest), duration in beats]
  [67, 1.5],
  [69, 0.5],
  [67, 1],
  [64, 3],
  [67, 1.5],
  [69, 0.5],
  [67, 1],
  [64, 3],
  [74, 2],
  [74, 1],
  [71, 3],
  [72, 2],
  [72, 1],
  [67, 3],
  [69, 2],
  [69, 1],
  [72, 1.5],
  [71, 0.5],
  [69, 1],
  [67, 1.5],
  [69, 0.5],
  [67, 1],
  [64, 3],
];

const JINGLE_BELLS: Array<[number, number]> = [
  [64, 1],
  [64, 1],
  [64, 2],
  [64, 1],
  [64, 1],
  [64, 2],
  [64, 1],
  [67, 1],
  [60, 1.5],
  [62, 0.5],
  [64, 4],
  [65, 1],
  [65, 1],
  [65, 1.5],
  [65, 0.5],
  [65, 1],
  [64, 1],
  [64, 1],
  [64, 0.5],
  [64, 0.5],
  [64, 1],
  [62, 1],
  [62, 1],
  [64, 1],
  [62, 2],
  [67, 2],
];

const TRACKS = [
  { name: "Silent Night", bpm: 108, notes: SILENT_NIGHT },
  { name: "Jingle Bells", bpm: 132, notes: JINGLE_BELLS },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// A single stereo room for the music box. The dry attack stays centered.
function createRoom(ctx: AudioContext) {
  const input = ctx.createGain(),
    compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.ratio.value = 3;
  input.connect(compressor).connect(ctx.destination);
  const reverb = ctx.createConvolver(),
    wet = ctx.createGain();
  const impulse = ctx.createBuffer(
    2,
    Math.floor(ctx.sampleRate * 2.3),
    ctx.sampleRate,
  );
  for (let ch = 0; ch < 2; ch++) {
    const samples = impulse.getChannelData(ch);
    for (let i = 0; i < samples.length; i++) {
      const t = i / ctx.sampleRate;
      samples[i] = t < 0.026 ? 0 : (Math.random() * 2 - 1) * Math.exp(-3.2 * t);
    }
  }
  reverb.buffer = impulse;
  wet.gain.value = 0.28;
  input.connect(reverb).connect(wet).connect(compressor);
  return input;
}

function playChime(
  ctx: AudioContext,
  output: GainNode,
  time: number,
  freq: number,
  duration: number,
  bright: boolean,
) {
  // Layer the existing melody in octaves, with a soft bowed attack below
  // the struck bell and slightly detuned upper partials.
  const voices = [
    [1, 0.114, 0.009, 1.55, 0, 0],
    [2, bright ? 0.049 : 0.028, 0.004, 0.76, -0.34, 4],
    [3, 0.015, 0.003, 0.46, 0.4, -3],
    [4.012, 0.009, 0.003, 0.31, 0.22, 0],
    [0.5, 0.042, 0.12, 1.27, -0.27, -5],
    [0.5, 0.041, 0.15, 1.34, 0.27, 5],
  ];
  for (const [ratio, level, rise, tail, pan, detune] of voices) {
    const osc = ctx.createOscillator(),
      env = ctx.createGain(),
      stereo = ctx.createStereoPanner();
    osc.type = ratio === 0.5 ? "triangle" : "sine";
    osc.frequency.value = freq * ratio;
    osc.detune.value = detune;
    stereo.pan.value = pan;
    const end = time + tail + duration * 0.65;
    env.gain.setValueAtTime(0.00001, time);
    env.gain.linearRampToValueAtTime(level, time + rise);
    env.gain.exponentialRampToValueAtTime(0.00002, end);
    osc.connect(env).connect(stereo).connect(output);
    osc.start(time);
    osc.stop(end + 0.01);
  }
}

export function MusicToggle({ className = "" }: { className?: string }) {
  const [playing, setPlaying] = useState(false);
  const [trackIdx, setTrackIdx] = useState(0);
  const ctxRef = useRef<AudioContext | null>(null);
  const room = useRef<GainNode | null>(null);
  const nextBeat = useRef(0);
  const timerRef = useRef<number | null>(null);
  const stepRef = useRef(0);
  const playingRef = useRef(false);
  const trackIdxRef = useRef(0);

  const mutedRef = useRef(false);
  const stopAudio = useCallback(() => {
    room.current = null;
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

    if (ctx.state !== "running") {
      timerRef.current = window.setTimeout(scheduleNextNote, 100);
      return;
    }
    const when = Math.max(ctx.currentTime + 0.005, nextBeat.current);
    if (midi > 0 && room.current)
      playChime(
        ctx,
        room.current,
        when,
        midiToFreq(midi),
        durSec,
        trackIdxRef.current === 1,
      );
    nextBeat.current = when + durSec;
    stepRef.current += 1;
    if (stepRef.current >= track.notes.length) {
      stepRef.current = 0;
      trackIdxRef.current = (trackIdxRef.current + 1) % TRACKS.length;
      setTrackIdx(trackIdxRef.current);
    }

    timerRef.current = window.setTimeout(
      scheduleNextNote,
      Math.max(0, (nextBeat.current - ctx.currentTime - 0.1) * 1000),
    );
  }, []);

  const start = useCallback(() => {
    if (playingRef.current) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    ctxRef.current = ctx;
    nextBeat.current = 0;
    room.current = createRoom(ctx);
    playingRef.current = true;
    stepRef.current = 0;
    const sync = () => {
      if (ctxRef.current !== ctx) return;
      setPlaying(ctx.state === "running");
    };
    ctx.onstatechange = sync;
    sync();
    void ctx.resume().then(sync).catch(stopAudio);
    scheduleNextNote();
  }, [scheduleNextNote, stopAudio]);

  useEffect(() => {
    function unlock(event: Event) {
      if (
        event.target instanceof Element &&
        event.target.closest("[data-carols]")
      )
        return;
      if (event instanceof KeyboardEvent && !["Enter", " "].includes(event.key))
        return;
      if (mutedRef.current) return;
      try {
        if (localStorage.getItem("xr-glass-muted") === "1") return;
      } catch {}
      if (ctxRef.current?.state === "suspended")
        void ctxRef.current.resume().catch(stopAudio);
      else start();
    }
    document.addEventListener("click", unlock, true);
    document.addEventListener("keydown", unlock, true);
    return () => {
      document.removeEventListener("click", unlock, true);
      document.removeEventListener("keydown", unlock, true);
    };
  }, [start, stopAudio]);
  const toggleMusic = () => {
    mutedRef.current = playing;
    try {
      localStorage.setItem("xr-glass-muted", playing ? "1" : "0");
    } catch {}
    if (playing) stopAudio();
    else if (ctxRef.current) void ctxRef.current.resume().catch(stopAudio);
    else start();
  };

  return (
    <button
      type="button"
      data-carols=""
      onClick={toggleMusic}
      aria-pressed={playing}
      aria-label={
        playing
          ? `Mute holiday music (${TRACKS[trackIdx].name})`
          : "Play Christmas music"
      }
      title={
        playing ? `Playing: ${TRACKS[trackIdx].name}` : "Play holiday music"
      }
      className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center gap-1.5 rounded-full border border-cream/18 bg-[#0d1433]/80 px-2.5 text-[11px] font-medium text-cream/80 backdrop-blur-md transition hover:border-gold/50 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${className}`}
    >
      <span className="music-label">{playing ? "Music on" : "Music off"}</span>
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
      <span className="hidden sm:inline">
        {playing ? "Sound on" : "Sound off"}
      </span>
    </button>
  );
}
