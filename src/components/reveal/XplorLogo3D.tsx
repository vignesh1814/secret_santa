"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";

/**
 * Standalone 3D XploR XR Logo (v3 — NOT yet wired into `/` live landing page).
 *
 * Engineered as a CNC-milled obsidian + neon glass XR sculpture matching `public/xplor-logo.png`:
 * - Bold italic `XR` monogram with dark anodized faces, bevelled side walls, & dual neon rim tubes
 * - Continuous GLSL portal gradient (#2ce8ff -> #5a44f0 -> #ed389e) with Fresnel, shimmer & pulse wave
 * - Volumetric additive neon backlight aura bleeding softly onto the velvet medallion
 * - Sculpted VR headset with authentic bottom nose-bridge curve, curved glossy visor reflection,
 *   faint glowing XR optics behind dark glass, temple hinge, and beveled flat ribbon strap
 * - True variable-radius tapered 3D brush calligraphy for `xplor` floating in front for parallax
 * - Segmented AR HUD gimbal rings with radial tick marks + drifting cyan/magenta portal motes
 * - Interactive pointer parallax + click-to-burst / spring-reassemble shockwave
 *
 * Zero external assets (100% procedural Three.js geometry + GLSL shaders).
 */

export interface XplorLogo3DProps {
  /** Show the circular velvet obsidian portal badge & AR HUD rings. */
  showMedallion?: boolean;
  gilded?: boolean;
  /** Enable pointer hover parallax and click-to-burst/pulse interaction. */
  interactive?: boolean;
  /** Disable idle motion, orbital drift, shimmer, and burst scatter when true. */
  reducedMotion?: boolean;
  /** Incrementing token to imperatively trigger the click-to-burst shockwave. */
  burstTrigger?: number;
  /** Optional wrapper class name (size controlled by parent container). */
  className?: string;
  /** Callback invoked if WebGL fails or context is lost. */
  onWebGLFail?: () => void;
}

const LOGO_MIN_X = -2.28;
const LOGO_MAX_X = 2.22;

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

/**
 * Builds a variable-radius smooth 3D tube along a CatmullRomCurve3 so calligraphic
 * strokes swell gracefully mid-stroke and taper cleanly at entry/exit terminals.
 */
function buildTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusAt: (t: number) => number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const vertex = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = Math.max(0.002, radiusAt(t));

    for (let j = 0; j <= radialSegments; j++) {
      const v = (j / radialSegments) * Math.PI * 2;
      const sin = Math.sin(v);
      const cos = -Math.cos(v);

      normal.x = cos * N.x + sin * B.x;
      normal.y = cos * N.y + sin * B.y;
      normal.z = cos * N.z + sin * B.z;
      normal.normalize();

      vertex.x = P.x + r * normal.x;
      vertex.y = P.y + r * normal.y;
      vertex.z = P.z + r * normal.z;

      positions.push(vertex.x, vertex.y, vertex.z);
      normals.push(normal.x, normal.y, normal.z);
      uvs.push(t, j / radialSegments);
    }
  }

  const stride = radialSegments + 1;
  for (let j = 1; j <= tubularSegments; j++) {
    for (let i = 1; i <= radialSegments; i++) {
      const a = stride * (j - 1) + (i - 1);
      const b = stride * j + (i - 1);
      const c = stride * j + i;
      const d = stride * (j - 1) + i;
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Horizontal 3-stop portal gradient GLSL material (cyan -> indigo -> magenta)
 * with Fresnel edge sheen, soft studio specular, shimmer sweep, and click pulse.
 */
function createPortalGradientMaterial(options?: {
  emissiveBoost?: number;
  opacity?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: (options?.opacity ?? 1) < 1,
    uniforms: {
      uCyan: { value: new THREE.Color("#2ce8ff") },
      uIndigo: { value: new THREE.Color("#6044ff") },
      uMagenta: { value: new THREE.Color("#f03ca4") },
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uBoost: { value: options?.emissiveBoost ?? 1.32 },
      uOpacity: { value: options?.opacity ?? 1 },
      uMinX: { value: LOGO_MIN_X },
      uMaxX: { value: LOGO_MAX_X },
    },
    vertexShader: /* glsl */ `
      varying float vGradT;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      uniform float uMinX;
      uniform float uMaxX;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float slantedX = position.x + position.y * 0.14;
        vGradT = clamp((slantedX - uMinX) / (uMaxX - uMinX), 0.0, 1.0);
        vec4 mvPos = viewMatrix * worldPos;
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCyan;
      uniform vec3 uIndigo;
      uniform vec3 uMagenta;
      uniform float uTime;
      uniform float uPulse;
      uniform float uBoost;
      uniform float uOpacity;
      varying float vGradT;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 col = vGradT < 0.48
          ? mix(uCyan, uIndigo, smoothstep(0.06, 0.48, vGradT))
          : mix(uIndigo, uMagenta, smoothstep(0.48, 0.92, vGradT));

        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.0);

        vec3 L = normalize(vec3(-0.48, 0.80, 0.78));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 54.0) * 0.65;

        float sweepPos = fract(uTime * 0.14) * 1.9 - 0.45;
        float sweep = exp(-pow((vGradT - sweepPos) * 5.6, 2.0)) * 0.34;

        float pulseWave = uPulse * exp(-pow((vGradT - (1.0 - uPulse)) * 4.2, 2.0)) * 1.5;

        vec3 outCol = col * (uBoost + fresnel * 0.56 + sweep + pulseWave)
                    + vec3(0.98, 0.99, 1.0) * (spec + pulseWave * 0.42);
        #ifdef GILDED
          float glint = pow(abs(dot(N, normalize(vec3(-.4,.7,.6)))), 8.);
          outCol = col * (uBoost * .76 + fresnel * .34 + pulseWave)
                 + vec3(1.,.88,.56) * (sweep + glint + spec);
        #endif
        gl_FragColor = vec4(outCol, uOpacity);
      }
    `,
  });
}

/**
 * Glossy obsidian-glass face material matching the deep hollow center of `public/xplor-logo.png`.
 */
function createObsidianFaceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCyan: { value: new THREE.Color("#2ce8ff") },
      uMagenta: { value: new THREE.Color("#f03ca4") },
      uMinX: { value: LOGO_MIN_X },
      uMaxX: { value: LOGO_MAX_X },
    },
    vertexShader: /* glsl */ `
      varying float vGradT;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      uniform float uMinX;
      uniform float uMaxX;

      void main() {
        vGradT = clamp((position.x - uMinX) / (uMaxX - uMinX), 0.0, 1.0);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCyan;
      uniform vec3 uMagenta;
      varying float vGradT;
      varying vec3 vNormalView;
      varying vec3 vViewPos;

      void main() {
        vec3 N = normalize(vNormalView);
        vec3 V = normalize(vViewPos);
        float ndotv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.3);

        vec3 base = vec3(0.018, 0.030, 0.068);
        vec3 tint = mix(uCyan, uMagenta, smoothstep(0.10, 0.90, vGradT));

        vec3 L = normalize(vec3(-0.45, 0.84, 0.72));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 80.0) * 0.42;

        vec3 col = base + tint * (fresnel * 0.48 + 0.035) + vec3(0.86, 0.95, 1.0) * spec;
        #ifdef GILDED
          // Bands of reflected light across the raised face, tied to view angle.
          float band = vGradT + V.y * .36 + N.x * .28 - N.y * .17;
          float polish = .5 + .5 * sin(12. * band + 1.9);
          col = mix(vec3(.52,.245,.056), vec3(1.,.8,.37), polish);
          col += vec3(1.,.91,.65) * (spec + .35 * pow(polish, 8.) + fresnel*.4);
        #endif
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Velvety anodized circular badge with subtle dual cyan/magenta backlight bleed.
 */
function createMedallionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCenter: { value: new THREE.Color("#0c122c") },
      uEdge: { value: new THREE.Color("#03050b") },
      uCyan: { value: new THREE.Color("#2ce8ff") },
      uMagenta: { value: new THREE.Color("#ed389e") },
      uPulse: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vXY;
      void main() {
        vXY = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCenter;
      uniform vec3 uEdge;
      uniform vec3 uCyan;
      uniform vec3 uMagenta;
      uniform float uPulse;
      varying vec2 vXY;

      void main() {
        float r = length(vXY) / 2.44;
        vec3 col = mix(uCenter, uEdge, smoothstep(0.08, 1.0, r));

        // Subtle left-cyan & right-magenta neon light bleed onto dark velvet backing
        float leftGlow = exp(-pow(length((vXY - vec2(-0.95, 0.08)) * vec2(0.75, 0.92)), 2.0) * 1.15);
        float rightGlow = exp(-pow(length((vXY - vec2(1.05, 0.02)) * vec2(0.78, 0.92)), 2.0) * 1.15);
        float edgeRim = smoothstep(0.82, 1.0, r);
        vec3 edgeTint = mix(uCyan, uMagenta, smoothstep(-1.8, 1.8, vXY.x));

        col += uCyan * (leftGlow * (0.14 + uPulse * 0.14));
        col += uMagenta * (rightGlow * (0.13 + uPulse * 0.14));
        col += edgeTint * edgeRim * (0.20 + uPulse * 0.35);

        #ifdef GILDED
          float gleam = exp(-5.0 * length(vXY - vec2(-1.0,1.55)));
          col = mix(uCenter,uEdge,smoothstep(.12,1.,r))
              + vec3(.97,.57,.21) * (edgeRim*.26 + gleam*.6 + uPulse*.26)
              + vec3(.14,.042,.024) * smoothstep(-1.2,2.4,vXY.y-.4*vXY.x);
        #endif
        // Very subtle concentric XR lens grid etching
        float gridRing = smoothstep(0.985, 1.0, cos(r * 25.1327)) * 0.025 * (1.0 - r);
        col += vec3(0.45, 0.72, 1.0) * gridRing;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Soft glowing neon sprite texture for orbiting portal motes.
 */
function createGlowDotTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.28, "rgba(255,255,255,0.75)");
  grad.addColorStop(0.62, "rgba(255,255,255,0.16)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft volumetric aura texture rendered additively behind the XR monogram.
 */
function createBacklightAuraTexture(): THREE.CanvasTexture {
  const width = 512;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  const gradL = ctx.createRadialGradient(width * 0.28, height * 0.5, 6, width * 0.28, height * 0.5, 165);
  gradL.addColorStop(0, "rgba(44,232,255,0.52)");
  gradL.addColorStop(0.55, "rgba(88,68,240,0.18)");
  gradL.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradL;
  ctx.fillRect(0, 0, width, height);

  const gradR = ctx.createRadialGradient(width * 0.72, height * 0.5, 6, width * 0.72, height * 0.5, 165);
  gradR.addColorStop(0, "rgba(240,60,164,0.48)");
  gradR.addColorStop(0.55, "rgba(92,68,240,0.16)");
  gradR.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradR;
  ctx.fillRect(0, 0, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Authentic VR headset visor shape with rounded outer profile and curved bottom nose-bridge arch.
 */
function createVrVisorShape(): THREE.Shape {
  const s = new THREE.Shape();
  // Start bottom-left, trace clockwise with a gentle curved nose cutout in the center bottom
  s.moveTo(-0.34, -0.25);
  s.quadraticCurveTo(-0.18, -0.25, -0.11, -0.185);
  s.quadraticCurveTo(0.0, -0.125, 0.11, -0.185);
  s.quadraticCurveTo(0.18, -0.25, 0.34, -0.25);
  // Right lower rounded corner & side
  s.quadraticCurveTo(0.49, -0.25, 0.49, -0.07);
  s.lineTo(0.49, 0.08);
  // Right top corner & slightly arched upper brow
  s.quadraticCurveTo(0.49, 0.26, 0.31, 0.27);
  s.quadraticCurveTo(0.0, 0.30, -0.31, 0.27);
  // Left top corner & side
  s.quadraticCurveTo(-0.49, 0.26, -0.49, 0.08);
  s.lineTo(-0.49, -0.07);
  s.quadraticCurveTo(-0.49, -0.25, -0.34, -0.25);
  return s;
}

/**
 * Smooth glowing glass specular streak overlay for the front face of the VR visor.
 */
function createVisorGlassTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 160;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const base = ctx.createLinearGradient(0, 0, w, h);
  base.addColorStop(0, "#0c2246");
  base.addColorStop(0.5, "#060e24");
  base.addColorStop(1, "#180d38");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // Subtle curved dual VR lens halos faintly visible behind smoked glass
  for (const cx of [w * 0.33, w * 0.67]) {
    const lens = ctx.createRadialGradient(cx, h * 0.50, 4, cx, h * 0.50, 40);
    lens.addColorStop(0, "rgba(44,232,255,0.42)");
    lens.addColorStop(0.55, "rgba(96,68,255,0.18)");
    lens.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = lens;
    ctx.beginPath();
    ctx.arc(cx, h * 0.50, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "rgba(120,235,255,0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, h * 0.50, 22, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Diagonal softbox studio reflection sweeping across visor glass
  ctx.save();
  ctx.translate(w * 0.25, h * 0.1);
  ctx.rotate(-0.38);
  const refl = ctx.createLinearGradient(0, 0, 0, 56);
  refl.addColorStop(0, "rgba(255,255,255,0)");
  refl.addColorStop(0.42, "rgba(210,248,255,0.34)");
  refl.addColorStop(0.65, "rgba(255,255,255,0.06)");
  refl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = refl;
  ctx.fillRect(-60, 0, 280, 56);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildContourTubes(
  shape: THREE.Shape,
  zOffset: number,
  tubeRadius: number,
  divisions = 72,
): THREE.TubeGeometry[] {
  const geometries: THREE.TubeGeometry[] = [];
  const addCurvePath = (pts: THREE.Vector2[]) => {
    if (pts.length < 3) return;
    const vec3s = pts.map((p) => new THREE.Vector3(p.x, p.y, zOffset));
    const curve = new THREE.CatmullRomCurve3(vec3s, true, "catmullrom", 0.05);
    geometries.push(
      new THREE.TubeGeometry(curve, Math.max(divisions, pts.length * 2), tubeRadius, 8, true),
    );
  };
  addCurvePath(shape.getPoints(divisions));
  for (const hole of shape.holes) {
    addCurvePath(hole.getPoints(Math.max(40, Math.round(divisions * 0.7))));
  }
  return geometries;
}

function createXShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-1.58, -0.90);
  s.lineTo(-1.14, -0.90);
  s.lineTo(-0.56, -0.20);
  s.lineTo(-0.22, -0.90);
  s.lineTo(0.16, -0.90);
  s.lineTo(-0.32, 0.06);
  s.lineTo(0.46, 0.94);
  s.lineTo(0.02, 0.94);
  s.lineTo(-0.53, 0.28);
  s.lineTo(-0.85, 0.86);
  s.lineTo(-1.22, 0.86);
  s.lineTo(-0.76, 0.05);
  s.closePath();
  return s;
}

function createRShape(): THREE.Shape {
  const ox = 0.16;
  const s = new THREE.Shape();
  s.moveTo(0.16 + ox, -0.90);
  s.lineTo(0.56 + ox, -0.90);
  s.lineTo(0.84 + ox, -0.02);
  s.lineTo(1.22 + ox, -0.02);
  s.lineTo(1.48 + ox, -0.90);
  s.lineTo(1.92 + ox, -0.90);
  s.lineTo(1.58 + ox, 0.04);
  s.bezierCurveTo(1.94 + ox, 0.15, 2.08 + ox, 0.43, 2.04 + ox, 0.66);
  s.bezierCurveTo(2.00 + ox, 0.87, 1.78 + ox, 0.94, 1.44 + ox, 0.94);
  s.lineTo(0.68 + ox, 0.94);
  s.closePath();

  const hole = new THREE.Path();
  hole.moveTo(0.95 + ox, 0.27);
  hole.lineTo(1.36 + ox, 0.27);
  hole.bezierCurveTo(1.60 + ox, 0.27, 1.69 + ox, 0.39, 1.66 + ox, 0.52);
  hole.bezierCurveTo(1.64 + ox, 0.64, 1.53 + ox, 0.69, 1.33 + ox, 0.69);
  hole.lineTo(1.06 + ox, 0.69);
  hole.closePath();
  s.holes.push(hole);
  return s;
}

interface BrushStrokeDef {
  curve: THREE.CatmullRomCurve3;
  baseRadius: number;
  taperStart: number;
  taperEnd: number;
}

/**
 * Hand-sculpted tapered brush-calligraphy strokes for `xplor`.
 */
function createXplorBrushStrokes(): BrushStrokeDef[] {
  const make = (
    pts: Array<[number, number]>,
    baseRadius = 0.044,
    taperStart = 0.28,
    taperEnd = 0.25,
  ): BrushStrokeDef => ({
    curve: new THREE.CatmullRomCurve3(
      pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
      false,
      "centripetal",
      0.5,
    ),
    baseRadius,
    taperStart,
    taperEnd,
  });

  return [
    // `x` down-right stroke
    make(
      [
        [-0.84, -0.44],
        [-0.66, -0.32],
        [-0.48, -0.56],
        [-0.30, -0.62],
      ],
      0.040,
      0.24,
      0.26,
    ),
    // `x` sweeping up-right cross stroke (swells through waist, razor tips)
    make(
      [
        [-0.90, -0.74],
        [-0.60, -0.47],
        [-0.24, -0.26],
      ],
      0.043,
      0.16,
      0.22,
    ),
    // `p` sweeping descender leaning gracefully
    make(
      [
        [-0.20, -0.24],
        [-0.28, -0.56],
        [-0.42, -0.96],
      ],
      0.048,
      0.34,
      0.14,
    ),
    // `p` bowl flowing seamlessly into `l`
    make(
      [
        [-0.22, -0.40],
        [-0.04, -0.23],
        [0.10, -0.34],
        [-0.02, -0.56],
        [-0.21, -0.53],
        [0.10, -0.38],
      ],
      0.041,
      0.26,
      0.55,
    ),
    // `l` tall soaring italic brush loop
    make(
      [
        [0.10, -0.38],
        [0.34, 0.00],
        [0.47, 0.36],
        [0.38, 0.44],
        [0.24, 0.14],
        [0.16, -0.46],
        [0.29, -0.58],
        [0.46, -0.42],
      ],
      0.044,
      0.55,
      0.50,
    ),
    // `o` smooth oval
    make(
      [
        [0.57, -0.26],
        [0.43, -0.38],
        [0.46, -0.54],
        [0.64, -0.55],
        [0.72, -0.40],
        [0.60, -0.26],
        [0.48, -0.33],
      ],
      0.042,
      0.42,
      0.38,
    ),
    // `r` calligraphic hook & trailing exit flourish
    make(
      [
        [0.72, -0.36],
        [0.84, -0.24],
        [0.92, -0.29],
        [0.84, -0.51],
        [0.96, -0.57],
        [1.18, -0.40],
      ],
      0.042,
      0.38,
      0.16,
    ),
  ];
}

export interface XplorLogoRig {
  group: THREE.Group;
  update: (
    elapsed: number,
    delta: number,
    options?: { reducedMotion?: boolean; pulse?: number; burst?: number },
  ) => void;
  dispose: () => void;
}

interface BurstPiece {
  object: THREE.Object3D;
  homePos: THREE.Vector3;
  homeRot: THREE.Euler;
  offsetPos: THREE.Vector3;
  offsetRot: THREE.Vector3;
}

/**
 * Pure Three.js factory building the v3 3D XploR XR logo rig.
 */
export function buildXplorLogoRig(options?: Pick<XplorLogo3DProps, "showMedallion" | "gilded">): XplorLogoRig {
  const gilded = options?.gilded ?? false;
  const showMedallion = options?.showMedallion ?? true;
  const group = new THREE.Group();
  group.name = "xplor-xr-logo-3d-v3";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const burstPieces: BurstPiece[] = [];

  const registerGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const registerMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const registerTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackBurst = (
    object: THREE.Object3D,
    offsetPos: [number, number, number],
    offsetRot: [number, number, number],
  ) => {
    burstPieces.push({
      object,
      homePos: object.position.clone(),
      homeRot: object.rotation.clone(),
      offsetPos: new THREE.Vector3(...offsetPos),
      offsetRot: new THREE.Vector3(...offsetRot),
    });
  };

  const gradientRimMat = registerMat(createPortalGradientMaterial({ emissiveBoost: 1.38 }));
  const gradientBevelMat = registerMat(createPortalGradientMaterial({ emissiveBoost: 0.96 }));
  const obsidianMat = registerMat(createObsidianFaceMaterial());
  const medallionMat = registerMat(createMedallionMaterial());
  const visorTex = registerTex(createVisorGlassTexture());
  const auraTex = registerTex(createBacklightAuraTexture());
  const moteTex = registerTex(createGlowDotTexture());

  const visorFrontMat = registerMat(
    new THREE.MeshBasicMaterial({
      map: visorTex,
    }),
  );
  const darkMetalMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: "#090f24",
      roughness: 0.28,
      metalness: 0.86,
    }),
  );
  const cyanOutlineMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: "#52efff",
      emissive: "#22d6ff",
      emissiveIntensity: 1.28,
      roughness: 0.16,
      metalness: 0.28,
    }),
  );
  const scriptMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: "#b4f5ff",
      emissive: "#32d4ff",
      emissiveIntensity: 1.15,
      roughness: 0.14,
      metalness: 0.22,
    }),
  );
  const scriptBackingMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: "#030714",
      transparent: true,
      opacity: 0.8,
    }),
  );
  const hudCyanMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: "#3ce2ff",
      transparent: true,
      opacity: 0.45,
    }),
  );
  const hudMagentaMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: "#ee42a8",
      transparent: true,
      opacity: 0.36,
    }),
  );
  const auraMat = registerMat(
    new THREE.MeshBasicMaterial({
      map: auraTex,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  if (gilded) {
    for (const mat of [gradientRimMat, gradientBevelMat, obsidianMat, medallionMat]) {
      mat.defines = { ...mat.defines, GILDED: 1 };
      mat.uniforms.uCyan.value.set("#ffe299");
      mat.uniforms.uMagenta.value.set("#fff1c5");
    }
    for (const mat of [gradientRimMat, gradientBevelMat]) mat.uniforms.uIndigo.value.set("#e59742");
    medallionMat.uniforms.uCenter.value.set("#a2293d");
    medallionMat.uniforms.uEdge.value.set("#580e24");
    auraMat.color.set("#ffc030");
    visorFrontMat.color.set("#ffb339");
    darkMetalMat.color.set("#7d3913");
    cyanOutlineMat.color.set("#ffd28a");
    cyanOutlineMat.emissive.set("#d18733");
    scriptMat.color.set("#fff4d1");
    scriptMat.emissive.set("#ffeac0");
    scriptBackingMat.color.set("#3a0711");
    hudCyanMat.color.set("#fcd48a");
    hudMagentaMat.color.set("#d5994e");
  }

  // 1. Optional circular velvet obsidian medallion + segmented AR HUD gimbal rings
  let outerHudGroup: THREE.Group | null = null;
  let innerHudGroup: THREE.Group | null = null;
  if (showMedallion) {
    const faceGeo = registerGeo(new THREE.CircleGeometry(2.44, 96));
    const faceMesh = new THREE.Mesh(faceGeo, medallionMat);
    faceMesh.position.z = -0.28;
    group.add(faceMesh);

    const rimBodyGeo = registerGeo(new THREE.CylinderGeometry(2.44, 2.44, 0.16, 96, 1, true));
    rimBodyGeo.rotateX(Math.PI / 2);
    const rimBody = new THREE.Mesh(rimBodyGeo, darkMetalMat);
    rimBody.position.set(0, 0, -0.36);
    group.add(rimBody);

    const haloGeo = registerGeo(new THREE.TorusGeometry(2.46, 0.038, 16, 144));
    const halo = new THREE.Mesh(haloGeo, gradientRimMat);
    halo.position.z = -0.27;
    group.add(halo);

    // Outer segmented cyan AR gimbal ring with radial tick marks
    outerHudGroup = new THREE.Group();
    outerHudGroup.position.z = -0.32;
    outerHudGroup.rotation.set(0.28, -0.20, 0);
    for (const startAngle of [0.15, 2.25, 4.35]) {
      const arcGeo = registerGeo(new THREE.TorusGeometry(2.70, 0.014, 8, 48, 1.55));
      const arc = new THREE.Mesh(arcGeo, hudCyanMat);
      arc.rotation.z = startAngle;
      outerHudGroup.add(arc);
    }
    const tickGeo = registerGeo(new THREE.BoxGeometry(0.085, 0.014, 0.008));
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const tick = new THREE.Mesh(tickGeo, i % 3 === 0 ? cyanOutlineMat : hudCyanMat);
      const r = i % 3 === 0 ? 2.66 : 2.70;
      tick.position.set(Math.cos(ang) * r, Math.sin(ang) * r, 0);
      tick.rotation.z = ang;
      outerHudGroup.add(tick);
    }
    group.add(outerHudGroup);

    // Inner segmented magenta orbital arcs
    innerHudGroup = new THREE.Group();
    innerHudGroup.position.z = -0.36;
    innerHudGroup.rotation.set(-0.24, 0.34, 0.38);
    for (const startAngle of [0.4, 3.55]) {
      const arcGeo = registerGeo(new THREE.TorusGeometry(2.90, 0.011, 8, 64, 2.1));
      const arc = new THREE.Mesh(arcGeo, hudMagentaMat);
      arc.rotation.z = startAngle;
      innerHudGroup.add(arc);
    }
    group.add(innerHudGroup);
  }

  // 2. Monogram group (`X`, `R`, VR Headset + strap, volumetric aura, brush `xplor`)
  const monogram = new THREE.Group();
  monogram.position.set(-0.08, 0.04, 0.0);
  monogram.scale.setScalar(showMedallion ? 0.90 : 1.0);
  group.add(monogram);

  // Additive neon backlight aura plane sitting right behind the monogram
  const auraPlane = new THREE.Mesh(registerGeo(new THREE.PlaneGeometry(5.2, 2.8)), auraMat);
  auraPlane.position.set(0.02, 0.0, -0.22);
  monogram.add(auraPlane);

  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.036,
    bevelSize: 0.028,
    bevelSegments: 4,
    curveSegments: 32,
  };

  const makeOutlinedLetter = (shape: THREE.Shape, name: string): THREE.Group => {
    const letter = new THREE.Group();
    letter.name = name;
    const bodyGeo = registerGeo(new THREE.ExtrudeGeometry(shape, extrudeSettings));
    const body = new THREE.Mesh(bodyGeo, [obsidianMat, gradientBevelMat]);
    body.position.z = -0.12;
    letter.add(body);

    for (const tubeGeo of buildContourTubes(shape, 0.16, 0.028, 72)) {
      letter.add(new THREE.Mesh(registerGeo(tubeGeo), gradientRimMat));
    }
    for (const tubeGeo of buildContourTubes(shape, -0.16, 0.02, 48)) {
      letter.add(new THREE.Mesh(registerGeo(tubeGeo), gradientBevelMat));
    }
    return letter;
  };

  const letterX = makeOutlinedLetter(createXShape(), "letter-X");
  monogram.add(letterX);
  trackBurst(letterX, [-0.55, 0.22, -0.18], [-0.14, 0.24, 0.12]);

  const letterR = makeOutlinedLetter(createRShape(), "letter-R");
  monogram.add(letterR);
  trackBurst(letterR, [0.72, -0.12, -0.12], [0.16, -0.26, -0.10]);

  // 3. Sculpted VR Headset + Beveled Flat Ribbon Strap
  const headsetGroup = new THREE.Group();
  headsetGroup.name = "vr-headset";
  monogram.add(headsetGroup);
  trackBurst(headsetGroup, [-0.95, 0.42, 0.58], [0.12, -0.35, 0.18]);

  // Flat beveled ribbon strap extruded along the S-curve profile (sleeker than a round tube)
  const strapSpine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.00, 0.56, 0.02),
    new THREE.Vector3(-1.22, 0.89, 0.03),
    new THREE.Vector3(-1.60, 0.90, 0.04),
    new THREE.Vector3(-1.76, 0.58, 0.05),
    new THREE.Vector3(-1.74, 0.26, 0.06),
  ]);
  const strapRibbonGeo = registerGeo(
    buildTaperedTubeGeometry(strapSpine, 48, 12, (t) => {
      // Flat sculptural taper slightly thicker across top arch
      return 0.072 + Math.sin(t * Math.PI) * 0.024;
    }),
  );
  const strapRibbon = new THREE.Mesh(strapRibbonGeo, darkMetalMat);
  strapRibbon.scale.set(1, 1, 0.62); // Flatten Z slightly to feel like a sleek head strap
  headsetGroup.add(strapRibbon);

  // Dual glowing cyan contour rails along outer & inner edges of strap
  const strapRimOuter = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.02, 0.61, 0.078),
    new THREE.Vector3(-1.24, 0.94, 0.088),
    new THREE.Vector3(-1.62, 0.95, 0.098),
    new THREE.Vector3(-1.81, 0.60, 0.108),
    new THREE.Vector3(-1.79, 0.28, 0.118),
  ]);
  headsetGroup.add(
    new THREE.Mesh(registerGeo(new THREE.TubeGeometry(strapRimOuter, 44, 0.02, 8, false)), cyanOutlineMat),
  );
  const strapRimInner = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.06, 0.51, 0.072),
    new THREE.Vector3(-1.26, 0.81, 0.082),
    new THREE.Vector3(-1.55, 0.81, 0.092),
    new THREE.Vector3(-1.68, 0.54, 0.102),
    new THREE.Vector3(-1.67, 0.28, 0.112),
  ]);
  headsetGroup.add(
    new THREE.Mesh(registerGeo(new THREE.TubeGeometry(strapRimInner, 40, 0.013, 8, false)), cyanOutlineMat),
  );

  // Lower right headband bridge linking behind visor to `X` waist
  const lowerStrap = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.24, 0.14, -0.02),
    new THREE.Vector3(-0.98, 0.18, -0.03),
    new THREE.Vector3(-0.85, 0.28, -0.01),
  ]);
  headsetGroup.add(
    new THREE.Mesh(registerGeo(new THREE.TubeGeometry(lowerStrap, 20, 0.048, 10, false)), darkMetalMat),
  );

  // Authentic nose-bridge VR visor pivot group
  const visorPivot = new THREE.Group();
  visorPivot.position.set(-1.62, 0.15, 0.09);
  visorPivot.rotation.set(0.05, 0.22, 0.02);
  headsetGroup.add(visorPivot);

  const visorShape = createVrVisorShape();
  const visorBodyGeo = registerGeo(
    new THREE.ExtrudeGeometry(visorShape, {
      depth: 0.30,
      bevelEnabled: true,
      bevelThickness: 0.052,
      bevelSize: 0.036,
      bevelSegments: 5,
      curveSegments: 28,
    }),
  );
  const visorBody = new THREE.Mesh(visorBodyGeo, [obsidianMat, gradientBevelMat]);
  visorBody.position.z = -0.15;
  visorPivot.add(visorBody);

  // Front smoked-glass visor faceplate with dual subtle XR lens halos & studio reflection
  const visorFaceGeo = registerGeo(new THREE.ShapeGeometry(visorShape, 28));
  // Normalize UVs cleanly across visor bounding box
  const posAttr = visorFaceGeo.attributes.position;
  const uvArr = new Float32Array(posAttr.count * 2);
  for (let i = 0; i < posAttr.count; i++) {
    uvArr[i * 2] = (posAttr.getX(i) + 0.49) / 0.98;
    uvArr[i * 2 + 1] = (posAttr.getY(i) + 0.25) / 0.55;
  }
  visorFaceGeo.setAttribute("uv", new THREE.BufferAttribute(uvArr, 2));
  const visorFace = new THREE.Mesh(visorFaceGeo, visorFrontMat);
  visorFace.position.z = 0.204;
  visorFace.scale.set(0.95, 0.93, 1);
  visorPivot.add(visorFace);

  // Crisp glowing perimeter bezel hugging the nose-bridge visor front & back
  for (const tubeGeo of buildContourTubes(visorShape, 0.205, 0.025, 64)) {
    visorPivot.add(new THREE.Mesh(registerGeo(tubeGeo), cyanOutlineMat));
  }
  for (const tubeGeo of buildContourTubes(visorShape, -0.202, 0.018, 48)) {
    visorPivot.add(new THREE.Mesh(registerGeo(tubeGeo), gradientBevelMat));
  }

  // Side temple ear hinge attached flush to right edge of visor
  const hingeGeo = registerGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.13, 24));
  hingeGeo.rotateZ(Math.PI / 2);
  const hinge = new THREE.Mesh(hingeGeo, darkMetalMat);
  hinge.position.set(0.52, 0.02, -0.02);
  visorPivot.add(hinge);

  const hingeRingGeo = registerGeo(new THREE.TorusGeometry(0.13, 0.016, 10, 32));
  hingeRingGeo.rotateY(Math.PI / 2);
  const hingeRing = new THREE.Mesh(hingeRingGeo, cyanOutlineMat);
  hingeRing.position.set(0.585, 0.02, -0.02);
  visorPivot.add(hingeRing);

  // 4. Floating foreground tapered 3D brush-calligraphy `xplor` wordmark
  const scriptGroup = new THREE.Group();
  scriptGroup.name = "xplor-brush-script-3d";
  scriptGroup.position.set(0.02, 0.02, 0.42);
  for (const stroke of createXplorBrushStrokes()) {
    const frontGeo = registerGeo(
      buildTaperedTubeGeometry(stroke.curve, 48, 12, (t) => {
        const taper =
          Math.pow(Math.sin(t * Math.PI), 0.55) * (1 - 0.18 * Math.abs(t - 0.5));
        const endBias =
          (1 - t) * stroke.taperStart + t * stroke.taperEnd;
        return stroke.baseRadius * (endBias + (1 - Math.max(stroke.taperStart, stroke.taperEnd)) * taper);
      }),
    );
    scriptGroup.add(new THREE.Mesh(frontGeo, scriptMat));

    const backGeo = registerGeo(
      buildTaperedTubeGeometry(stroke.curve, 36, 8, (t) => {
        const taper = Math.pow(Math.sin(t * Math.PI), 0.45);
        return stroke.baseRadius * 1.48 * (0.45 + 0.55 * taper);
      }),
    );
    const backing = new THREE.Mesh(backGeo, scriptBackingMat);
    backing.position.z = -0.04;
    scriptGroup.add(backing);
  }
  monogram.add(scriptGroup);
  trackBurst(scriptGroup, [0.08, -0.26, 0.92], [-0.12, 0.06, -0.06]);

  // 5. Drifting XR portal dust motes (cyan, indigo, magenta)
  const moteCount = 72;
  const rand = mulberry32(202607);
  const motePositions = new Float32Array(moteCount * 3);
  const moteBasePositions = new Float32Array(moteCount * 3);
  const moteColors = new Float32Array(moteCount * 3);
  const motePhases = new Float32Array(moteCount);

  const cCyan = new THREE.Color(gilded ? "#ffcc78" : "#3cf0ff");
  const cIndigo = new THREE.Color(gilded ? "#fff4bd" : "#735cff");
  const cMagenta = new THREE.Color(gilded ? "#ef9138" : "#ff4db4");

  for (let i = 0; i < moteCount; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = (showMedallion ? 1.9 : 1.5) + rand() * 1.55;
    const x = Math.cos(angle) * radius * (showMedallion ? 1.0 : 1.35);
    const y = Math.sin(angle) * radius * (showMedallion ? 0.95 : 0.8);
    const z = (rand() - 0.35) * 1.8;

    motePositions[i * 3] = x;
    motePositions[i * 3 + 1] = y;
    motePositions[i * 3 + 2] = z;
    moteBasePositions[i * 3] = x;
    moteBasePositions[i * 3 + 1] = y;
    moteBasePositions[i * 3 + 2] = z;
    motePhases[i] = rand() * Math.PI * 2;

    const palettePick = x < -0.5 ? cCyan : x > 0.5 ? cMagenta : cIndigo;
    moteColors[i * 3] = palettePick.r;
    moteColors[i * 3 + 1] = palettePick.g;
    moteColors[i * 3 + 2] = palettePick.b;
  }

  const moteGeo = registerGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
  moteGeo.setAttribute("color", new THREE.BufferAttribute(moteColors, 3));

  const moteMat = registerMat(
    new THREE.PointsMaterial({
      size: 0.14,
      map: moteTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  const update = (
    elapsed: number,
    delta: number,
    opts?: { reducedMotion?: boolean; pulse?: number; burst?: number },
  ) => {
    const pulse = opts?.pulse ?? 0;
    const burst = opts?.reducedMotion ? 0 : (opts?.burst ?? 0);

    gradientRimMat.uniforms.uPulse.value = pulse;
    gradientBevelMat.uniforms.uPulse.value = pulse * 0.72;
    medallionMat.uniforms.uPulse.value = pulse;
    auraMat.opacity = 0.62 + pulse * 0.34;

    // Apply click-to-burst scatter/reassemble offsets smoothly
    const easeBurst = Math.sin(Math.min(1, Math.max(0, burst)) * Math.PI);
    for (const p of burstPieces) {
      p.object.position.copy(p.homePos).addScaledVector(p.offsetPos, easeBurst);
      p.object.rotation.set(
        p.homeRot.x + p.offsetRot.x * easeBurst,
        p.homeRot.y + p.offsetRot.y * easeBurst,
        p.homeRot.z + p.offsetRot.z * easeBurst,
      );
    }

    if (!opts?.reducedMotion) {
      gradientRimMat.uniforms.uTime.value = elapsed;
      gradientBevelMat.uniforms.uTime.value = elapsed;
      monogram.position.y = 0.04 + Math.sin(elapsed * 1.15) * 0.045;
      if (outerHudGroup) outerHudGroup.rotation.z += delta * 0.14;
      if (innerHudGroup) innerHudGroup.rotation.z -= delta * 0.10;

      const pos = moteGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < moteCount; i++) {
        const ph = motePhases[i];
        const bx = moteBasePositions[i * 3];
        const by = moteBasePositions[i * 3 + 1];
        const bz = moteBasePositions[i * 3 + 2];
        const expand = 1 + easeBurst * 0.42;
        pos.setXYZ(
          i,
          bx * expand + Math.sin(elapsed * 0.55 + ph) * 0.08,
          by * expand + Math.cos(elapsed * 0.48 + ph * 1.3) * 0.08,
          bz + Math.sin(elapsed * 0.4 + ph * 0.7) * 0.12,
        );
      }
      pos.needsUpdate = true;
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const t of textures) t.dispose();
  };

  return { group, update, dispose };
}

function LogoSceneContent({
  gilded,
  showMedallion,
  interactive,
  reducedMotion,
  burstTrigger = 0,
}: {
  gilded: boolean;
  showMedallion: boolean;
  interactive: boolean;
  reducedMotion: boolean;
  burstTrigger?: number;
}) {
  const rig = useMemo(() => buildXplorLogoRig({ showMedallion, gilded }), [showMedallion, gilded]);
  const tiltRef = useRef<THREE.Group>(null);
  const targetRot = useRef({ x: 0, y: 0 });
  const pulseRef = useRef(0);
  const burstRef = useRef(0);
  const prevTriggerRef = useRef(burstTrigger);

  useEffect(() => {
    if (burstTrigger !== prevTriggerRef.current) {
      prevTriggerRef.current = burstTrigger;
      if (!reducedMotion) {
        pulseRef.current = 1;
        burstRef.current = 1;
      }
    }
  }, [burstTrigger, reducedMotion]);

  useEffect(() => {
    return () => {
      rig.dispose();
    };
  }, [rig]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    if (pulseRef.current > 0) {
      pulseRef.current = Math.max(0, pulseRef.current - delta * 1.15);
    }
    if (burstRef.current > 0) {
      burstRef.current = Math.max(0, burstRef.current - delta * 1.05);
    }

    rig.update(state.clock.elapsedTime, delta, {
      reducedMotion,
      pulse: pulseRef.current,
      burst: burstRef.current,
    });

    if (tiltRef.current) {
      if (interactive && !reducedMotion) {
        targetRot.current.y = state.pointer.x * 0.30;
        targetRot.current.x = -state.pointer.y * 0.22;
      } else {
        targetRot.current.x = 0;
        targetRot.current.y = 0;
      }
      tiltRef.current.rotation.x = THREE.MathUtils.lerp(
        tiltRef.current.rotation.x,
        targetRot.current.x,
        1 - Math.exp(-delta * 6),
      );
      tiltRef.current.rotation.y = THREE.MathUtils.lerp(
        tiltRef.current.rotation.y,
        targetRot.current.y,
        1 - Math.exp(-delta * 6),
      );
    }
  });

  return (
    <>
      <ambientLight intensity={0.48} color="#dcebff" />
      <directionalLight position={[-4.5, 5.2, 5]} intensity={1.9} color="#9eeeff" />
      <directionalLight position={[4.8, 2.0, 3.2]} intensity={1.65} color="#ff85cb" />
      <pointLight position={[0, -2.5, 2.8]} intensity={1.0} color="#6044ff" distance={9} />

      <Environment resolution={128} frames={1}>
        <Lightformer
          form="ring"
          intensity={2.2}
          color="#5ae8ff"
          scale={5}
          position={[-3.5, 1.5, 2]}
          rotation={[0, 0.9, 0]}
        />
        <Lightformer
          form="ring"
          intensity={2.0}
          color="#ff5fb4"
          scale={5}
          position={[3.5, -0.5, 2]}
          rotation={[0, -0.9, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#ffffff"
          scale={[6, 1.8, 1]}
          position={[0, 4.5, 2.5]}
          rotation={[0.9, 0, 0]}
        />
      </Environment>

      <group
        ref={tiltRef}
        onClick={() => {
          if (interactive && !reducedMotion) {
            pulseRef.current = 1;
            burstRef.current = 1;
          }
        }}
      >
        <primitive object={rig.group} />
      </group>
    </>
  );
}

export function XplorLogo3D({
  gilded = false,
  showMedallion = true,
  interactive = true,
  reducedMotion = false,
  burstTrigger = 0,
  className,
  onWebGLFail,
}: XplorLogo3DProps) {
  const [webglFailed, setWebglFailed] = useState(false);

  if (webglFailed) {
    return (
      <div
        className={className}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: "100%",
        }}
      >
        <img
          src="/xplor-logo.png"
          alt="XploR XR"
          style={{ filter: gilded ? "grayscale(1) sepia(1)" : undefined, width: "68%", height: "auto", objectFit: "contain" }}
        />
      </div>
    );
  }

  return (
    <div
      className={className}
      style={{
        width: "100%",
        height: "100%",
        cursor: interactive ? "pointer" : "default",
      }}
    >
      <Canvas
        frameloop={reducedMotion ? "demand" : "always"}
        dpr={[1, 2]}
        camera={{ position: [0, 0, showMedallion ? 9.6 : 6.9], fov: 36 }}
        gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          const dom = gl.domElement;
          dom.addEventListener(
            "webglcontextlost",
            (event) => {
              event.preventDefault();
              setWebglFailed(true);
              onWebGLFail?.();
            },
            { once: true },
          );
        }}
      >
        <LogoSceneContent
          gilded={gilded}
          showMedallion={showMedallion}
          interactive={interactive}
          reducedMotion={reducedMotion}
          burstTrigger={burstTrigger}
        />
      </Canvas>
    </div>
  );
}
