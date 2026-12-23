"use client";

import * as THREE from "three";

/**
 * Deterministic PRNG for procedural textures (zero flicker across mounts).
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
 * Normalize ExtrudeGeometry UVs so cotton paper fibers map seamlessly 0..1 across flaps.
 */
export function normalizeEnvelopeUVs(
  geo: THREE.BufferGeometry,
  width: number,
  height: number,
  yOffset = 0,
): void {
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  if (!pos || !uv) return;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) + yOffset;
    uv.setXY(i, (x + width / 2) / width, (y + height / 2) / height);
  }
  uv.needsUpdate = true;
}

/**
 * Generates luminous 400gsm warm ivory cotton paper PBR textures (color, bump, roughness).
 */
export function createCottonPaperTextures(options?: {
  baseHex?: string;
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

  // Luminous ivory cotton stationery base matching xmas.faveinc.com lighting
  const baseGrad = cCtx.createLinearGradient(0, 0, size, size);
  baseGrad.addColorStop(0, options?.baseHex ?? "#fffaf0");
  baseGrad.addColorStop(0.5, "#f7efdf");
  baseGrad.addColorStop(1, "#ece1cb");
  cCtx.fillStyle = baseGrad;
  cCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = "#d8d8d8";
  rCtx.fillRect(0, 0, size, size);

  // Fine pebbled cotton tooth (micro bumps for soft tactile grazing light)
  for (let i = 0; i < 14000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.3;
    const bv = Math.floor(96 + rand() * 68);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(x, y, r, r);
  }

  // Subtle woven linen fibers
  for (let i = 0; i < 6200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 3 + rand() * 15;
    const horiz = rand() > 0.48;
    const shade = rand() > 0.5 ? 255 : 155;
    const alpha = 0.022 + rand() * 0.032;

    cCtx.strokeStyle = `rgba(${shade},${shade - 6},${shade - 16},${alpha})`;
    cCtx.lineWidth = 0.75;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.lineTo(
      horiz ? x + len : x + (rand() - 0.5) * 1.4,
      horiz ? y + (rand() - 0.5) * 1.4 : y + len,
    );
    cCtx.stroke();
  }

  // Organic warm pulp flecks
  for (let i = 0; i < 1200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.35 + rand() * 0.8;
    cCtx.fillStyle =
      rand() > 0.35
        ? `rgba(148, 124, 92, ${0.028 + rand() * 0.048})`
        : `rgba(255, 255, 252, ${0.07 + rand() * 0.08})`;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    const rv = Math.floor(198 + rand() * 52);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.26)`;
    rCtx.fillRect(x, y, 2, 2);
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
 * Generates FAVE-level lush blurred studio shading overlay for the lower envelope pocket:
 * soft cast shadow underneath the closed top triangular flap, bottom edge bevel,
 * diagonal pocket fold shadows, and embossed letterpress To / From corner addressing.
 */
export function createEnvelopePocketOverlayTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 660;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, width, height);

  // 1. Subtle studio top-left highlight & bottom-right shadow across entire envelope face
  const faceGrad = ctx.createLinearGradient(0, 0, width, height);
  faceGrad.addColorStop(0, "rgba(255,253,246,0.18)");
  faceGrad.addColorStop(0.55, "rgba(255,250,240,0)");
  faceGrad.addColorStop(1, "rgba(110,82,46,0.16)");
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Soft diagonal pocket fold shadows (bottom left & bottom right meeting at center)
  ctx.save();
  ctx.strokeStyle = "rgba(112, 86, 52, 0.24)";
  ctx.lineWidth = 4;
  ctx.filter = "blur(2.5px)";
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(width * 0.5, height * 0.48);
  ctx.lineTo(width, height);
  ctx.stroke();
  ctx.restore();

  // Subtle warm highlight right along diagonal pocket fold ridges
  ctx.save();
  ctx.strokeStyle = "rgba(255, 252, 244, 0.65)";
  ctx.lineWidth = 2.5;
  ctx.filter = "blur(0.8px)";
  ctx.beginPath();
  ctx.moveTo(2, height - 2);
  ctx.lineTo(width * 0.5, height * 0.484);
  ctx.lineTo(width - 2, height - 2);
  ctx.stroke();
  ctx.restore();

  // 3. Soft heavy-paper bevel along outer 4 edges
  const edgeW = 14;
  const topBevel = ctx.createLinearGradient(0, 0, 0, edgeW);
  topBevel.addColorStop(0, "rgba(255,255,250,0.68)");
  topBevel.addColorStop(1, "rgba(255,255,250,0)");
  ctx.fillStyle = topBevel;
  ctx.fillRect(0, 0, width, edgeW);

  const leftBevel = ctx.createLinearGradient(0, 0, edgeW, 0);
  leftBevel.addColorStop(0, "rgba(255,253,245,0.45)");
  leftBevel.addColorStop(1, "rgba(255,253,245,0)");
  ctx.fillStyle = leftBevel;
  ctx.fillRect(0, 0, edgeW, height);

  const bottomBevel = ctx.createLinearGradient(0, height - 18, 0, height);
  bottomBevel.addColorStop(0, "rgba(92,66,34,0)");
  bottomBevel.addColorStop(1, "rgba(92,66,34,0.28)");
  ctx.fillStyle = bottomBevel;
  ctx.fillRect(0, height - 18, width, 18);

  const rightBevel = ctx.createLinearGradient(width - 18, 0, width, 0);
  rightBevel.addColorStop(0, "rgba(92,66,34,0)");
  rightBevel.addColorStop(1, "rgba(92,66,34,0.24)");
  ctx.fillStyle = rightBevel;
  ctx.fillRect(width - 18, 0, 18, height);

  // 4. Crisp embossed letterpress corner addressing (To / Secret Santa, From / XploR XR)
  ctx.textBaseline = "bottom";
  // Soft highlight offset for debossed letterpress feel
  const drawLetterpress = (text: string, x: number, y: number, align: CanvasTextAlign, font: string, alpha: number) => {
    ctx.textAlign = align;
    ctx.font = font;
    ctx.fillStyle = "rgba(255, 253, 245, 0.55)";
    ctx.fillText(text, x + 0.8, y + 1.2);
    ctx.fillStyle = `rgba(98, 82, 60, ${alpha})`;
    ctx.fillText(text, x, y);
  };

  drawLetterpress("To", 52, height - 76, "left", "500 24px Georgia, serif", 0.58);
  drawLetterpress("Secret Santa", 52, height - 34, "left", "600 34px Georgia, serif", 0.72);
  drawLetterpress("From", width - 52, height - 76, "right", "500 24px Georgia, serif", 0.58);
  drawLetterpress("XploR XR", width - 52, height - 34, "right", "600 34px Georgia, serif", 0.74);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates soft double-beveled crease shading & warm edge highlight for the top triangular flap.
 */
export function createTopFlapOverlayTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 380;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, width, height);

  // Soft outer bevel shadow on V edges of flap
  ctx.save();
  ctx.strokeStyle = "rgba(104, 78, 44, 0.24)";
  ctx.lineWidth = 6;
  ctx.filter = "blur(3px)";
  ctx.beginPath();
  ctx.moveTo(8, 2);
  ctx.lineTo(width * 0.5, height - 6);
  ctx.lineTo(width - 8, 2);
  ctx.stroke();
  ctx.restore();

  // Inner embossed double-hairline stationery border (matches FAVE's luxury envelope!)
  ctx.save();
  ctx.strokeStyle = "rgba(138, 110, 68, 0.28)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(42, 4);
  ctx.lineTo(width * 0.5, height - 30);
  ctx.lineTo(width - 42, 4);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255, 253, 246, 0.72)";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(46, 4);
  ctx.lineTo(width * 0.5, height - 26);
  ctx.lineTo(width - 46, 4);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Lush Gaussian-blurred floating studio drop shadow behind the 3D envelope.
 */
export function createSoftDropShadowTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 384;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, width, height);

  ctx.save();
  ctx.filter = "blur(32px)";
  ctx.fillStyle = "rgba(2, 3, 12, 0.82)";
  ctx.beginPath();
  ctx.roundRect(74, 74, width - 148, height - 148, 26);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * Soft offset ambient-occlusion shadow disc directly underneath the red wax seal.
 */
export function createWaxContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.14,
    size * 0.5,
    size * 0.5,
    size * 0.48,
  );
  grad.addColorStop(0, "rgba(38, 12, 14, 0.62)");
  grad.addColorStop(0.55, "rgba(52, 22, 18, 0.34)");
  grad.addColorStop(1, "rgba(52, 22, 18, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

/**
 * High-res 1024×1024 sculptural red wax stamp albedo + bump map (pillowy rim, organic
 * poured wax micro-ripples, crisp upright rounded XR monogram, subsurface crimson shading).
 */
export function createWaxSealTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 1024;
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

  // Rich crimson radial subsurface-like shading
  const rad = cCtx.createRadialGradient(
    cx * 0.84,
    cy * 0.78,
    30,
    cx,
    cy,
    size * 0.49,
  );
  rad.addColorStop(0, "#eb445f");
  rad.addColorStop(0.45, "#cc223d");
  rad.addColorStop(0.7, "#a3152c");
  rad.addColorStop(0.84, "#d12a46");
  rad.addColorStop(0.95, "#7e0e20");
  rad.addColorStop(1, "#570713");
  cCtx.fillStyle = rad;
  cCtx.fillRect(0, 0, size, size);

  // Height map: pillowy outer rim, smooth recessed stamp bed, sculpted bevel
  bCtx.fillStyle = "#b4b4b4";
  bCtx.fillRect(0, 0, size, size);

  // Softly recessed circular stamp basin
  const basinGrad = bCtx.createRadialGradient(cx, cy, 260, cx, cy, 370);
  basinGrad.addColorStop(0, "#505050");
  basinGrad.addColorStop(0.75, "#464646");
  basinGrad.addColorStop(1, "#b4b4b4");
  bCtx.fillStyle = basinGrad;
  bCtx.beginPath();
  bCtx.arc(cx, cy, 370, 0, Math.PI * 2);
  bCtx.fill();

  // Thick pillowy rolled wax rim around basin
  const rimGrad = bCtx.createRadialGradient(cx, cy, 332, cx, cy, 444);
  rimGrad.addColorStop(0, "#3a3a3a");
  rimGrad.addColorStop(0.32, "#fcfcfc");
  rimGrad.addColorStop(0.68, "#e0e0e0");
  rimGrad.addColorStop(1, "#8e8e8e");
  bCtx.fillStyle = rimGrad;
  bCtx.beginPath();
  bCtx.arc(cx, cy, 444, 0, Math.PI * 2);
  bCtx.arc(cx, cy, 330, 0, Math.PI * 2, true);
  bCtx.fill();

  // Subtle organic poured wax ripples inside basin & rim (FAVE realism secret!)
  const rand = mulberry32(9911);
  for (let i = 0; i < 650; i++) {
    const a = rand() * Math.PI * 2;
    const dist = 40 + rand() * 440;
    const rx = cx + Math.cos(a) * dist;
    const ry = cy + Math.sin(a) * dist;
    const v = rand() > 0.5 ? 225 : 95;
    bCtx.fillStyle = `rgba(${v},${v},${v},0.08)`;
    bCtx.beginPath();
    bCtx.arc(rx, ry, 5 + rand() * 14, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine inner engraved circle ring
  bCtx.strokeStyle = "#ebebeb";
  bCtx.lineWidth = 14;
  bCtx.beginPath();
  bCtx.arc(cx, cy, 294, 0, Math.PI * 2);
  bCtx.stroke();

  cCtx.strokeStyle = "rgba(255, 224, 210, 0.24)";
  cCtx.lineWidth = 10;
  cCtx.beginPath();
  cCtx.arc(cx, cy, 294, 0, Math.PI * 2);
  cCtx.stroke();

  // Softly beveled upright monogram "XR" with directional top-left lighting
  bCtx.save();
  bCtx.filter = "blur(2.5px)";
  bCtx.fillStyle = "#ffffff";
  bCtx.textAlign = "center";
  bCtx.textBaseline = "middle";
  bCtx.font = "italic 700 280px Georgia, serif";
  bCtx.fillText("XR", cx, cy + 8);
  bCtx.restore();

  cCtx.textAlign = "center";
  cCtx.textBaseline = "middle";
  cCtx.font = "italic 700 280px Georgia, serif";
  // Top-left specular highlight
  cCtx.fillStyle = "rgba(255, 216, 206, 0.52)";
  cCtx.fillText("XR", cx - 5, cy + 2);
  // Bottom-right cast recess shadow
  cCtx.fillStyle = "rgba(68, 4, 16, 0.65)";
  cCtx.fillText("XR", cx + 7, cy + 16);
  // Body crimson stamp tone
  cCtx.fillStyle = "#cf2641";
  cCtx.fillText("XR", cx, cy + 8);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

/**
 * Generates an organic scalloped-edge 3D Shape for hand-poured melted wax.
 */
export function createMeltedWaxShape(baseRadius = 0.37): THREE.Shape {
  const shape = new THREE.Shape();
  const points = 84;
  for (let i = 0; i <= points; i++) {
    const t = (i / points) * Math.PI * 2;
    const wobble =
      0.044 * Math.sin(t * 3 + 0.5) +
      0.03 * Math.cos(t * 5 - 1.15) +
      0.017 * Math.sin(t * 7 + 2.3) +
      0.01 * Math.cos(t * 11 - 0.35);
    const r = baseRadius + wobble;
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r * 1.05;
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
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    1,
    size / 2,
    size / 2,
    size / 2,
  );
  grad.addColorStop(0, "rgba(255, 255, 255, 1)");
  grad.addColorStop(0.35, "rgba(244, 248, 255, 0.85)");
  grad.addColorStop(0.7, "rgba(216, 232, 255, 0.22)");
  grad.addColorStop(1, "rgba(216, 232, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Deep velvet-crimson inner envelope liner dusted with crisp gold-foil snowflakes & stardust
 * (echoing luxury studio stationery like xmas.faveinc.com in our Seal Red + Gold palette).
 */
export function createGoldLinerTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, "#a8324b");
  grad.addColorStop(0.5, "#8f2239");
  grad.addColorStop(1, "#6b1528");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle gold snowflake drawing helper
  const drawSnowflake = (cx: number, cy: number, r: number, alpha: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = `rgba(246, 206, 118, ${alpha})`;
    ctx.lineWidth = Math.max(1.2, r * 0.085);
    ctx.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -r);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(-r * 0.25, -r * 0.78);
      ctx.moveTo(0, -r * 0.55);
      ctx.lineTo(r * 0.25, -r * 0.78);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };

  // Scattered repeating gold-foil snowflakes
  const rand = mulberry32(2026);
  const spots: Array<[number, number, number]> = [
    [90, 90, 26], [230, 75, 16], [380, 110, 24],
    [150, 200, 18], [300, 195, 28], [450, 225, 15],
    [70, 310, 22], [210, 330, 26], [360, 305, 17],
    [140, 430, 20], [295, 440, 22], [440, 415, 25],
  ];
  for (const [x, y, r] of spots) {
    drawSnowflake(x, y, r, 0.78 + rand() * 0.18);
  }

  // Delicate gold stardust specks
  for (let i = 0; i < 240; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.1;
    ctx.fillStyle = `rgba(255, 226, 150, ${0.25 + rand() * 0.5})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Rich lacquered pine-green keepsake card with intricate gold-foil embossed frame,
 * snow-globe arch motif, snowflakes, and typography peeking inside the opened envelope.
 */
export function createFoilCardTexture(): THREE.CanvasTexture {
  const width = 1024;
  const height = 660;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Rich pine-green stationery stock
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#24644c");
  bg.addColorStop(0.5, "#1d523e");
  bg.addColorStop(1, "#133a2c");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Fine matte grain on card stock
  const rand = mulberry32(5512);
  for (let i = 0; i < 4000; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const alpha = 0.02 + rand() * 0.03;
    ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Foil double hairline outer frame
  ctx.strokeStyle = "rgba(246, 204, 108, 0.78)";
  ctx.lineWidth = 4;
  ctx.strokeRect(28, 28, width - 56, height - 56);
  ctx.strokeStyle = "rgba(246, 204, 108, 0.38)";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(42, 42, width - 84, height - 84);

  // Central gold-foil snow-globe arch outline
  ctx.strokeStyle = "rgba(246, 204, 108, 0.85)";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(width / 2, height * 0.56, 210, Math.PI, 0, false);
  ctx.lineTo(width / 2 + 210, height - 90);
  ctx.lineTo(width / 2 - 210, height - 90);
  ctx.closePath();
  ctx.stroke();

  // Inner embossed gold serif lettering
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f7d074";
  ctx.font = "600 32px Georgia, serif";
  ctx.fillText("XploR XR", width / 2, height * 0.32);
  ctx.font = "italic 500 54px Georgia, serif";
  ctx.fillText("Secret Santa", width / 2, height * 0.44);
  ctx.font = "500 22px Georgia, serif";
  ctx.fillStyle = "rgba(247, 208, 116, 0.82)";
  ctx.fillText("2026 · VNRVJIET", width / 2, height * 0.53);

  // Scattered snow specks & tiny corner stars
  for (let i = 0; i < 140; i++) {
    const x = 60 + rand() * (width - 120);
    const y = 60 + rand() * (height - 120);
    ctx.fillStyle = `rgba(255, 248, 224, ${0.22 + rand() * 0.5})`;
    ctx.beginPath();
    ctx.arc(x, y, 1.2 + rand() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Custom GLSL Fresnel blown-glass rim ShaderMaterial with crisp curved studio softbox
 * window reflection (no smudge dot, zero transmission overhead).
 */
export function createFresnelGlassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uCoolColor: { value: new THREE.Color("#79d2ff") },
      uWarmColor: { value: new THREE.Color("#fff5dc") },
      uKeyDir: { value: new THREE.Vector3(-0.62, 0.72, 0.45).normalize() },
      uRimPower: { value: 3.1 },
      uIntensity: { value: 0.65 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalWorld;
      varying vec3 vViewDirWorld;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalWorld = normalize(mat3(modelMatrix) * normal);
        vViewDirWorld = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCoolColor;
      uniform vec3 uWarmColor;
      uniform vec3 uKeyDir;
      uniform float uRimPower;
      uniform float uIntensity;
      varying vec3 vNormalWorld;
      varying vec3 vViewDirWorld;

      void main() {
        vec3 N = normalize(vNormalWorld);
        vec3 V = normalize(vViewDirWorld);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, uRimPower);

        // Crisp curved studio window softbox highlight (sweeps along upper-left glass curve)
        float softboxX = smoothstep(-0.66, -0.58, N.x) * (1.0 - smoothstep(-0.38, -0.28, N.x));
        float softboxY = smoothstep(0.24, 0.34, N.y) * (1.0 - smoothstep(0.68, 0.78, N.y));
        float frontFacing = smoothstep(0.25, 0.65, N.z);
        float windowReflection = softboxX * softboxY * frontFacing * 0.48;

        // Subtle secondary thin cool rim crescent on bottom-right curve
        vec3 rimDir = normalize(vec3(0.76, -0.28, 0.35));
        float rimBand = smoothstep(0.4, 0.96, dot(N, rimDir)) * fresnel * 0.65;

        float warmMix = smoothstep(-0.15, 0.85, dot(N, uKeyDir));
        vec3 rimColor = mix(uCoolColor, uWarmColor, warmMix * 0.42);

        vec3 col = rimColor * (fresnel * uIntensity) + uWarmColor * windowReflection + uCoolColor * rimBand;
        float alpha = clamp(fresnel * uIntensity * 0.82 + windowReflection * 0.75 + rimBand * 0.35, 0.0, 0.9);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Brushed satin-gold engraved plaque texture for the front of the snow globe pedestal.
 */
export function createBrassPlateTexture(label = "XploR XR"): THREE.CanvasTexture {
  const width = 512;
  const height = 128;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, "#b8841c");
  grad.addColorStop(0.28, "#f6c453");
  grad.addColorStop(0.52, "#fff0ba");
  grad.addColorStop(0.78, "#dfa634");
  grad.addColorStop(1, "#9b6a12");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const rand = mulberry32(7733);
  for (let i = 0; i < 180; i++) {
    const y = rand() * height;
    ctx.strokeStyle =
      rand() > 0.5 ? "rgba(255,255,255,0.12)" : "rgba(90,56,8,0.1)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(88, 54, 8, 0.42)";
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, width - 20, height - 20);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 42px Georgia, serif";
  ctx.fillStyle = "rgba(255, 248, 220, 0.45)";
  ctx.fillText(label, width / 2, height / 2 + 2);
  ctx.fillStyle = "rgba(62, 38, 6, 0.85)";
  ctx.fillText(label, width / 2, height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
