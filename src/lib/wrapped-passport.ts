"use client";

import { formatUtcToIstDisplay } from "./time";

export interface PassportCardOptions {
  participantName: string;
  joinedAtIso?: string | null;
  revealAtIso?: string | null;
  budgetNote?: string | null;
}

/**
 * Generates a zero-spoiler 9:16 "Wrapped Passport" PNG story card (1080×1920)
 * strictly on the client using HTML Canvas.
 *
 * SECURITY RULE: Never accepts or renders any receiver name or assignment pairing.
 */
export async function downloadWrappedPassportPng(
  opts: PassportCardOptions,
): Promise<void> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable.");

  // Deep midnight gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#0b1236");
  bg.addColorStop(0.45, "#070b24");
  bg.addColorStop(1, "#040615");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle portal glow halos extracted from XploR XR logo
  const glow1 = ctx.createRadialGradient(W * 0.5, H * 0.34, 40, W * 0.5, H * 0.34, 540);
  glow1.addColorStop(0, "rgba(65,134,174,0.34)");
  glow1.addColorStop(0.5, "rgba(72,56,178,0.16)");
  glow1.addColorStop(1, "rgba(7,11,36,0)");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, W, H);

  const glow2 = ctx.createRadialGradient(W * 0.85, H * 0.14, 20, W * 0.85, H * 0.14, 420);
  glow2.addColorStop(0, "rgba(154,41,128,0.24)");
  glow2.addColorStop(1, "rgba(7,11,36,0)");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, W, H);

  // Subtle snow stardust
  for (let i = 0; i < 90; i++) {
    const x = (Math.sin(i * 19.3) * 0.5 + 0.5) * W;
    const y = (Math.cos(i * 31.7) * 0.5 + 0.5) * H;
    const r = 1.5 + (i % 5) * 1.4;
    ctx.fillStyle = `rgba(255, 248, 232, ${0.14 + (i % 4) * 0.12})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Holographic portal-glow hairline outer frame (cyan -> violet -> magenta -> champagne gold)
  const frameGrad = ctx.createLinearGradient(56, 56, W - 56, H - 56);
  frameGrad.addColorStop(0, "rgba(72, 184, 232, 0.72)");
  frameGrad.addColorStop(0.36, "rgba(72, 56, 178, 0.62)");
  frameGrad.addColorStop(0.7, "rgba(154, 41, 128, 0.68)");
  frameGrad.addColorStop(1, "rgba(246, 196, 83, 0.78)");
  ctx.strokeStyle = frameGrad;
  ctx.lineWidth = 5;
  ctx.strokeRect(56, 56, W - 112, H - 112);

  // Subtle corner viewfinder ticks (nod to XploR XR headsets, clean & restrained)
  ctx.strokeStyle = "rgba(246, 196, 83, 0.8)";
  ctx.lineWidth = 6;
  const tick = 38;
  const corners: Array<[number, number, number, number]> = [
    [40, 40, 1, 1],
    [W - 40, 40, -1, 1],
    [40, H - 40, 1, -1],
    [W - 40, H - 40, -1, -1],
  ];
  for (const [x, y, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * tick);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * tick, y);
    ctx.stroke();
  }

  // Load real XploR XR logo if available
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Logo load failed"));
      el.src = "/xplor-logo.png";
    });
    const lh = 136;
    const lw = (img.naturalWidth / Math.max(1, img.naturalHeight)) * lh;
    ctx.drawImage(img, (W - lw) / 2, 160, lw, lh);
  } catch {
    ctx.fillStyle = "#fff6e5";
    ctx.textAlign = "center";
    ctx.font = "600 54px Georgia, serif";
    ctx.fillText("XploR XR", W / 2, 245);
  }

  // Eyebrow
  ctx.textAlign = "center";
  ctx.fillStyle = "#f6c453";
  ctx.font = "600 32px system-ui, sans-serif";
  ctx.fillText("SECRET SANTA · 2026", W / 2, 390);

  // Cream passport card
  const cx = 110;
  const cy = 490;
  const cw = W - 220;
  const ch = 960;
  ctx.save();
  ctx.shadowColor = "rgba(2, 4, 16, 0.72)";
  ctx.shadowBlur = 64;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = "#f7efdf";
  ctx.beginPath();
  ctx.roundRect(cx, cy, cw, ch, 36);
  ctx.fill();
  ctx.restore();

  // Inner embossed gold border on card
  ctx.strokeStyle = "rgba(184, 132, 28, 0.38)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(cx + 28, cy + 28, cw - 56, ch - 56, 22);
  ctx.stroke();

  // Red wax seal motif at top of passport card
  ctx.fillStyle = "#c8243f";
  ctx.beginPath();
  ctx.arc(W / 2, cy + 165, 72, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(255, 212, 200, 0.45)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(W / 2, cy + 165, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "rgba(255, 224, 216, 0.9)";
  ctx.font = "italic 700 44px Georgia, serif";
  ctx.fillText("XR", W / 2, cy + 180);

  // Participant's OWN name (never receiver!)
  ctx.fillStyle = "#8a6d43";
  ctx.font = "600 26px system-ui, sans-serif";
  ctx.fillText("OFFICIALLY IN THE DRAW", W / 2, cy + 335);

  ctx.fillStyle = "#1e1710";
  ctx.font = "600 68px Georgia, serif";
  const safeName = opts.participantName.trim().slice(0, 36) || "Club Member";
  ctx.fillText(safeName, W / 2, cy + 430, cw - 96);

  // Divider
  ctx.strokeStyle = "rgba(138, 109, 67, 0.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 140, cy + 495);
  ctx.lineTo(W / 2 + 140, cy + 495);
  ctx.stroke();

  // Joined date (IST)
  const joinedLabel = opts.joinedAtIso
    ? formatUtcToIstDisplay(opts.joinedAtIso)
    : "XploR XR 2026";
  ctx.fillStyle = "#7a613a";
  ctx.font = "600 24px system-ui, sans-serif";
  ctx.fillText("JOINED", W / 2, cy + 568);
  ctx.fillStyle = "#2c2217";
  ctx.font = "500 34px Georgia, serif";
  ctx.fillText(joinedLabel, W / 2, cy + 622);

  // Reveal schedule (IST)
  const revealLabel = opts.revealAtIso
    ? formatUtcToIstDisplay(opts.revealAtIso)
    : "Reveal coming soon";
  ctx.fillStyle = "#7a613a";
  ctx.font = "600 24px system-ui, sans-serif";
  ctx.fillText("REVEAL", W / 2, cy + 712);
  ctx.fillStyle = "#2c2217";
  ctx.font = "500 34px Georgia, serif";
  ctx.fillText(revealLabel, W / 2, cy + 766);

  if (opts.budgetNote?.trim()) {
    ctx.fillStyle = "#1f5c45";
    ctx.font = "600 28px system-ui, sans-serif";
    ctx.fillText(`Gift budget: ${opts.budgetNote.trim().slice(0, 32)}`, W / 2, cy + 858);
  }

  // Zero-spoiler footer tagline
  ctx.fillStyle = "rgba(255, 246, 229, 0.85)";
  ctx.font = "italic 400 42px Georgia, serif";
  ctx.fillText("My match is a secret.", W / 2, 1615);

  ctx.fillStyle = "rgba(255, 246, 229, 0.52)";
  ctx.font = "500 28px system-ui, sans-serif";
  ctx.fillText("XPLOR XR · VNRVJIET", W / 2, 1740);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png"),
  );
  if (!blob) throw new Error("Failed to generate PNG.");

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "xplor-xr-secret-santa-passport.png";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
