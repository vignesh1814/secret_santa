"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import {
  createCottonPaperTextures,
  createGoldLinerTexture,
  createMeltedWaxShape,
  createSnowSpriteTexture,
  createWaxSealTextures,
} from "@/lib/procedural-textures";

export type HeroMode = "envelope" | "opening" | "globe";

interface LandingScene3DProps {
  mode: HeroMode;
  holdProgress: number; // 0..1
  shakeToken: number;
  reducedMotion: boolean;
  onWebGLFail?: () => void;
  onSealPointerDown: () => void;
  onSealPointerUp: () => void;
  onEnvelopeOpened: () => void;
}

/* -------------------------------------------------------------------------- */
/* Studio Lighting & Procedural Reflections                                   */
/* -------------------------------------------------------------------------- */
function StudioRig() {
  return (
    <>
      <ambientLight intensity={0.42} color="#dce6ff" />
      {/* One warm studio key light */}
      <directionalLight
        position={[-4.5, 6.2, 5.2]}
        intensity={2.4}
        color="#fff0d8"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-radius={4}
      />
      {/* One cool portal rim light derived from public/xplor-logo.png */}
      <directionalLight
        position={[5.0, 2.2, -3.5]}
        intensity={1.55}
        color="#48b8e8"
      />
      {/* Subtle magenta logo accent bounce */}
      <pointLight position={[3.2, -1.8, 2.4]} intensity={1.1} distance={9} color="#9a2980" />

      {/* Lightweight procedural softboxes for realistic wax & glass speculars */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.8}
          color="#fff4e0"
          scale={[6, 3.2, 1]}
          position={[-3.5, 4.5, 4]}
          rotation={[0.6, -0.5, 0]}
        />
        <Lightformer
          form="ring"
          intensity={1.9}
          color="#5ec8ff"
          scale={5}
          position={[4.5, 1.5, -2]}
          rotation={[0, -1.1, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.4}
          color="#d94e9e"
          scale={[4, 2, 1]}
          position={[3, -2.5, 3]}
          rotation={[-0.4, -0.7, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.2}
          color="#ffffff"
          scale={[1.4, 5, 1]}
          position={[-4.2, 1, 1.5]}
          rotation={[0, 1.2, 0]}
        />
      </Environment>
    </>
  );
}

/* -------------------------------------------------------------------------- */
/* Ambient Background Bokeh Snow                                              */
/* -------------------------------------------------------------------------- */
function AmbientSnow({
  count = 160,
  reducedMotion,
}: {
  count?: number;
  reducedMotion: boolean;
}) {
  const pointsRef = useRef<THREE.Points>(null);
  const sprite = useMemo(() => createSnowSpriteTexture(), []);

  const { geometry, speeds, drifts } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const spd = new Float32Array(count);
    const drf = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.sin(i * 19.3) * 0.5 + ((i * 73) % 100) / 100 - 0.5) * 11;
      pos[i * 3 + 1] = (((i * 41) % 100) / 100 - 0.5) * 9;
      pos[i * 3 + 2] = -1.2 - (((i * 29) % 100) / 100) * 6;
      spd[i] = 0.25 + ((i * 17) % 100) / 220;
      drf[i] = i * 0.7;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return { geometry: geo, speeds: spd, drifts: drf };
  }, [count]);

  useEffect(() => {
    return () => {
      sprite.dispose();
      geometry.dispose();
    };
  }, [sprite, geometry]);

  useFrame((state, delta) => {
    if (reducedMotion || !pointsRef.current) return;
    const attr = pointsRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      let y = arr[i * 3 + 1] - speeds[i] * dt;
      let x = arr[i * 3] + Math.sin(t * 0.45 + drifts[i]) * 0.12 * dt;
      if (y < -4.5) {
        y = 4.5;
        x = (Math.sin(i * 12.1 + t) * 5.2);
      }
      arr[i * 3] = x;
      arr[i * 3 + 1] = y;
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} geometry={geometry}>
      <pointsMaterial
        map={sprite}
        size={0.14}
        transparent
        opacity={0.78}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

/* -------------------------------------------------------------------------- */
/* Ultra-Realistic 3D Sealed Cotton Envelope                                  */
/* -------------------------------------------------------------------------- */
function Envelope3D({
  mode,
  holdProgress,
  reducedMotion,
  onSealPointerDown,
  onSealPointerUp,
  onEnvelopeOpened,
}: {
  mode: HeroMode;
  holdProgress: number;
  reducedMotion: boolean;
  onSealPointerDown: () => void;
  onSealPointerUp: () => void;
  onEnvelopeOpened: () => void;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const flapPivotRef = useRef<THREE.Group>(null);
  const cardRef = useRef<THREE.Group>(null);
  const sealGroupRef = useRef<THREE.Group>(null);
  const openTimerRef = useRef(0);
  const openedFiredRef = useRef(false);

  const W = 3.55;
  const H = 2.28;
  const hw = W / 2;
  const hh = H / 2;

  const textures = useMemo(() => {
    const paper = createCottonPaperTextures({ baseHex: "#fbf2df" });
    const frontPaper = createCottonPaperTextures({
      baseHex: "#faf0db",
      withEnvelopeAddressing: true,
    });
    const wax = createWaxSealTextures();
    const liner = createGoldLinerTexture();
    return { paper, frontPaper, wax, liner };
  }, []);

  const geometries = useMemo(() => {
    // Bottom pocket flap (trapezoid meeting slightly above center)
    const bottomShape = new THREE.Shape();
    bottomShape.moveTo(-hw, -hh);
    bottomShape.lineTo(hw, -hh);
    bottomShape.lineTo(0, 0.14);
    bottomShape.closePath();
    const bottomFlap = new THREE.ExtrudeGeometry(bottomShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });

    // Left flap
    const leftShape = new THREE.Shape();
    leftShape.moveTo(-hw, -hh);
    leftShape.lineTo(-hw, hh);
    leftShape.lineTo(0.06, 0.0);
    leftShape.closePath();
    const leftFlap = new THREE.ExtrudeGeometry(leftShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    });

    // Right flap
    const rightShape = new THREE.Shape();
    rightShape.moveTo(hw, -hh);
    rightShape.lineTo(hw, hh);
    rightShape.lineTo(-0.06, 0.0);
    rightShape.closePath();
    const rightFlap = new THREE.ExtrudeGeometry(rightShape, {
      depth: 0.014,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
    });

    // Hinged top triangular flap (origin at top edge y = 0, extends downward)
    const topShape = new THREE.Shape();
    topShape.moveTo(-hw, 0);
    topShape.lineTo(hw, 0);
    topShape.lineTo(0, -1.32);
    topShape.closePath();
    const topFlap = new THREE.ExtrudeGeometry(topShape, {
      depth: 0.016,
      bevelEnabled: true,
      bevelThickness: 0.009,
      bevelSize: 0.009,
      bevelSegments: 2,
    });

    // Gold-foil liner inset triangle on inside of top flap
    const linerShape = new THREE.Shape();
    linerShape.moveTo(-hw + 0.14, -0.05);
    linerShape.lineTo(hw - 0.14, -0.05);
    linerShape.lineTo(0, -1.16);
    linerShape.closePath();
    const linerGeo = new THREE.ShapeGeometry(linerShape);

    // Sculpted melted wax seal puddle
    const waxShape = createMeltedWaxShape(0.36);
    const waxBody = new THREE.ExtrudeGeometry(waxShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.028,
      bevelSize: 0.026,
      bevelSegments: 5,
      curveSegments: 32,
    });
    waxBody.center();

    return { bottomFlap, leftFlap, rightFlap, topFlap, linerGeo, waxBody };
  }, [hw, hh]);

  useEffect(() => {
    return () => {
      textures.paper.map.dispose();
      textures.paper.bumpMap.dispose();
      textures.paper.roughnessMap.dispose();
      textures.frontPaper.map.dispose();
      textures.frontPaper.bumpMap.dispose();
      textures.frontPaper.roughnessMap.dispose();
      textures.wax.map.dispose();
      textures.wax.bumpMap.dispose();
      textures.liner.dispose();
      Object.values(geometries).forEach((g) => g.dispose());
    };
  }, [textures, geometries]);

  useEffect(() => {
    if (mode === "envelope") {
      openTimerRef.current = 0;
      openedFiredRef.current = false;
    }
  }, [mode]);

  useFrame((state, delta) => {
    if (!rootRef.current) return;
    const t = state.clock.elapsedTime;
    const dt = Math.min(delta, 0.05);

    // Smooth target visibility/scale transition between envelope and globe
    const showEnv = mode === "envelope" || mode === "opening";
    const targetScale = showEnv ? 1 : 0.001;
    const nextScale = THREE.MathUtils.lerp(rootRef.current.scale.x, targetScale, dt * 6);
    rootRef.current.scale.setScalar(nextScale);
    rootRef.current.visible = nextScale > 0.02;

    if (!showEnv) return;

    // Tactile floating + gentle pointer tilt
    const pX = state.pointer.x;
    const pY = state.pointer.y;
    const floatY = reducedMotion ? 0 : Math.sin(t * 1.15) * 0.075;
    const targetRotY = pX * 0.16 + (reducedMotion ? 0 : Math.sin(t * 0.55) * 0.035);
    const targetRotX = -pY * 0.1 + 0.06;

    rootRef.current.position.y = THREE.MathUtils.lerp(rootRef.current.position.y, 0.18 + floatY, dt * 5);
    rootRef.current.rotation.y = THREE.MathUtils.lerp(rootRef.current.rotation.y, targetRotY, dt * 4.5);
    rootRef.current.rotation.x = THREE.MathUtils.lerp(rootRef.current.rotation.x, targetRotX, dt * 4.5);

    if (mode === "envelope") {
      if (flapPivotRef.current) flapPivotRef.current.rotation.x = 0;
      if (cardRef.current) cardRef.current.position.y = 0;
      if (sealGroupRef.current) {
        sealGroupRef.current.position.set(0, -0.18, 0.092);
        sealGroupRef.current.rotation.set(0, 0, 0);
        // Subtle tactile press-down compression while holding
        const press = 1 - holdProgress * 0.08;
        sealGroupRef.current.scale.set(press, press, 1 - holdProgress * 0.14);
      }
      return;
    }

    // Opening choreography: seal pops -> flap unfolds -> card rises -> hand off to globe
    openTimerRef.current += dt;
    const p = openTimerRef.current;

    if (sealGroupRef.current) {
      const sp = Math.min(1, p / 0.35);
      const ease = 1 - Math.pow(1 - sp, 3);
      sealGroupRef.current.position.z = 0.092 + ease * 0.55;
      sealGroupRef.current.position.y = -0.18 - ease * 0.45;
      sealGroupRef.current.rotation.x = ease * 1.4;
      sealGroupRef.current.rotation.z = ease * 0.5;
      sealGroupRef.current.scale.setScalar(Math.max(0.01, 1 - ease * 0.92));
    }

    if (flapPivotRef.current) {
      const fp = Math.max(0, Math.min(1, (p - 0.14) / 0.58));
      const easeFlap = 1 - Math.pow(1 - fp, 3);
      flapPivotRef.current.rotation.x = -easeFlap * Math.PI * 0.92;
    }

    if (cardRef.current) {
      const cp = Math.max(0, Math.min(1, (p - 0.4) / 0.65));
      const easeCard = 1 - Math.pow(1 - cp, 3);
      cardRef.current.position.y = easeCard * 1.42;
      cardRef.current.position.z = easeCard * 0.38;
    }

    if (p > 1.25 && !openedFiredRef.current) {
      openedFiredRef.current = true;
      onEnvelopeOpened();
    }
  });

  // Dynamic progress ring arc around the wax seal
  const ringAngle = Math.max(0.001, holdProgress * Math.PI * 2);

  return (
    <group ref={rootRef} position={[0, 0.18, 0]}>
      {/* Main cotton paper body */}
      <mesh receiveShadow castShadow position={[0, 0, -0.025]}>
        <boxGeometry args={[W, H, 0.05]} />
        <meshStandardMaterial
          map={textures.paper.map}
          bumpMap={textures.paper.bumpMap}
          bumpScale={0.012}
          roughnessMap={textures.paper.roughnessMap}
          roughness={0.86}
          metalness={0.02}
        />
      </mesh>

      {/* Gold-foil inner back lining visible when flap opens */}
      <mesh position={[0, 0.05, 0.004]}>
        <planeGeometry args={[W - 0.12, H - 0.12]} />
        <meshStandardMaterial
          map={textures.liner}
          roughness={0.28}
          metalness={0.78}
        />
      </mesh>

      {/* Inner cream invitation card that slides up when opening */}
      <group ref={cardRef} position={[0, 0, 0.014]}>
        <mesh castShadow>
          <boxGeometry args={[W - 0.28, H - 0.24, 0.02]} />
          <meshStandardMaterial
            map={textures.paper.map}
            bumpMap={textures.paper.bumpMap}
            bumpScale={0.008}
            roughness={0.82}
            color="#fff9ee"
          />
        </mesh>
        {/* Subtle gold trim frame on rising card */}
        <mesh position={[0, 0, 0.012]}>
          <ringGeometry args={[0.38, 0.41, 48]} />
          <meshStandardMaterial color="#d9a63a" metalness={0.82} roughness={0.26} />
        </mesh>
      </group>

      {/* Side folded pocket flaps */}
      <mesh
        geometry={geometries.leftFlap}
        position={[0, 0, 0.026]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial
          map={textures.paper.map}
          bumpMap={textures.paper.bumpMap}
          bumpScale={0.01}
          roughness={0.88}
          color="#f4ead6"
        />
      </mesh>
      <mesh
        geometry={geometries.rightFlap}
        position={[0, 0, 0.028]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial
          map={textures.paper.map}
          bumpMap={textures.paper.bumpMap}
          bumpScale={0.01}
          roughness={0.88}
          color="#efe3cb"
        />
      </mesh>

      {/* Bottom pocket flap */}
      <mesh
        geometry={geometries.bottomFlap}
        position={[0, 0, 0.04]}
        receiveShadow
        castShadow
      >
        <meshStandardMaterial
          map={textures.paper.map}
          bumpMap={textures.paper.bumpMap}
          bumpScale={0.012}
          roughness={0.85}
          color="#f7efe0"
        />
      </mesh>

      {/* Embossed To / From subtle letterpress panel on lower front face */}
      <mesh position={[0, -0.56, 0.066]}>
        <planeGeometry args={[W - 0.12, 1.08]} />
        <meshStandardMaterial
          map={textures.frontPaper.map}
          bumpMap={textures.frontPaper.bumpMap}
          bumpScale={0.008}
          roughness={0.88}
          transparent
          opacity={0.96}
          polygonOffset
          polygonOffsetFactor={-1}
        />
      </mesh>

      {/* Articulated hinged top triangular flap */}
      <group ref={flapPivotRef} position={[0, hh, 0.062]}>
        <mesh geometry={geometries.topFlap} receiveShadow castShadow>
          <meshStandardMaterial
            map={textures.paper.map}
            bumpMap={textures.paper.bumpMap}
            bumpScale={0.014}
            roughness={0.84}
            color="#faf2e2"
          />
        </mesh>
        {/* Gold-foil underside liner facing inward */}
        <mesh
          geometry={geometries.linerGeo}
          position={[0, 0, -0.011]}
          rotation={[0, Math.PI, 0]}
        >
          <meshStandardMaterial
            map={textures.liner}
            roughness={0.26}
            metalness={0.8}
          />
        </mesh>
      </group>

      {/* Sculpted glossy melted red wax seal + interactive hitbox */}
      <group
        ref={sealGroupRef}
        position={[0, -0.18, 0.092]}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSealPointerDown();
        }}
        onPointerUp={(e) => {
          e.stopPropagation();
          onSealPointerUp();
        }}
        onPointerLeave={onSealPointerUp}
        onPointerCancel={onSealPointerUp}
      >
        <mesh geometry={geometries.waxBody} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#c8243f"
            roughness={0.28}
            metalness={0.02}
            clearcoat={0.94}
            clearcoatRoughness={0.14}
            reflectivity={0.88}
          />
        </mesh>
        {/* Embossed inner circular stamp cap */}
        <mesh position={[0, 0, 0.056]} rotation={[Math.PI / 2, 0, 0]} receiveShadow>
          <cylinderGeometry args={[0.295, 0.305, 0.018, 48]} />
          <meshPhysicalMaterial
            map={textures.wax.map}
            bumpMap={textures.wax.bumpMap}
            bumpScale={0.032}
            roughness={0.24}
            metalness={0.04}
            clearcoat={0.92}
            clearcoatRoughness={0.12}
          />
        </mesh>

        {/* Gold circular hold-progress ring */}
        {holdProgress > 0.005 && (
          <mesh position={[0, 0, 0.072]} rotation={[0, 0, Math.PI / 2]}>
            <ringGeometry args={[0.42, 0.468, 64, 1, 0, ringAngle]} />
            <meshBasicMaterial color="#f6c453" transparent opacity={0.96} side={THREE.DoubleSide} />
          </mesh>
        )}
      </group>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Interactive 3D Snow Globe (3 trees, 1 cottage, 1 gift, 300 snow particles) */
/* -------------------------------------------------------------------------- */
function SnowGlobe3D({
  visible,
  shakeToken,
  reducedMotion,
}: {
  visible: boolean;
  shakeToken: number;
  reducedMotion: boolean;
}) {
  const globeRef = useRef<THREE.Group>(null);
  const snowRef = useRef<THREE.Points>(null);
  const swirlRef = useRef(0); // remaining swirl seconds (max 2.0)
  const dragRef = useRef({ active: false, lastX: 0, lastY: 0, velX: 0, lastT: 0 });
  const rotRef = useRef({ y: 0.35, x: 0.14 });
  const targetRotRef = useRef({ y: 0.35, x: 0.14 });

  const particleCount = 300;
  const sprite = useMemo(() => createSnowSpriteTexture(), []);

  const { snowGeo, velocities, phases } = useMemo(() => {
    const pos = new Float32Array(particleCount * 3);
    const vel = new Float32Array(particleCount * 3);
    const ph = new Float32Array(particleCount);
    for (let i = 0; i < particleCount; i++) {
      // Uniformly distributed inside sphere of radius 1.18
      const u = ((i * 73) % 100) / 100;
      const v = ((i * 41) % 100) / 100;
      const w = ((i * 29) % 100) / 100;
      const r = 1.15 * Math.cbrt(u);
      const theta = v * Math.PI * 2;
      const phi = Math.acos(2 * w - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = Math.max(-0.42, r * Math.cos(phi) + 0.18);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      vel[i * 3] = (((i * 17) % 100) / 100 - 0.5) * 0.25;
      vel[i * 3 + 1] = 0.22 + ((i * 13) % 100) / 300;
      vel[i * 3 + 2] = (((i * 23) % 100) / 100 - 0.5) * 0.25;
      ph[i] = i * 0.41;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    return { snowGeo: geo, velocities: vel, phases: ph };
  }, []);

  useEffect(() => {
    return () => {
      sprite.dispose();
      snowGeo.dispose();
    };
  }, [sprite, snowGeo]);

  useEffect(() => {
    if (shakeToken > 0 && !reducedMotion) {
      swirlRef.current = 2.0;
    }
  }, [shakeToken, reducedMotion]);

  useFrame((state, delta) => {
    if (!globeRef.current) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    const targetScale = visible ? 1 : 0.001;
    const nextScale = THREE.MathUtils.lerp(globeRef.current.scale.x, targetScale, dt * 6.5);
    globeRef.current.scale.setScalar(nextScale);
    globeRef.current.visible = nextScale > 0.02;
    if (!visible && nextScale <= 0.02) return;

    // Gentle auto-drift when idle + damped manual rotation
    if (!dragRef.current.active && !reducedMotion) {
      targetRotRef.current.y += dt * 0.18;
    }
    rotRef.current.y = THREE.MathUtils.lerp(rotRef.current.y, targetRotRef.current.y, dt * 6.5);
    rotRef.current.x = THREE.MathUtils.lerp(rotRef.current.x, targetRotRef.current.x, dt * 6.5);

    const shakeJolt =
      swirlRef.current > 0 && !reducedMotion
        ? Math.sin(t * 36) * 0.07 * (swirlRef.current / 2.0)
        : 0;

    globeRef.current.rotation.y = rotRef.current.y;
    globeRef.current.rotation.x = rotRef.current.x;
    globeRef.current.rotation.z = shakeJolt;
    globeRef.current.position.y = 0.25 + (reducedMotion ? 0 : Math.sin(t * 1.1) * 0.05);

    // Snow particle update (falls continuously, swirls dynamically for 2s on shake)
    if (!snowRef.current) return;
    if (swirlRef.current > 0) {
      swirlRef.current = Math.max(0, swirlRef.current - dt);
    }
    const swirlStrength = reducedMotion ? 0 : swirlRef.current / 2.0;

    const attr = snowRef.current.geometry.getAttribute("position") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < particleCount; i++) {
      const ix = i * 3;
      let x = arr[ix];
      let y = arr[ix + 1];
      let z = arr[ix + 2];

      if (swirlStrength > 0.01) {
        // Dynamic vortex swirl + upward lift inside dome
        const angle = (1.6 + swirlStrength * 5.2) * dt;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const nx = x * cos - z * sin;
        const nz = x * sin + z * cos;
        x = nx + Math.sin(t * 7 + phases[i]) * 0.45 * swirlStrength * dt;
        z = nz + Math.cos(t * 7 + phases[i]) * 0.45 * swirlStrength * dt;
        y += (Math.sin(t * 4.5 + phases[i]) * 1.15 + 0.55) * swirlStrength * dt;
      }

      if (!reducedMotion) {
        y -= velocities[ix + 1] * dt * (1 - swirlStrength * 0.65);
        x += Math.sin(t * 0.9 + phases[i]) * 0.08 * dt;
      }

      // Constrain inside glass dome sphere (centered at y=0.18, r=1.22)
      const dy = y - 0.18;
      const distSq = x * x + dy * dy + z * z;
      if (distSq > 1.21 * 1.21) {
        const d = Math.sqrt(distSq);
        const s = 1.18 / d;
        x *= s;
        y = 0.18 + dy * s;
        z *= s;
      }
      if (y < -0.45) {
        y = 1.12;
        const r = 0.85 * Math.sqrt(((i * 37) % 100) / 100);
        const a = phases[i] + t;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
      }

      arr[ix] = x;
      arr[ix + 1] = y;
      arr[ix + 2] = z;
    }
    attr.needsUpdate = true;
  });

  // Tree helper (layered snow-dusted pine)
  const treePositions: Array<[number, number, number, number]> = [
    [-0.58, -0.34, -0.28, 0.96],
    [0.6, -0.34, -0.22, 0.82],
    [-0.22, -0.34, -0.68, 0.72],
  ];

  return (
    <group
      ref={globeRef}
      position={[0, 0.25, 0]}
      scale={0.001}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.target as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
        dragRef.current = {
          active: true,
          lastX: e.clientX,
          lastY: e.clientY,
          velX: 0,
          lastT: performance.now(),
        };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const now = performance.now();
        const dx = e.clientX - dragRef.current.lastX;
        const dy = e.clientY - dragRef.current.lastY;
        const elapsed = Math.max(8, now - dragRef.current.lastT);
        const speed = Math.abs(dx) / elapsed;
        if (speed > 1.35 && !reducedMotion) {
          swirlRef.current = 2.0;
        }
        targetRotRef.current.y += dx * 0.0095;
        targetRotRef.current.x = THREE.MathUtils.clamp(
          targetRotRef.current.x + dy * 0.0045,
          -0.28,
          0.42,
        );
        dragRef.current.lastX = e.clientX;
        dragRef.current.lastY = e.clientY;
        dragRef.current.lastT = now;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    >
      {/* Two-cylinder polished base: pine-green + brushed gold */}
      <mesh position={[0, -1.1, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.04, 1.18, 0.42, 48]} />
        <meshPhysicalMaterial
          color="#1f5c45"
          roughness={0.28}
          metalness={0.08}
          clearcoat={0.75}
          clearcoatRoughness={0.2}
        />
      </mesh>
      <mesh position={[0, -0.84, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.1, 1.04, 0.12, 48]} />
        <meshStandardMaterial color="#f6c453" metalness={0.86} roughness={0.24} />
      </mesh>
      {/* Subtle lower gold rim */}
      <mesh position={[0, -1.29, 0]}>
        <torusGeometry args={[1.175, 0.025, 16, 64]} />
        <meshStandardMaterial color="#e0aa36" metalness={0.88} roughness={0.22} />
      </mesh>

      {/* Snow mound diorama floor */}
      <mesh position={[0, -0.58, 0]} scale={[1, 0.34, 1]} receiveShadow>
        <sphereGeometry args={[1.18, 40, 24]} />
        <meshStandardMaterial color="#f8f5ef" roughness={0.9} metalness={0.0} />
      </mesh>

      {/* Exactly 3 cone-shaped Christmas trees */}
      {treePositions.map(([tx, ty, tz, sc], idx) => (
        <group key={idx} position={[tx, ty, tz]} scale={sc}>
          {/* Trunk */}
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.06, 0.16, 12]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.92} />
          </mesh>
          {/* Tier 1 */}
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <coneGeometry args={[0.26, 0.38, 18]} />
            <meshStandardMaterial color="#194e3a" roughness={0.86} />
          </mesh>
          {/* Tier 2 */}
          <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
            <coneGeometry args={[0.2, 0.32, 18]} />
            <meshStandardMaterial color="#1f5c45" roughness={0.84} />
          </mesh>
          {/* Tier 3 + snow cap */}
          <mesh position={[0, 0.68, 0]} castShadow receiveShadow>
            <coneGeometry args={[0.13, 0.25, 18]} />
            <meshStandardMaterial color="#256b51" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.74, 0]}>
            <coneGeometry args={[0.095, 0.14, 16]} />
            <meshStandardMaterial color="#fffaf2" roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Exactly 1 cozy illuminated Christmas cottage */}
      <group position={[0.08, -0.34, 0.02]} rotation={[0, -0.25, 0]}>
        {/* Walls */}
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.58, 0.44, 0.48]} />
          <meshStandardMaterial color="#fff1d8" roughness={0.88} />
        </mesh>
        {/* Pitched roof */}
        <mesh position={[0, 0.57, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.48, 0.36, 4]} />
          <meshStandardMaterial color="#2a354d" roughness={0.82} />
        </mesh>
        {/* Snow cap blanket on roof */}
        <mesh position={[0, 0.61, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[0.46, 0.31, 4]} />
          <meshStandardMaterial color="#fbf8f2" roughness={0.92} />
        </mesh>
        {/* Chimney */}
        <mesh position={[0.14, 0.68, -0.06]} castShadow>
          <boxGeometry args={[0.09, 0.22, 0.09]} />
          <meshStandardMaterial color="#8f3b38" roughness={0.9} />
        </mesh>
        {/* Warm door */}
        <mesh position={[-0.08, 0.12, 0.244]}>
          <boxGeometry args={[0.12, 0.22, 0.02]} />
          <meshStandardMaterial color="#7d252b" roughness={0.78} />
        </mesh>
        {/* Glowing warm amber windows */}
        <mesh position={[0.12, 0.22, 0.244]}>
          <boxGeometry args={[0.14, 0.14, 0.015]} />
          <meshStandardMaterial
            color="#ffe599"
            emissive="#ffb838"
            emissiveIntensity={2.1}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0.294, 0.22, 0]}>
          <boxGeometry args={[0.015, 0.13, 0.14]} />
          <meshStandardMaterial
            color="#ffe599"
            emissive="#ffb838"
            emissiveIntensity={1.9}
            toneMapped={false}
          />
        </mesh>
        {/* Cozy interior spillover light on the snow */}
        <pointLight position={[0.14, 0.25, 0.5]} intensity={1.1} distance={2.2} color="#ffcf78" />
      </group>

      {/* Exactly 1 wrapped gift box with gold ribbon */}
      <group position={[-0.24, -0.24, 0.5]} rotation={[0, 0.42, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[0.24, 0.2, 0.24]} />
          <meshPhysicalMaterial
            color="#c8243f"
            roughness={0.36}
            clearcoat={0.5}
          />
        </mesh>
        <mesh>
          <boxGeometry args={[0.248, 0.208, 0.045]} />
          <meshStandardMaterial color="#f6c453" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh>
          <boxGeometry args={[0.045, 0.208, 0.248]} />
          <meshStandardMaterial color="#f6c453" metalness={0.85} roughness={0.22} />
        </mesh>
        {/* Bow loops */}
        <mesh position={[-0.04, 0.125, 0]} rotation={[0, 0, 0.4]}>
          <torusGeometry args={[0.042, 0.013, 10, 20]} />
          <meshStandardMaterial color="#f6c453" metalness={0.88} roughness={0.2} />
        </mesh>
        <mesh position={[0.04, 0.125, 0]} rotation={[0, 0, -0.4]}>
          <torusGeometry args={[0.042, 0.013, 10, 20]} />
          <meshStandardMaterial color="#f6c453" metalness={0.88} roughness={0.2} />
        </mesh>
      </group>

      {/* 300 internal snow particles */}
      <points ref={snowRef} geometry={snowGeo}>
        <pointsMaterial
          map={sprite}
          size={0.075}
          transparent
          opacity={0.94}
          depthWrite={false}
          sizeAttenuation
        />
      </points>

      {/* Glass sphere (meshPhysicalMaterial, clearcoat enabled, NO transmission) */}
      <mesh position={[0, 0.18, 0]}>
        <sphereGeometry args={[1.3, 48, 48]} />
        <meshPhysicalMaterial
          color="#e8f3ff"
          transparent
          opacity={0.16}
          roughness={0.05}
          metalness={0.04}
          clearcoat={1.0}
          clearcoatRoughness={0.04}
          reflectivity={1.0}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* Camera Framing Helper (responsive for 390px mobile + desktop)              */
/* -------------------------------------------------------------------------- */
function ResponsiveCamera({ mode }: { mode: HeroMode }) {
  const { camera, size } = useThree();
  useFrame((_, delta) => {
    const isNarrow = size.width < 520;
    const baseZ = isNarrow ? (mode === "globe" ? 6.1 : 6.6) : mode === "globe" ? 4.8 : 5.2;
    const targetY = isNarrow ? 0.02 : 0.12;
    const dt = Math.min(delta, 0.05);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, baseZ, dt * 4);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, dt * 4);
  });
  return null;
}

/* -------------------------------------------------------------------------- */
/* Main Exported Scene Component                                              */
/* -------------------------------------------------------------------------- */
export function LandingScene3D(props: LandingScene3DProps) {
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) return null;

  return (
    <div className="h-full w-full touch-none select-none">
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 0.1, 6.2], fov: 40, near: 0.1, far: 40 }}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.08,
        }}
        onCreated={({ gl }) => {
          const canvas = gl.domElement;
          const handleLost = (e: Event) => {
            e.preventDefault();
            setContextLost(true);
            props.onWebGLFail?.();
          };
          canvas.addEventListener("webglcontextlost", handleLost, false);
        }}
      >
        <StudioRig />
        <ResponsiveCamera mode={props.mode} />
        <AmbientSnow count={140} reducedMotion={props.reducedMotion} />

        <Envelope3D
          mode={props.mode}
          holdProgress={props.holdProgress}
          reducedMotion={props.reducedMotion}
          onSealPointerDown={props.onSealPointerDown}
          onSealPointerUp={props.onSealPointerUp}
          onEnvelopeOpened={props.onEnvelopeOpened}
        />

        <SnowGlobe3D
          visible={props.mode === "globe"}
          shakeToken={props.shakeToken}
          reducedMotion={props.reducedMotion}
        />

        <ContactShadows
          position={[0, -1.55, 0]}
          opacity={0.48}
          scale={8}
          blur={2.8}
          far={4}
          color="#020410"
        />
      </Canvas>
    </div>
  );
}
