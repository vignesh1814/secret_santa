"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { storyImage } from "@/lib/wrapped-passport";
import { GiftStack, Parcel } from "./GiftStack";
import css from "./Festivities.module.css";

function WindowFrame({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={css.window}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className={css.inner}>
        <button className={css.close} aria-label="Close" onClick={close}>
          ×
        </button>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  );
}

export function StoryButton({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        data-ornament="story"
        className={css.trigger}
        onClick={() => setOpen(true)}
      >
        Story card
      </button>
      {open && (
        <WindowFrame title="My Christmas story" close={() => setOpen(false)}>
          <Story name={name} />
        </WindowFrame>
      )}
    </>
  );
}

function Story({ name }: { name: string }) {
  const [night, setNight] = useState(false),
    [file, setFile] = useState<File>(),
    [url, setUrl] = useState(""),
    [message, setMessage] = useState("");
  useEffect(() => {
    let stale = false,
      src = "";
    setFile(undefined);
    setUrl("");
    setMessage("");
    storyImage(name, night)
      .then((b) => {
        if (stale) return;
        src = URL.createObjectURL(b);
        setUrl(src);
        setFile(new File([b], "XploR-Christmas.png", { type: "image/png" }));
      })
      .catch(() => {
        if (!stale) setMessage("Unable to create this card. Try again.");
      });
    return () => {
      stale = true;
      if (src) URL.revokeObjectURL(src);
    };
  }, [name, night]);
  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        setMessage("Save the PNG to share it from your gallery.");
    }
  }
  return (
    <>
      <div className={css.preview}>
        {url ? (
          <img src={url} alt={"Christmas card from " + name} />
        ) : (
          message || "Printing…"
        )}
      </div>
      <div className={css.inks}>
        {["Christmas Eve", "Candlelight"].map((t, i) => (
          <button
            key={t}
            data-ink={i}
            aria-pressed={night === !!i}
            onClick={() => setNight(!!i)}
          >
            {t}
          </button>
        ))}
      </div>
      <div className={css.row}>
        {file && url && (
          <>
            <a download={file.name} href={url}>
              Save PNG
            </a>
            {navigator.canShare?.({ files: [file] }) && (
              <button className={css.gold} onClick={share}>Share story</button>
            )}
          </>
        )}
      </div>
      {name !== "XploR XR" && (
        <button
          className={css.copy}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(
                "I'm officially in the XploR XR Secret Santa draw!",
              );
              setMessage("Invitation copied.");
            } catch {
              setMessage("Copy unavailable. Save your card instead.");
            }
          }}
        >
          Copy invitation
        </button>
      )}
      <small role="status">
        {message || "No match or wishlist details are shared."}
      </small>
    </>
  );
}

const designs = ["village", "holly", "santa", "tree", "church", "deer"];
function shuffled() {
  const deck = [...designs, ...designs];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
function Stardust() {
  return (
    <div className={css.prize} aria-hidden="true">
      {Array.from({ length: 32 }, (_, i) => (
        <i
          key={i}
          style={{
            left: ((i * 37) % 99) + "%",
            animationDelay: (i % 9) * 0.09 + "s",
          }}
        >
          {"\u2726"}
        </i>
      ))}
    </div>
  );
}
function Pairs() {
  const [deck, setDeck] = useState(shuffled),
    [choices, pick] = useState<number[]>([]),
    [found, setFound] = useState<string[]>([]),
    [moves, count] = useState(0);
  useEffect(() => {
    if (choices.length !== 2) return;
    const [a, b] = choices;
    const id = setTimeout(
      () => {
        if (deck[a] === deck[b]) setFound((old) => [...old, deck[a]]);
        pick([]);
      },
      deck[a] === deck[b] ? 420 : 1050,
    );
    return () => clearTimeout(id);
  }, [choices, deck]);
  const won = found.length === designs.length;
  return (
    <>
      {won && <Stardust />}
      <p aria-live="polite">
        {won
          ? "All six pairs in " + moves + " turns!"
          : "Find the pairs · " +
            found.length +
            " / 6 · " +
            moves +
            (moves === 1 ? " turn" : " turns")}
      </p>
      <div className={css.grid}>
        {deck.map((v, i) => {
          const up = choices.includes(i) || found.includes(v);
          return (
            <button
              key={i}
              className={css.tile}
              aria-label={up ? v : "Turn card " + (i + 1)}
              data-up={up}
              disabled={up || choices.length === 2}
              onClick={() => {
                pick([...choices, i]);
                if (choices.length) count(moves + 1);
              }}
            >
              <span>
                <i>✦</i>
                <b className={css[v]} />
              </span>
            </button>
          );
        })}
      </div>
      <button
        className={css.gold}
        onClick={() => {
          setDeck(shuffled());
          count(0);
          pick([]);
          setFound([]);
        }}
      >
        {won ? "Play again" : "Shuffle"}
      </button>
    </>
  );
}

function Lights() {
  const [sequence, setSequence] = useState<number[]>([]),
    [phase, setPhase] = useState<"idle" | "watch" | "play" | "lost" | "won">(
      "idle",
    ),
    [lit, setLit] = useState(-1),
    [index, setIndex] = useState(0);
  const flash = useRef<number>(0);
  useEffect(() => {
    if (phase !== "watch") return;
    const timers = sequence.flatMap((v, i) => [
      window.setTimeout(() => setLit(v), 500 + i * 850),
      window.setTimeout(() => setLit(-1), 1080 + i * 850),
    ]);
    timers.push(
      window.setTimeout(() => setPhase("play"), 450 + sequence.length * 850),
    );
    return () => timers.forEach(clearTimeout);
  }, [phase, sequence]);
  useEffect(() => () => clearTimeout(flash.current), []);
  function round(base: number[]) {
    setSequence([...base, Math.floor(Math.random() * 4)]);
    setIndex(0);
    setPhase("watch");
  }
  function tap(i: number) {
    if (phase !== "play") return;
    clearTimeout(flash.current);
    setLit(i);
    flash.current = window.setTimeout(() => setLit(-1), 260);
    if (sequence[index] !== i) {
      setPhase("lost");
      return;
    }
    if (index + 1 === sequence.length) {
      if (sequence.length === 8) setPhase("won");
      else round(sequence);
    } else setIndex(index + 1);
  }
  return (
    <>
      {phase === "won" && <Stardust />}
      <p aria-live="polite">
        {
          {
            idle: "Watch the ornaments glow. Repeat the pattern.",
            watch: "Watch closely · Round " + sequence.length,
            play: "Your turn · " + index + " / " + sequence.length,
            lost: "You completed " + (sequence.length - 1) + " of 8 rounds",
            won: "All eight rounds! The tree is lit.",
          }[phase]
        }
      </p>
      <div className={css.lights}>
        {["Ruby", "Pine", "Sapphire", "Gold"].map((label, i) => (
          <button
            key={label}
            aria-label={label + " " + (i + 1)}
            disabled={phase !== "play"}
            data-lit={lit === i || phase === "won"}
            onClick={() => tap(i)}
          >
            {i + 1}
          </button>
        ))}
      </div>
      {phase === "watch" || phase === "play" ? (
        <button
          onClick={() => {
            setLit(-1);
            setPhase("idle");
          }}
        >
          Stop
        </button>
      ) : (
        <button className={css.gold} onClick={() => round([])}>
          {phase === "idle" ? "Start" : "Play again"}
        </button>
      )}
    </>
  );
}
export function Festivities({ participantName }: { participantName?: string }) {
  const [game, setGame] = useState<
    "menu" | "pairs" | "lights" | "stack" | null
  >(null);
  return (
    <>
      <button
        data-ornament="games"
        className={css.trigger}
        onClick={() => setGame("menu")}
      >
        Games
      </button>
      <StoryButton name={participantName || "XploR XR"} />
      {game && (
        <WindowFrame
          title={
            {
              menu: "Christmas games",
              pairs: "Postcard pairs",
              lights: "Tree lights",
              stack: "Gift tower",
            }[game]
          }
          close={() => setGame(null)}
        >
          {game === "menu" ? (
            <div className={css.games}>
              <button className={css.santa} onClick={() => setGame("pairs")}>
                Postcard pairs
              </button>
              <button className={css.tree} onClick={() => setGame("lights")}>
                Tree lights
              </button>
              <button className={css.tower} onClick={() => setGame("stack")}>
                <span aria-hidden className={css.pile}>{[78,64,46].map((width,level)=><Parcel key={level} level={level} box={{width,x:50-width/2}} />)}</span>Gift tower
              </button>
            </div>
          ) : (
            <>
              {game === "pairs" ? (
                <Pairs />
              ) : game === "stack" ? (
                <GiftStack reward={<Stardust />} />
              ) : (
                <Lights />
              )}
              <button onClick={() => setGame("menu")}>Other games</button>
            </>
          )}
        </WindowFrame>
      )}
    </>
  );
}
