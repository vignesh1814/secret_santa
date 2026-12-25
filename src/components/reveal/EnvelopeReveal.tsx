"use client";

import { ChristmasLetter } from "./ChristmasLetter";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

export interface RevealedMatchData {
  assignmentVersion: number;
  wasUpdated: boolean;
  giftBought: boolean;
  budgetNote?: string | null;
  match: {
    name: string;
    branchYear: string | null;
    wishlist: string | null;
    photoDataUrl: string | null;
  };
}

interface EnvelopeRevealProps {
  name: string;
  isReturningUser: boolean;
  giftBought: boolean;
  busy: boolean;
  /** Authorized fetch of GET /api/match — ONLY called after the seal is pressed, fallback clicked, or returning reveal. */
  onRequestMatch: () => Promise<RevealedMatchData | null>;
  /** Fires strictly AFTER the match name is visibly rendered in the DOM (calls POST /api/match/seen). */
  onMatchVisible: (assignmentVersion: number) => void;
  /** Executes PATCH /api/me { gift_bought: true } after explicit user confirmation. */
  onConfirmGiftBought: () => Promise<void>;
}

type RevealPhase =
  | "sealed"
  | "cracking"
  | "opening"
  | "pull"
  | "card_zoom"
  | "revealed"
  | "covered";

function makeConfettiPieces(count = 28) {
  const colors = ["#F6C453", "#C8243F", "#FFF6E5", "#1F5C45", "#FFDE90"];
  return Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.2;
    const dist = 75 + ((i * 37) % 100);
    return {
      id: i,
      color: colors[i % colors.length],
      cx: Math.round(Math.cos(angle) * dist),
      cy: Math.round(Math.sin(angle) * dist - 95),
      cr: ((i * 97) % 720) - 360,
      w: i % 3 === 0 ? 10 : 7,
      h: i % 3 === 0 ? 5 : 7,
      dur: 1.7 + ((i * 19) % 10) * 0.08,
    };
  });
}

export function EnvelopeReveal({
  name,
  isReturningUser,
  giftBought,
  busy,
  onRequestMatch,
  onMatchVisible,
  onConfirmGiftBought,
}: EnvelopeRevealProps) {
  const reducedMotion = Boolean(useReducedMotion());

  const [phase, setPhase] = useState<RevealPhase>(
    isReturningUser ? "covered" : "sealed",
  );
  const [matchData, setMatchData] = useState<RevealedMatchData | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingMatch, setLoadingMatch] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [confettiKey, setConfettiKey] = useState<number | null>(null);

  const timersRef = useRef<number[]>([]);
  const playedConfettiVersionsRef = useRef<Set<number>>(new Set());
  const ackedVersionsRef = useRef<Set<number>>(new Set());
  const giftBoughtBtnRef = useRef<HTMLButtonElement | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const modalCancelBtnRef = useRef<HTMLButtonElement | null>(null);

  const confettiPieces = useMemo(() => makeConfettiPieces(28), []);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    const modal = dialog.current;
    if (!showConfirmModal || !modal) return;
    modal.showModal();
    modalCancelBtnRef.current?.focus();
    return () => modal.close();
  }, [showConfirmModal]);

  // AnimatePresence can still be removing the previous card after phase changes.
  const markVisible = useCallback(() => {
    if (phase === "revealed" && matchData) {
      const ver = matchData.assignmentVersion;
      if (!ackedVersionsRef.current.has(ver)) {
        ackedVersionsRef.current.add(ver);
        onMatchVisible(ver);
      }
      if (!reducedMotion && !playedConfettiVersionsRef.current.has(ver)) {
        playedConfettiVersionsRef.current.add(ver);
        setConfettiKey(ver);
        const t = window.setTimeout(() => setConfettiKey(null), 2600);
        timersRef.current.push(t);
      }
    }
  }, [phase, matchData, onMatchVisible, reducedMotion]);

  const observeName = useCallback(
    (element: HTMLHeadingElement | null) => {
      if (!element) return;
      let inView = false;
      let frame = 0;
      const check = () => {
        cancelAnimationFrame(frame);
        if (!inView || document.hidden) return;
        frame = requestAnimationFrame(() => {
          const tag = element.closest("[data-gift-card]");
          if (!tag || !element.isConnected || document.hidden) return;
          if (Number(getComputedStyle(tag).opacity) < 0.95) check();
          else markVisible();
        });
      };
      if (!("IntersectionObserver" in window)) {
        inView = true;
        check();
        return () => cancelAnimationFrame(frame);
      }
      const observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        check();
      });
      observer.observe(element);
      document.addEventListener("visibilitychange", check);
      return () => {
        cancelAnimationFrame(frame);
        observer.disconnect();
        document.removeEventListener("visibilitychange", check);
      };
    },
    [markVisible],
  );

  const executeRevealFromEnvelope = useCallback(
    async (skipAnimation: boolean) => {
      if (loadingMatch) return;
      clearTimers();
      setErrorMsg(null);
      setLoadingMatch(true);

      if (!skipAnimation && !reducedMotion && phase === "sealed") {
        setPhase("cracking");
      }

      const started = performance.now();
      const data = await onRequestMatch();
      setLoadingMatch(false);

      if (!data) {
        setErrorMsg(
          "Could not retrieve your match right now. Please try again.",
        );
        setPhase(isReturningUser ? "covered" : "sealed");
        return;
      }

      setMatchData(data);

      // Direct HTML fallback when skipping animation, reduced motion
      if (skipAnimation || reducedMotion) {
        setPhase("revealed");
        return;
      }

      const pause = Math.max(0, 570 - (performance.now() - started));
      timersRef.current.push(
        window.setTimeout(() => setPhase("opening"), pause),
        window.setTimeout(() => setPhase("pull"), pause + 650),
      );
    },
    [
      clearTimers,
      isReturningUser,
      onRequestMatch,
      phase,
      reducedMotion,

      loadingMatch,
    ],
  );

  const extractCard = () => {
    if (phase !== "pull") return;
    clearTimers();
    setPhase("card_zoom");
    timersRef.current.push(window.setTimeout(() => setPhase("revealed"), 970));
  };

  const handleHide = useCallback(() => {
    setMatchData(null);
    setPhase("covered");
  }, []);

  const effectiveBought = giftBought || Boolean(matchData?.giftBought);

  const showEnvelope = phase !== "revealed";

  return (
    <div className="relative flex w-full flex-col items-center justify-center px-2">
      {/* One-time confetti layer */}
      {confettiKey !== null && (
        <div
          key={confettiKey}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
        >
          {confettiPieces.map((c) => (
            <span
              key={c.id}
              className="confetti-piece rounded-full"
              style={
                {
                  width: `${c.w}px`,
                  height: `${c.h}px`,
                  backgroundColor: c.color,
                  "--cx": `${c.cx}px`,
                  "--cy": `${c.cy}px`,
                  "--cr": `${c.cr}deg`,
                  "--cdur": `${c.dur}s`,
                } as React.CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Scene Overlay Controls */}
      <AnimatePresence mode="wait">
        {showEnvelope && (
          <div
            key="letter"
            className="relative flex w-full flex-col items-center pb-1 pt-4"
            style={{ paddingBottom: phase === "covered" ? "4rem" : undefined }}
          >
            <ChristmasLetter
              phase={phase === "covered" ? "sealed" : phase}
              to={name}
              pending={loadingMatch}
              label="Break the seal and open my match"
              onSeal={() => void executeRevealFromEnvelope(phase === "covered")}
              onPull={extractCard}
            />
            {errorMsg && (
              <p role="alert" className="mt-16 text-center text-cream">
                {errorMsg}
              </p>
            )}
            {!reducedMotion && phase !== "covered" && (
              <button
                type="button"
                className="mt-14 min-h-11 text-sm text-cream/80 underline"
                style={{
                  visibility: phase === "sealed" ? "visible" : "hidden",
                }}
                disabled={loadingMatch || phase !== "sealed"}
                onClick={() => void executeRevealFromEnvelope(true)}
              >
                Reveal without animation
              </button>
            )}
          </div>
        )}

        {phase === "revealed" && matchData && (
          <motion.div
            key="revealed-tag"
            data-gift-card=""
            initial={
              reducedMotion
                ? false
                : { opacity: 0.45, rotateY: -90, scale: 0.87 }
            }
            animate={{ opacity: 1, rotateY: 0, scale: 1 }}
            exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.78, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex w-full flex-col items-center gap-3 text-center"
          >
            <div className="gift-crest" aria-hidden="true" />

            {matchData.assignmentVersion > 1 && (
              <p
                role="note"
                className="rounded-full border border-gold-deep/40 bg-gold/25 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#5d420a]"
              >
                Your match was updated
              </p>
            )}

            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-gold-deep">
              Your gift is for
            </p>

            {matchData.match.photoDataUrl && (
              <img
                src={matchData.match.photoDataUrl}
                alt={`${matchData.match.name}'s avatar`}
                width={80}
                height={80}
                className="h-20 w-20 rounded-full border-2 border-gold/80 object-cover shadow-md"
              />
            )}

            <div className="w-full min-w-0">
              <h2
                ref={observeName}
                className="max-w-full break-words font-display text-[1.95rem] font-semibold leading-tight text-[#1e1710] [overflow-wrap:anywhere] sm:text-[2.1rem]"
              >
                {matchData.match.name}
              </h2>
              {matchData.match.branchYear && (
                <p className="mt-1 break-words text-xs font-medium text-[#6b573d] [overflow-wrap:anywhere]">
                  {matchData.match.branchYear}
                </p>
              )}
            </div>

            {matchData.budgetNote && (
              <p className="text-sm [overflow-wrap:anywhere]">
                Budget · {matchData.budgetNote}
              </p>
            )}
            <div className="gift-wishes w-full rounded-xl border border-[#b8975d]/30 bg-white/60 px-4 py-3 text-left">
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#7a613a]">
                Wishlist
              </p>
              <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere] text-sm leading-relaxed text-[#2c2217]">
                {matchData.match.wishlist?.trim()
                  ? matchData.match.wishlist
                  : "No wishlist added yet."}
              </p>
            </div>

            <div className="mt-1 flex w-full flex-col gap-2.5">
              <button
                ref={giftBoughtBtnRef}
                type="button"
                disabled={busy || effectiveBought}
                onClick={() => setShowConfirmModal(true)}
                className={`min-h-[46px] w-full rounded-xl px-4 py-3 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
                  effectiveBought
                    ? "bg-pine text-cream opacity-95"
                    : "bg-pine text-cream shadow-md hover:bg-[#256f53] disabled:opacity-60"
                }`}
              >
                {effectiveBought
                  ? "Gift marked as bought"
                  : "Mark gift as bought"}
              </button>

              <button
                type="button"
                onClick={handleHide}
                className="min-h-[44px] w-full rounded-xl border border-[#9d835a]/45 bg-transparent px-4 py-2.5 text-sm font-medium text-[#4a3a26] transition hover:bg-[#efe2ca] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Hide match
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {showConfirmModal && (
        <dialog
          ref={dialog}
          onCancel={(e) => {
            e.preventDefault();
            if (!busy) {
              setShowConfirmModal(false);
              requestAnimationFrame(() => giftBoughtBtnRef.current?.focus());
            }
          }}
          aria-labelledby="confirm-gift-title"
          className="m-auto w-[calc(100%-32px)] max-w-xs rounded-2xl bg-transparent backdrop:bg-black/70 backdrop:backdrop-blur-sm"
        >
          <motion.div
            initial={reducedMotion ? false : { scale: 0.94, y: 8 }}
            animate={{ scale: 1, y: 0 }}
            exit={reducedMotion ? undefined : { scale: 0.94, y: 8 }}
            className="w-full max-w-xs rounded-2xl border border-cream/20 bg-surface p-5 text-cream shadow-2xl"
          >
            <h3
              id="confirm-gift-title"
              className="font-display text-xl font-medium text-cream"
            >
              Mark gift as bought?
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-cream/72">
              Your match will be locked, even if the organizer needs to adjust
              the draw.
            </p>
            <div className="mt-5 flex gap-2.5">
              <button
                ref={modalCancelBtnRef}
                type="button"
                disabled={busy}
                onClick={() => {
                  setShowConfirmModal(false);
                  window.requestAnimationFrame(() =>
                    giftBoughtBtnRef.current?.focus(),
                  );
                }}
                className="min-h-[42px] flex-1 rounded-xl border border-cream/20 px-3 py-2.5 text-xs font-medium text-cream/85 transition hover:border-cream/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await onConfirmGiftBought();
                  setShowConfirmModal(false);
                  window.requestAnimationFrame(() =>
                    giftBoughtBtnRef.current?.focus(),
                  );
                }}
                className="min-h-[42px] flex-1 rounded-xl bg-gold px-3 py-2.5 text-xs font-semibold text-night transition hover:bg-[#ffd472] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                {busy ? "Saving…" : "Confirm"}
              </button>
            </div>
          </motion.div>
        </dialog>
      )}
    </div>
  );
}
