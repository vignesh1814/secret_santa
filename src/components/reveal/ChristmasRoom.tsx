"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
const Baubles = dynamic(() => import("./Baubles"), { ssr: false });
// Candle locations measured against the 500 × 403 study of Johansen's Glade jul.
const candles = [
  [315, 27],
  [306, 54],
  [295, 54],
  [353, 76],
  [342, 84],
  [369, 98],
  [330, 70],
  [275, 93],
  [272, 121],
  [253, 135],
  [277, 141],
  [323, 144],
  [336, 138],
  [347, 149],
  [258, 158],
  [224, 201],
  [253, 199],
  [293, 193],
  [318, 190],
  [281, 232],
  [223, 240],
  [325, 275],
];

export function ChristmasRoom({ ornaments = true }: { ornaments?: boolean }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (!ornaments) return;
    const media = matchMedia("(prefers-reduced-motion:no-preference)");
    const check = () => {
      if (!media.matches) {
        setEnabled(false);
        return;
      }
      const gl = document.createElement("canvas").getContext("webgl2");
      setEnabled(!!gl);
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    };
    check();
    media.addEventListener("change", check);
    return () => media.removeEventListener("change", check);
  }, [ornaments]);
  return (
    <>
      {" "}
      <div className="christmas-room" aria-hidden="true">
        <div className="painting">
          {candles.map(([x, y], i) => (
            <i
              key={x + ":" + y}
              style={{
                left: x / 5 + "%",
                top: y / 4.03 + "%",
                animationDelay: -i * 0.317 + "s",
                animationDuration: 1.4 + (i % 5) * 0.31 + "s",
              }}
            />
          ))}
        </div>
        <div className="gilt-frame" />

        {Array.from({ length: 48 }, (_, i) => (
          <b
            key={i}
            style={{
              left: ((i * 37) % 100) + "%",
              top: ((i * 67) % 101) + "%",
              animationDelay: -i * 0.93 + "s",
              animationDuration: 6 + (i % 8) + "s",
              fontSize: (i % 4 === 0 ? 16 : 8) + "px",
            }}
          >
            {i % 4 === 0 ? "✦" : "·"}
          </b>
        ))}
      </div>
      {ornaments && enabled && (
        <div aria-hidden="true" className="pendants">
          <Baubles />
        </div>
      )}
    </>
  );
}
