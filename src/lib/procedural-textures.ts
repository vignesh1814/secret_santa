"use client";

import * as THREE from "three";

/**
 * Deterministic PRNG for procedural textures (no Math.random flicker across mounts).
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface PaperTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Generates high-realism warm cotton paper PBR textures (color, bump, roughness).
 */
export function createCottonPaperTextures(options?: {
  baseHex?: string;
  withEnvelopeAddressing?: boolean;
}): PaperTextureSet {
  const size = 512;
  const rand = mulberry32(4207);

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext("2d")!;

  // Base cream cotton wash
  const baseGrad = cCtx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, options?.baseHex ?? "#fbf2df");
  baseGrad.addColorStop(0.55, "#f3e6cc");
  baseGrad.addColorStop(1, "#e5d3b4");
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = "#d9d9d9";
  rCtx.fillRect(0, 0, size, size);

  // Subtle woven linen cross-hatch fibers
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 14;
    const horiz = rand() > 0.48;
    const shade = rand() > 0.5 ? 255 : 145;
    const alpha = 0.025 + rand() * 0.04;

    cCtx.strokeStyle = `rgba(${shade},${shade - 12},${shade - 26},${alpha})`;
    cCtx.lineWidth = 0.8;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(horiz ? x + len : x + (rand() - 0.5) * 2, horiz ? y + (rand() - 0.5) * 2 : y + len);
    cCtx.stroke();

    const bv = Math.floor(110 + rand() * 44);
    bCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.lineWidth = 0.8;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(horiz ? x + len : x, horiz ? y : y + len);
    bCtx.stroke();
  }

  // Organic cotton pulp specks
  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.4 + rand() * 1.1;
    const warm = rand() > 0.35;
    cCtx.fillStyle = warm
      ? `rgba(148, 120, 82, ${0.04 + rand() * 0.07})`
      : `rgba(255, 252, 245, ${0.08 + rand() * 0.1})`;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const rv = Math.floor(195 + rand() * 55);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.25)`;
    rCtx.fillRect(x, y, 2, 2);
  }

  // Subtle soft vignette on edges for realistic thickness/handling
  const edgeGrad = cCtx.createRadialGradient(size * 0.5, size * 0.46, size * 0.25, size * 0.5, size * 0.5, size * 0.72);
  edgeGrad.addColorStop(0, "rgba(255,255,255,0)");
  edgeGrad.addColorStop(1, "rgba(130, 98, 56, 0.12)");
  cCtx.fillStyle = edgeGrad;
  cCtx.fillRect(0, 0, size, size);

  if (options?.withEnvelopeAddressing) {
    // Subtle embossed double-hairline frame near bottom corners + letterpress labels
    cCtx.textBaseline = "bottom";

    // Left: To / Secret Santa
    cCtx.fillStyle = "rgba(116, 98, 72, 0.58)";
    cCtx.font = "500 18px Georgia, serif";
    cCtx.fillText("To", 36, size - 68);
    cCtx.fillStyle = "rgba(86, 68, 46, 0.72)";
    cCtx.font = "600 28px Georgia, serif";
    cCtx.fillText("Secret Santa", 36, size - 34);

    // Right: From / XploR XR
    cCtx.textAlign = "right";
    cCtx.fillStyle = "rgba(116, 98, 72, 0.58)";
    cCtx.font = "500 18px Georgia, serif";
    cCtx.fillText("From", size - 36, size - 68);
    cCtx.fillStyle = "rgba(86, 68, 46, 0.74)";
    cCtx.font = "600 28px Georgia, serif";
    cCtx.fillText("XploR XR", size - 36, size - 34);
    cCtx.textAlign = "left";
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  return { map, bumpMap, roughnessMap };
}

/**
 * Generates the embossed wax stamp bump + albedo texture (recessed ring + crisp XR mark).
 */
export function createWaxSealTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;

  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  // Rich crimson radial wax shading (darker in outer rim crevices, warmer center dome)
  const rad = cCtx.createRadialGradient(cx * 0.88, cy * 0.82, 20, cx, cy, size * 0.48);
  rad.addColorStop(0, "#df324f");
  rad.addColorStop(0.56, "#c21e39");
  rad.addColorStop(0.76, "#911226");
  rad.addColorStop(0.9, "#c8243f");
  rad.addColorStop(1, "#6c0a1b");
  cCtx.fillStyle = rad;
  cCtx.fillRect(0, 0, size, size);

  // Height map: raised rim, recessed stamp bed, raised ring & monogram
  bCtx.fillStyle = "#b8b8b8";
  bCtx.fillRect(0, 0, size, size);

  // Recessed circular stamp basin
  bCtx.fillStyle = "#484848";
  bCtx.beginPath();
  bCtx.arc(cx, cy, 178, 0, Math.PI * 2);
  bCtx.fill();

  // Soft beveled rim around stamp basin
  const rimGrad = bCtx.createRadialGradient(cx, cy, 168, cx, cy, 212);
  rimGrad.addColorStop(0, "#383838");
  rimGrad.addColorStop(0.35, "#f0f0f0");
  rimGrad.addColorStop(0.8, "#d4d4d4");
  rimGrad.addColorStop(1, "#9a9a9a");
  bCtx.fillStyle = rimGrad;
  bCtx.beginPath();
  bCtx.arc(cx, cy, 216, 0, Math.PI * 2);
  bCtx.arc(cx, cy, 166, 0, Math.PI * 2, true);
  bCtx.fill();

  // Inner embossed gold-dusted hairline circle
  bCtx.strokeStyle = "#e8e8e8";
  bCtx.lineWidth = 7;
  bCtx.beginPath();
  bCtx.arc(cx, cy, 148, 0, Math.PI * 2);
  bCtx.stroke();

  cCtx.strokeStyle = "rgba(255, 224, 178, 0.24)";
  cCtx.lineWidth = 6;
  cCtx.beginPath();
  cCtx.arc(cx, cy, 148, 0, Math.PI * 2);
  cCtx.stroke();

  // Crisp embossed monogram "XR" in the center
  bCtx.fillStyle = "#f7f7f7";
  bCtx.textAlign = "center";
  bCtx.textBaseline = "middle";
  bCtx.font = "italic 700 132px Georgia, serif";
  bCtx.fillText("XR", cx, cy + 4);

  cCtx.fillStyle = "rgba(255, 206, 170, 0.3)";
  cCtx.textAlign = "center";
  cCtx.textBaseline = "middle";
  cCtx.font = "italic 700 132px Georgia, serif";
  cCtx.fillText("XR", cx - 2, cy + 2);
  cCtx.fillStyle = "rgba(70, 6, 16, 0.55)";
  cCtx.fillText("XR", cx + 3, cy + 7);

  // Subtle organic wax ripples on outer edge
  const rand = mulberry32(9911);
  for (let i = 0; i < 420; i++) {
    const a = rand() * Math.PI * 2;
    const dist = 175 + rand() * 75;
    const rx = cx + Math.cos(a) * dist;
    const ry = cy + Math.sin(a) * dist;
    const v = rand() > 0.5 ? 235 : 95;
    bCtx.fillStyle = `rgba(${v},${v},${v},0.12)`;
    bCtx.beginPath();
    bCtx.arc(rx, ry, 2 + rand() * 6, 0, Math.PI * 2);
    bCtx.fill();
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/**
 * Generates an organic scalloped-edge 3D Shape for poured melted wax.
 */
export function createMeltedWaxShape(baseRadius = 0.38): THREE.Shape {
  const shape = new THREE.Shape();
  const points = 72;
  for (let i = 0; i <= points; i++) {
    const t = (i / points) * Math.PI * 2;
    // Asymmetric hand-poured wax lobes matching real studio wax seals
    const wobble =
      0.045 * Math.sin(t * 3 + 0.6) +
      0.03 * Math.cos(t * 5 - 1.1) +
      0.018 * Math.sin(t * 7 + 2.2) +
      0.01 * Math.cos(t * 11 - 0.3);
    const r = baseRadius + wobble;
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r * 1.04; // slight vertical oval gravity sag
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

/**
 * Soft circular snowflake sprite texture for the 3D particle system.
 */
export function createSnowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.35, "rgba(244, 248, 255, 0.85)");
  grad.addColorStop(0.7, "rgba(216, 232, 255, 0.25)");
  grad.addColorStop(1, "rgba(216, 232, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Metallic gold-foil envelope inner liner texture with subtle geometric stars.
 */
export function createGoldLinerTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, "#f2c65e");
  grad.addColorStop(0.35, "#d49b2f");
  grad.addColorStop(0.6, "#fae29f");
  grad.addColorStop(1, "#aa7519");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(255, 248, 224, 0.26)";
  ctx.lineWidth = 1;
  for (let y = 16; y < size; y += 32) {
    for (let x = 16; x < size; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x, y + 5);
      ctx.moveTo(x - 5, y);
      ctx.lineTo(x + 5, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
