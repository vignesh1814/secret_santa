"use client";

import { useState } from "react";

interface BrandLogoProps {
  size?: "sm" | "md";
  className?: string;
}

export function BrandLogo({ size = "md", className = "" }: BrandLogoProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <span
        className={`font-display text-lg font-semibold tracking-tight text-cream ${className}`}
      >
        XploR XR
      </span>
    );
  }

  const dim = size === "sm" ? "h-10 w-auto" : "h-12 w-auto";

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <img
        src="/xplor-logo.png"
        alt="XploR XR"
        className={`${dim} object-contain select-none drop-shadow-[0_0_16px_rgba(65,134,174,0.45)]`}
        draggable={false}
        onError={() => setImgFailed(true)}
      />
      <span className="whitespace-nowrap font-display text-sm font-medium tracking-[0.04em] text-cream/90">
        XploR XR
      </span>
    </span>
  );
}

export function BrandFooter({ className = "" }: { className?: string }) {
  return (
    <footer
      className={`text-center text-[11px] font-medium tracking-[0.18em] uppercase text-cream/45 select-none ${className}`}
    >
      XploR XR · VNRVJIET
    </footer>
  );
}
