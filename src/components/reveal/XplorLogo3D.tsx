"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";

/**
 * Standalone 3D XploR XR Logo (v2 — NOT yet wired into `/` live landing page).
 *
 * Visual anatomy faithfully matched to `public/xplor-logo.png`:
 * - Bold italic `XR` monogram with dark anodized obsidian faces & glowing neon bevel rim
 * - Horizontal portal gradient: electric cyan (#2ce8ff) -> royal indigo (#5c44e8) -> neon magenta (#e8389c)
 * - Sculpted 3D VR headset + sweeping S-curve ribbon strap perched on the upper-left shoulder of `X`
 * - Floating silky 3D neon-script `Xplor` wordmark hovering slightly in front for crisp parallax
 * - Optional matte-velvet obsidian circular portal medallion & ultra-thin AR gimbal rings
 *
 * Zero external asset fetches (100% procedural Three.js geometry + GLSL shaders).
 */

export interface XplorLogo3DProps {
  /** Show the circular dark portal badge & subtle AR rings behind the monogram. */
  showMedallion?: boolean;
  /** Enable pointer hover parallax and tap/click portal pulse. */
  interactive?: boolean;
  /** Disable idle bobbing / ring rotation / shimmer when true. */
  reducedMotion?: boolean;
  /** Optional wrapper class name (sets size via width/height styles). */
  className?: string;
  /** Fallback callback if WebGL context cannot be created or is lost. */
  onWebGLFail?: () => void;
}

const LOGO_MIN_X = -2.25;
const LOGO_MAX_X = 2.2;

/**
 * Horizontal 3-stop portal gradient GLSL material (cyan -> indigo -> magenta)
 * with subtle Fresnel rim, studio top-left specular, ambient shimmer, and click pulse.
 */
function createPortalGradientMaterial(options?: {
  emissiveBoost?: number;
  opacity?: number;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: (options?.opacity ?? 1) < 1,
    uniforms: {
      uCyan: { value: new THREE.Color("#2ce8ff") },
      uIndigo: { value: new THREE.Color("#5a44f0") },
      uMagenta: { value: new THREE.Color("#ed389e") },
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uBoost: { value: options?.emissiveBoost ?? 1.28 },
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
        // Compute gradient across logo world-ish X so visor & letters share one continuous sweep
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
        float fresnel = pow(1.0 - ndotv, 2.1);

        vec3 L = normalize(vec3(-0.5, 0.78, 0.8));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 48.0) * 0.55;

        float sweepPos = fract(uTime * 0.12) * 1.8 - 0.4;
        float sweep = exp(-pow((vGradT - sweepPos) * 5.8, 2.0)) * 0.28;

        float pulseWave = uPulse * exp(-pow((vGradT - (1.0 - uPulse)) * 4.5, 2.0)) * 1.25;

        vec3 outCol = col * (uBoost + fresnel * 0.52 + sweep + pulseWave) + vec3(1.0, 0.98, 1.0) * (spec + pulseWave * 0.35);
        gl_FragColor = vec4(outCol, uOpacity);
      }
    `,
  });
}

/**
 * Glossy obsidian-glass face material matching the dark interior of the XploR XR monogram.
 */
function createObsidianFaceMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCyan: { value: new THREE.Color("#2ce8ff") },
      uMagenta: { value: new THREE.Color("#ed389e") },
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
        float fresnel = pow(1.0 - ndotv, 2.4);

        vec3 base = vec3(0.022, 0.036, 0.078);
        vec3 tint = mix(uCyan, uMagenta, smoothstep(0.12, 0.88, vGradT));

        vec3 L = normalize(vec3(-0.45, 0.82, 0.72));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 72.0) * 0.34;

        vec3 col = base + tint * (fresnel * 0.38 + 0.03) + vec3(0.85, 0.94, 1.0) * spec;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Velvety anodized circular badge material — avoids giant harsh specular glare at 3/4 angles.
 */
function createMedallionMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCenter: { value: new THREE.Color("#0d132e") },
      uEdge: { value: new THREE.Color("#04060d") },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocalXY;
      void main() {
        vLocalXY = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uCenter;
      uniform vec3 uEdge;
      varying vec2 vLocalXY;
      void main() {
        float d = clamp(length(vLocalXY) / 2.48, 0.0, 1.0);
        vec3 col = mix(uCenter, uEdge, smoothstep(0.1, 1.0, d));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createRoundedRectShape(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): THREE.Shape {
  const s = new THREE.Shape();
  const r = Math.min(radius, width / 2, height / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + height - r);
  s.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  s.lineTo(x + r, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * Closed TubeGeometry perimeter outline tracing a 2D Shape (and optional holes)
 * at a local Z offset, creating the signature crisp neon bevel rim.
 */
function buildContourTubes(
  shape: THREE.Shape,
  zOffset: number,
  tubeRadius: number,
  divisions = 64,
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
    addCurvePath(hole.getPoints(Math.max(36, Math.round(divisions * 0.7))));
  }
  return geometries;
}

/**
 * Bold italic `X` shape matched to `public/xplor-logo.png`, cleanly separated from `R`.
 */
function createXShape(): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-1.58, -0.90); // BL outer
  s.lineTo(-1.14, -0.90); // BL inner
  s.lineTo(-0.56, -0.20); // bottom crotch
  s.lineTo(-0.22, -0.90); // BR inner
  s.lineTo(0.16, -0.90); // BR outer (clean gap before R!)
  s.lineTo(-0.32, 0.06); // right waist
  s.lineTo(0.46, 0.94); // TR outer
  s.lineTo(0.02, 0.94); // TR inner
  s.lineTo(-0.53, 0.28); // top crotch
  s.lineTo(-0.85, 0.86); // TL inner
  s.lineTo(-1.22, 0.86); // TL outer
  s.lineTo(-0.76, 0.05); // left waist
  s.closePath();
  return s;
}

/**
 * Bold italic `R` shape with smooth curved bowl & counter hole, offset slightly right for crisp separation.
 */
function createRShape(): THREE.Shape {
  const ox = 0.16;
  const s = new THREE.Shape();
  s.moveTo(0.16 + ox, -0.90); // left stem BL
  s.lineTo(0.56 + ox, -0.90); // left stem BR
  s.lineTo(0.84 + ox, -0.02); // inner leg crotch L
  s.lineTo(1.22 + ox, -0.02); // inner leg crotch R
  s.lineTo(1.48 + ox, -0.90); // right leg BL
  s.lineTo(1.92 + ox, -0.90); // right leg BR
  s.lineTo(1.58 + ox, 0.04); // outer waist below bowl
  s.bezierCurveTo(1.94 + ox, 0.15, 2.08 + ox, 0.43, 2.04 + ox, 0.66); // bowl outer curve
  s.bezierCurveTo(2.00 + ox, 0.87, 1.78 + ox, 0.94, 1.44 + ox, 0.94); // bowl top right
  s.lineTo(0.68 + ox, 0.94); // top-left corner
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

/**
 * Smooth flowing 3D calligraphic curves for the foreground `Xplor` wordmark.
 */
function createXplorScriptCurves(): THREE.CatmullRomCurve3[] {
  const make = (pts: Array<[number, number]>) =>
    new THREE.CatmullRomCurve3(
      pts.map(([x, y]) => new THREE.Vector3(x, y, 0)),
      false,
      "centripetal",
      0.5,
    );

  return [
    // `x` down-right stroke
    make([
      [-0.78, -0.44],
      [-0.62, -0.34],
      [-0.46, -0.56],
      [-0.32, -0.60],
    ]),
    // `x` sweeping up-right cross stroke
    make([
      [-0.84, -0.72],
      [-0.58, -0.48],
      [-0.28, -0.28],
    ]),
    // `p` descender leaning gracefully
    make([
      [-0.22, -0.26],
      [-0.30, -0.56],
      [-0.42, -0.94],
    ]),
    // `p` rounded loop continuing into `l`
    make([
      [-0.25, -0.40],
      [-0.08, -0.24],
      [0.06, -0.34],
      [-0.04, -0.55],
      [-0.22, -0.54],
      [0.08, -0.40],
    ]),
    // `l` tall flowing italic loop
    make([
      [0.08, -0.40],
      [0.32, -0.02],
      [0.44, 0.34],
      [0.36, 0.42],
      [0.24, 0.14],
      [0.16, -0.46],
      [0.28, -0.56],
      [0.44, -0.42],
    ]),
    // `o` smooth oval
    make([
      [0.54, -0.28],
      [0.42, -0.38],
      [0.44, -0.53],
      [0.60, -0.54],
      [0.68, -0.40],
      [0.58, -0.28],
      [0.46, -0.34],
    ]),
    // `r` crisp hook and trailing flourish
    make([
      [0.68, -0.36],
      [0.80, -0.26],
      [0.88, -0.30],
      [0.80, -0.50],
      [0.92, -0.56],
      [1.10, -0.42],
    ]),
  ];
}

export interface XplorLogoRig {
  group: THREE.Group;
  update: (elapsed: number, delta: number, options?: { reducedMotion?: boolean; pulse?: number }) => void;
  dispose: () => void;
}

/**
 * Pure Three.js factory building the complete 3D XploR XR logo rig.
 * Reusable in React Three Fiber, inside other scenes, or in standalone inspection harnesses.
 */
export function buildXplorLogoRig(options?: { showMedallion?: boolean }): XplorLogoRig {
  const showMedallion = options?.showMedallion ?? true;
  const group = new THREE.Group();
  group.name = "xplor-xr-logo-3d";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const registerGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const registerMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const gradientRimMat = registerMat(createPortalGradientMaterial({ emissiveBoost: 1.32 }));
  const gradientBevelMat = registerMat(createPortalGradientMaterial({ emissiveBoost: 0.96 }));
  const obsidianMat = registerMat(createObsidianFaceMaterial());
  const medallionMat = registerMat(createMedallionMaterial());
  const visorGlassMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: "#091834",
      emissive: "#0d3b66",
      emissiveIntensity: 0.42,
      roughness: 0.14,
      metalness: 0.85,
    }),
  );
  const scriptMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: "#9ef0ff",
      emissive: "#2ed2ff",
      emissiveIntensity: 1.05,
      roughness: 0.16,
      metalness: 0.25,
    }),
  );
  const scriptBackingMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: "#040814",
      transparent: true,
      opacity: 0.72,
    }),
  );
  const darkMetalMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: "#0a1026",
      roughness: 0.30,
      metalness: 0.82,
    }),
  );
  const cyanOutlineMat = registerMat(
    new THREE.MeshStandardMaterial({
      color: "#44ebff",
      emissive: "#22d4f5",
      emissiveIntensity: 1.22,
      roughness: 0.18,
      metalness: 0.3,
    }),
  );
  const ringCyanMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: "#38d8ff",
      transparent: true,
      opacity: 0.34,
    }),
  );
  const ringMagentaMat = registerMat(
    new THREE.MeshBasicMaterial({
      color: "#e83ca2",
      transparent: true,
      opacity: 0.26,
    }),
  );

  // 1. Optional circular velvety obsidian portal medallion & tilted AR gimbal rings
  let outerRing: THREE.Mesh | null = null;
  let innerRing: THREE.Mesh | null = null;
  if (showMedallion) {
    const faceGeo = registerGeo(new THREE.CircleGeometry(2.44, 72));
    const faceMesh = new THREE.Mesh(faceGeo, medallionMat);
    faceMesh.position.z = -0.26;
    group.add(faceMesh);

    const rimBodyGeo = registerGeo(new THREE.CylinderGeometry(2.44, 2.44, 0.14, 72, 1, true));
    rimBodyGeo.rotateX(Math.PI / 2);
    const rimBodyMesh = new THREE.Mesh(rimBodyGeo, darkMetalMat);
    rimBodyMesh.position.set(0, 0, -0.33);
    group.add(rimBodyMesh);

    const haloGeo = registerGeo(new THREE.TorusGeometry(2.46, 0.036, 16, 128));
    const halo = new THREE.Mesh(haloGeo, gradientRimMat);
    halo.position.z = -0.26;
    group.add(halo);

    outerRing = new THREE.Mesh(
      registerGeo(new THREE.TorusGeometry(2.68, 0.011, 10, 128)),
      ringCyanMat,
    );
    outerRing.position.z = -0.32;
    outerRing.rotation.set(0.30, -0.22, 0);
    group.add(outerRing);

    innerRing = new THREE.Mesh(
      registerGeo(new THREE.TorusGeometry(2.86, 0.008, 10, 128)),
      ringMagentaMat,
    );
    innerRing.position.z = -0.36;
    innerRing.rotation.set(-0.26, 0.34, 0.38);
    group.add(innerRing);
  }

  // 2. Monogram group (`X`, `R`, VR Headset + strap), centered cleanly inside badge
  const monogram = new THREE.Group();
  monogram.position.set(-0.08, 0.04, 0.0);
  monogram.scale.setScalar(showMedallion ? 0.92 : 1.0);
  group.add(monogram);

  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.028,
    bevelSegments: 4,
    curveSegments: 28,
  };

  const addOutlinedLetter = (shape: THREE.Shape) => {
    const bodyGeo = registerGeo(new THREE.ExtrudeGeometry(shape, extrudeSettings));
    const body = new THREE.Mesh(bodyGeo, [obsidianMat, gradientBevelMat]);
    body.position.z = -0.12;
    monogram.add(body);

    // Front glowing neon rim tube
    for (const tubeGeo of buildContourTubes(shape, 0.16, 0.028, 64)) {
      monogram.add(new THREE.Mesh(registerGeo(tubeGeo), gradientRimMat));
    }
    // Back neon rim tube for depth in 3/4 views
    for (const tubeGeo of buildContourTubes(shape, -0.16, 0.02, 48)) {
      monogram.add(new THREE.Mesh(registerGeo(tubeGeo), gradientBevelMat));
    }
  };

  addOutlinedLetter(createXShape());
  addOutlinedLetter(createRShape());

  // 3. Sculpted 3D VR Headset & Sweeping Ribbon Strap (child group guarantees exact bezel alignment)
  const headsetGroup = new THREE.Group();
  monogram.add(headsetGroup);

  const strapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.02, 0.58, 0.02),
    new THREE.Vector3(-1.24, 0.88, 0.03),
    new THREE.Vector3(-1.58, 0.88, 0.04),
    new THREE.Vector3(-1.74, 0.58, 0.05),
    new THREE.Vector3(-1.72, 0.26, 0.06),
  ]);
  headsetGroup.add(
    new THREE.Mesh(
      registerGeo(new THREE.TubeGeometry(strapCurve, 44, 0.082, 12, false)),
      darkMetalMat,
    ),
  );
  // Crisp front cyan rim along upper sweep of strap
  const strapRimFront = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.04, 0.62, 0.105),
    new THREE.Vector3(-1.25, 0.92, 0.115),
    new THREE.Vector3(-1.60, 0.92, 0.125),
    new THREE.Vector3(-1.77, 0.60, 0.135),
    new THREE.Vector3(-1.75, 0.28, 0.145),
  ]);
  headsetGroup.add(
    new THREE.Mesh(
      registerGeo(new THREE.TubeGeometry(strapRimFront, 40, 0.022, 8, false)),
      cyanOutlineMat,
    ),
  );
  // Crisp inner cyan highlight along lower curve of strap
  const strapRimInner = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.06, 0.54, 0.095),
    new THREE.Vector3(-1.26, 0.81, 0.105),
    new THREE.Vector3(-1.54, 0.81, 0.115),
    new THREE.Vector3(-1.66, 0.55, 0.125),
    new THREE.Vector3(-1.65, 0.28, 0.135),
  ]);
  headsetGroup.add(
    new THREE.Mesh(
      registerGeo(new THREE.TubeGeometry(strapRimInner, 36, 0.014, 8, false)),
      cyanOutlineMat,
    ),
  );

  // Lower right headband bridge hooking toward X waist
  const lowerStrapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-1.26, 0.14, -0.01),
    new THREE.Vector3(-1.00, 0.18, -0.02),
    new THREE.Vector3(-0.88, 0.28, 0.0),
  ]);
  headsetGroup.add(
    new THREE.Mesh(
      registerGeo(new THREE.TubeGeometry(lowerStrapCurve, 20, 0.05, 10, false)),
      darkMetalMat,
    ),
  );

  // Local visor assembly so shell, glossy front glass, and neon bezel tube lock together perfectly
  const visorPivot = new THREE.Group();
  visorPivot.position.set(-1.60, 0.15, 0.08);
  visorPivot.rotation.set(0.05, 0.24, 0.02);
  headsetGroup.add(visorPivot);

  const visorShape = createRoundedRectShape(-0.46, -0.26, 0.92, 0.52, 0.17);
  const visorGeo = registerGeo(
    new THREE.ExtrudeGeometry(visorShape, {
      depth: 0.30,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.036,
      bevelSegments: 5,
      curveSegments: 24,
    }),
  );
  const visorBody = new THREE.Mesh(visorGeo, [visorGlassMat, gradientBevelMat]);
  visorBody.position.z = -0.15;
  visorPivot.add(visorBody);

  // Exact front & back neon bezel contour tubes aligned to visor local space
  for (const tubeGeo of buildContourTubes(visorShape, 0.20, 0.026, 56)) {
    visorPivot.add(new THREE.Mesh(registerGeo(tubeGeo), cyanOutlineMat));
  }
  for (const tubeGeo of buildContourTubes(visorShape, -0.20, 0.018, 44)) {
    visorPivot.add(new THREE.Mesh(registerGeo(tubeGeo), gradientBevelMat));
  }

  // Subtle curved glossy visor inner frame highlight
  const innerVisorShape = createRoundedRectShape(-0.37, -0.18, 0.74, 0.36, 0.12);
  for (const tubeGeo of buildContourTubes(innerVisorShape, 0.208, 0.011, 40)) {
    visorPivot.add(new THREE.Mesh(registerGeo(tubeGeo), ringCyanMat));
  }

  // Side temple ear hinge attached to visor right edge
  const hingeGeo = registerGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.12, 24));
  hingeGeo.rotateZ(Math.PI / 2);
  const hinge = new THREE.Mesh(hingeGeo, darkMetalMat);
  hinge.position.set(0.50, 0.01, -0.02);
  visorPivot.add(hinge);

  const hingeRingGeo = registerGeo(new THREE.TorusGeometry(0.13, 0.016, 10, 32));
  hingeRingGeo.rotateY(Math.PI / 2);
  const hingeRing = new THREE.Mesh(hingeRingGeo, cyanOutlineMat);
  hingeRing.position.set(0.56, 0.01, -0.02);
  visorPivot.add(hingeRing);

  // 4. Floating foreground 3D cursive `Xplor` neon-script wordmark + dark contrast backing
  const scriptGroup = new THREE.Group();
  scriptGroup.name = "xplor-script-3d";
  scriptGroup.position.set(0.02, 0.02, 0.38);
  for (const curve of createXplorScriptCurves()) {
    scriptGroup.add(
      new THREE.Mesh(
        registerGeo(new THREE.TubeGeometry(curve, 44, 0.036, 12, false)),
        scriptMat,
      ),
    );
    const backing = new THREE.Mesh(
      registerGeo(new THREE.TubeGeometry(curve, 36, 0.058, 8, false)),
      scriptBackingMat,
    );
    backing.position.z = -0.036;
    scriptGroup.add(backing);
  }
  monogram.add(scriptGroup);

  const update = (
    elapsed: number,
    delta: number,
    opts?: { reducedMotion?: boolean; pulse?: number },
  ) => {
    const pulse = opts?.pulse ?? 0;
    gradientRimMat.uniforms.uPulse.value = pulse;
    gradientBevelMat.uniforms.uPulse.value = pulse * 0.72;

    if (!opts?.reducedMotion) {
      gradientRimMat.uniforms.uTime.value = elapsed;
      gradientBevelMat.uniforms.uTime.value = elapsed;
      monogram.position.y = 0.04 + Math.sin(elapsed * 1.15) * 0.045;
      if (outerRing) outerRing.rotation.z += delta * 0.18;
      if (innerRing) innerRing.rotation.z -= delta * 0.13;
    }
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { group, update, dispose };
}

function LogoSceneContent({
  showMedallion,
  interactive,
  reducedMotion,
}: {
  showMedallion: boolean;
  interactive: boolean;
  reducedMotion: boolean;
}) {
  const rig = useMemo(() => buildXplorLogoRig({ showMedallion }), [showMedallion]);
  const tiltRef = useRef<THREE.Group>(null);
  const targetRot = useRef({ x: 0, y: 0 });
  const pulseRef = useRef(0);

  useEffect(() => {
    return () => {
      rig.dispose();
    };
  }, [rig]);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    if (pulseRef.current > 0) {
      pulseRef.current = Math.max(0, pulseRef.current - delta * 1.25);
    }

    rig.update(state.clock.elapsedTime, delta, {
      reducedMotion,
      pulse: pulseRef.current,
    });

    if (tiltRef.current) {
      if (interactive && !reducedMotion) {
        targetRot.current.y = state.pointer.x * 0.28;
        targetRot.current.x = -state.pointer.y * 0.20;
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
      <directionalLight position={[4.8, 2.0, 3.2]} intensity={1.6} color="#ff85cb" />
      <pointLight position={[0, -2.5, 2.8]} intensity={0.9} color="#5e44e8" distance={9} />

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
          if (interactive) pulseRef.current = 1;
        }}
      >
        <primitive object={rig.group} />
      </group>
    </>
  );
}

export function XplorLogo3D({
  showMedallion = true,
  interactive = true,
  reducedMotion = false,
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
          style={{ width: "68%", height: "auto", objectFit: "contain" }}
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
      title={interactive ? "Move cursor to tilt · Click to pulse" : "XploR XR"}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, showMedallion ? 9.4 : 6.8], fov: 36 }}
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
          showMedallion={showMedallion}
          interactive={interactive}
          reducedMotion={reducedMotion}
        />
      </Canvas>
    </div>
  );
}
