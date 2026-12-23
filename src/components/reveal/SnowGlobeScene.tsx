"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import {
  createBrassPlateTexture,
  createFresnelGlassMaterial,
  createSnowSpriteTexture,
} from "@/lib/procedural-textures";

interface SnowGlobeSceneProps {
  /** Incrementing token triggered by the visible Shake button (or programmatic shake). */
  shakeToken: number;
  reducedMotion: boolean;
  /** Called immediately when the user fast-swipes the globe to trigger a shake. */
  onSwipeShake?: () => void;
  /** Called once the 2-second swirling shake settles back down. */
  onShakeComplete?: () => void;
  /** Called if WebGL is unavailable or context is lost. */
  onWebGLFail?: () => void;
}

const PARTICLE_COUNT = 300;
const SWIRL_DURATION_SEC = 2.0;

function GlobeLights() {
  return (
    <>
      {/* 1 ambient light */}
      <ambientLight intensity={0.48} color="#dce6ff" />
      {/* 1 warm key light */}
      <directionalLight
        position={[-4.0, 5.8, 5.0]}
        intensity={2.25}
        color="#fff0d4"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-radius={4}
      />
      {/* 1 cool logo-extracted portal rim light */}
      <directionalLight
        position={[4.8, 2.4, -3.4]}
        intensity={1.5}
        color="#48b8e8"
      />
      {/* Lightweight procedural softboxes for realistic glass reflections (no external HDR) */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={2.8}
          color="#fff4e0"
          scale={[6, 3.6, 1]}
          position={[-3.2, 4.4, 4]}
          rotation={[0.6, -0.45, 0]}
        />
        <Lightformer
          form="ring"
          intensity={2.0}
          color="#5ec8ff"
          scale={5}
          position={[4.5, 1.5, -2]}
          rotation={[0, -1.1, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.3}
          color="#c84a9b"
          scale={[3.8, 1.8, 1]}
          position={[2.8, -2.4, 3]}
          rotation={[-0.4, -0.7, 0]}
        />
      </Environment>
    </>
  );
}

function GlobeInterior({
  shakeToken,
  reducedMotion,
  onSwipeShake,
  onShakeComplete,
}: Omit<SnowGlobeSceneProps, "onWebGLFail">) {
  const globeRef = useRef<THREE.Group>(null);
  const snowRef = useRef<THREE.Points>(null);
  const swirlRef = useRef(0);
  const wasSwirlingRef = useRef(false);
  const lastTokenRef = useRef(0);
  const dragRef = useRef({
    active: false,
    lastX: 0,
    lastY: 0,
    lastT: 0,
  });
  const rotRef = useRef({ y: 0.25, x: 0.14 });
  const targetRotRef = useRef({ y: 0.25, x: 0.14 });

  const sprite = useMemo(() => createSnowSpriteTexture(), []);
  const fresnelMat = useMemo(() => createFresnelGlassMaterial(), []);
  const brassPlateTex = useMemo(() => createBrassPlateTexture("XploR XR"), []);

  const { snowGeo, velocities, phases } = useMemo(() => {
    const pos = new Float32Array(PARTICLE_COUNT * 3);
    const vel = new Float32Array(PARTICLE_COUNT * 3);
    const ph = new Float32Array(PARTICLE_COUNT);
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const u = ((i * 73 + 11) % 100) / 100;
      const v = ((i * 41 + 7) % 100) / 100;
      const w = ((i * 29 + 3) % 100) / 100;
      const r = 1.12 * Math.cbrt(u);
      const theta = v * Math.PI * 2;
      const phi = Math.acos(2 * w - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = Math.max(-0.4, r * Math.cos(phi) + 0.18);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      vel[i * 3] = (((i * 17) % 100) / 100 - 0.5) * 0.25;
      vel[i * 3 + 1] = 0.2 + ((i * 13) % 100) / 300;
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
      fresnelMat.dispose();
      brassPlateTex.dispose();
    };
  }, [sprite, snowGeo, fresnelMat, brassPlateTex]);

  // Trigger 2-second swirling vortex when Shake button increments token
  useEffect(() => {
    if (shakeToken > lastTokenRef.current) {
      lastTokenRef.current = shakeToken;
      if (reducedMotion) {
        onShakeComplete?.();
        return;
      }
      swirlRef.current = SWIRL_DURATION_SEC;
      wasSwirlingRef.current = true;
    }
  }, [shakeToken, reducedMotion, onShakeComplete]);

  useFrame((state, delta) => {
    if (!globeRef.current) return;
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (!dragRef.current.active && !reducedMotion) {
      targetRotRef.current.y += dt * 0.16;
    }
    rotRef.current.y = THREE.MathUtils.lerp(
      rotRef.current.y,
      targetRotRef.current.y,
      dt * 6.5,
    );
    rotRef.current.x = THREE.MathUtils.lerp(
      rotRef.current.x,
      targetRotRef.current.x,
      dt * 6.5,
    );

    const shakeFactor =
      swirlRef.current > 0 && !reducedMotion
        ? swirlRef.current / SWIRL_DURATION_SEC
        : 0;
    const shakeJolt =
      shakeFactor > 0 ? Math.sin(t * 36) * 0.075 * shakeFactor : 0;

    globeRef.current.rotation.y = rotRef.current.y;
    globeRef.current.rotation.x = rotRef.current.x;
    globeRef.current.rotation.z = shakeJolt;
    globeRef.current.position.y =
      0.06 + (reducedMotion ? 0 : Math.sin(t * 1.1) * 0.035);

    // Count down 2-second swirl timer and fire onShakeComplete once settled
    if (swirlRef.current > 0) {
      swirlRef.current = Math.max(0, swirlRef.current - dt);
      if (swirlRef.current === 0 && wasSwirlingRef.current) {
        wasSwirlingRef.current = false;
        onShakeComplete?.();
      }
    }

    if (!snowRef.current) return;
    const attr = snowRef.current.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const swirlStrength = reducedMotion ? 0 : swirlRef.current / SWIRL_DURATION_SEC;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const ix = i * 3;
      let x = arr[ix];
      let y = arr[ix + 1];
      let z = arr[ix + 2];

      if (swirlStrength > 0.01) {
        const angle = (1.6 + swirlStrength * 5.6) * dt;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const nx = x * cos - z * sin;
        const nz = x * sin + z * cos;
        x = nx + Math.sin(t * 7 + phases[i]) * 0.45 * swirlStrength * dt;
        z = nz + Math.cos(t * 7 + phases[i]) * 0.45 * swirlStrength * dt;
        y += (Math.sin(t * 4.5 + phases[i]) * 1.2 + 0.52) * swirlStrength * dt;
      }

      if (!reducedMotion) {
        y -= velocities[ix + 1] * dt * (1 - swirlStrength * 0.65);
        x += Math.sin(t * 0.9 + phases[i]) * 0.08 * dt;
      }

      // Constrain inside glass dome sphere (center y=0.18, radius=1.2)
      const dy = y - 0.18;
      const distSq = x * x + dy * dy + z * z;
      if (distSq > 1.2 * 1.2) {
        const d = Math.sqrt(distSq);
        const s = 1.17 / d;
        x *= s;
        y = 0.18 + dy * s;
        z *= s;
      }
      if (y < -0.44) {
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

  // Exactly 3 cone-shaped Christmas trees
  const treePositions: Array<[number, number, number, number]> = [
    [-0.58, -0.34, -0.28, 0.96],
    [0.6, -0.34, -0.22, 0.82],
    [-0.22, -0.34, -0.68, 0.72],
  ];

  return (
    <group
      ref={globeRef}
      position={[0, 0.06, 0]}
      scale={0.94}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.target as HTMLElement | null)?.setPointerCapture?.(e.pointerId);
        dragRef.current = {
          active: true,
          lastX: e.clientX,
          lastY: e.clientY,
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
        // Fast swipe triggers shake (2s swirl)
        if (speed > 1.25 && swirlRef.current < 0.4) {
          if (reducedMotion) {
            onSwipeShake?.();
            onShakeComplete?.();
          } else {
            swirlRef.current = SWIRL_DURATION_SEC;
            wasSwirlingRef.current = true;
            onSwipeShake?.();
          }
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
      {/* Two cylinder geometries: Pine-green + Gold polished base */}
      <mesh position={[0, -1.04, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.04, 1.18, 0.42, 48]} />
        <meshPhysicalMaterial
          color="#1f5c45"
          roughness={0.26}
          metalness={0.08}
          clearcoat={0.78}
          clearcoatRoughness={0.18}
        />
      </mesh>
      <mesh position={[0, -0.78, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.1, 1.04, 0.12, 48]} />
        <meshStandardMaterial
          color="#f6c453"
          metalness={0.86}
          roughness={0.22}
        />
      </mesh>
      {/* Subtle horizontal lower gold bezel trim */}
      <mesh position={[0, -1.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.175, 0.028, 16, 64]} />
        <meshStandardMaterial
          color="#f0b83c"
          metalness={0.88}
          roughness={0.2}
        />
      </mesh>
      {/* Curved engraved brushed-brass nameplate hugging tapered pedestal */}
      <mesh position={[0, -1.04, 0]}>
        <cylinderGeometry
          args={[1.08, 1.15, 0.17, 32, 1, true, -0.34, 0.68]}
        />
        <meshStandardMaterial
          map={brassPlateTex}
          metalness={0.84}
          roughness={0.26}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Sculpted snow mound floor */}
      <mesh position={[0, -0.54, 0]} scale={[1, 0.34, 1]} receiveShadow>
        <sphereGeometry args={[1.16, 40, 24]} />
        <meshStandardMaterial color="#f8f5ef" roughness={0.9} metalness={0} />
      </mesh>

      {/* Exactly 3 cone-shaped Christmas trees */}
      {treePositions.map(([tx, ty, tz, sc], idx) => (
        <group key={idx} position={[tx, ty, tz]} scale={sc}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <cylinderGeometry args={[0.045, 0.06, 0.16, 12]} />
            <meshStandardMaterial color="#5c3a21" roughness={0.92} />
          </mesh>
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <coneGeometry args={[0.26, 0.38, 18]} />
            <meshStandardMaterial color="#194e3a" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.5, 0]} castShadow receiveShadow>
            <coneGeometry args={[0.2, 0.32, 18]} />
            <meshStandardMaterial color="#1f5c45" roughness={0.84} />
          </mesh>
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

      {/* Exactly 1 small house (warm glowing cottage) */}
      <group position={[0.08, -0.34, 0.02]} rotation={[0, -0.25, 0]}>
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.58, 0.44, 0.48]} />
          <meshStandardMaterial color="#fff1d8" roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.57, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
          <coneGeometry args={[0.48, 0.36, 4]} />
          <meshStandardMaterial color="#2a354d" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.61, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[0.46, 0.31, 4]} />
          <meshStandardMaterial color="#fbf8f2" roughness={0.92} />
        </mesh>
        <mesh position={[0.14, 0.68, -0.06]} castShadow>
          <boxGeometry args={[0.09, 0.22, 0.09]} />
          <meshStandardMaterial color="#8f3b38" roughness={0.9} />
        </mesh>
        <mesh position={[-0.08, 0.12, 0.244]}>
          <boxGeometry args={[0.12, 0.22, 0.02]} />
          <meshStandardMaterial color="#7d252b" roughness={0.78} />
        </mesh>
        <group position={[0.12, 0.22, 0.244]}>
          <mesh>
            <boxGeometry args={[0.14, 0.14, 0.014]} />
            <meshStandardMaterial
              color="#ffe599"
              emissive="#ffb838"
              emissiveIntensity={2.1}
              toneMapped={false}
            />
          </mesh>
          <mesh position={[0, 0, 0.01]}>
            <boxGeometry args={[0.148, 0.016, 0.008]} />
            <meshStandardMaterial color="#5e3a24" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0, 0.01]}>
            <boxGeometry args={[0.016, 0.148, 0.008]} />
            <meshStandardMaterial color="#5e3a24" roughness={0.8} />
          </mesh>
        </group>
        <mesh position={[0.294, 0.22, 0]}>
          <boxGeometry args={[0.014, 0.13, 0.14]} />
          <meshStandardMaterial
            color="#ffe599"
            emissive="#ffb838"
            emissiveIntensity={1.9}
            toneMapped={false}
          />
        </mesh>
        <pointLight
          position={[0.14, 0.25, 0.5]}
          intensity={1.15}
          distance={2.2}
          color="#ffcf78"
        />
      </group>

      {/* Exactly 1 gift box with gold ribbon */}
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
          <meshStandardMaterial
            color="#f6c453"
            metalness={0.85}
            roughness={0.22}
          />
        </mesh>
        <mesh>
          <boxGeometry args={[0.045, 0.208, 0.248]} />
          <meshStandardMaterial
            color="#f6c453"
            metalness={0.85}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[-0.04, 0.125, 0]} rotation={[0, 0, 0.4]}>
          <torusGeometry args={[0.042, 0.013, 10, 20]} />
          <meshStandardMaterial
            color="#f6c453"
            metalness={0.88}
            roughness={0.2}
          />
        </mesh>
        <mesh position={[0.04, 0.125, 0]} rotation={[0, 0, -0.4]}>
          <torusGeometry args={[0.042, 0.013, 10, 20]} />
          <meshStandardMaterial
            color="#f6c453"
            metalness={0.88}
            roughness={0.2}
          />
        </mesh>
      </group>

      {/* 300 continuously falling & swirling snow particles */}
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

      {/* Glass sphere: meshPhysicalMaterial, low opacity, clearcoat enabled, NO transmission */}
      <mesh position={[0, 0.18, 0]}>
        <sphereGeometry args={[1.28, 48, 48]} />
        <meshPhysicalMaterial
          color="#e8f3ff"
          transparent
          opacity={0.14}
          roughness={0.04}
          metalness={0.05}
          clearcoat={1.0}
          clearcoatRoughness={0.03}
          reflectivity={1.0}
          depthWrite={false}
        />
      </mesh>
      {/* Custom GLSL Fresnel blown-crystal optical rim & specular sheen */}
      <mesh position={[0, 0.18, 0]} material={fresnelMat}>
        <sphereGeometry args={[1.286, 48, 48]} />
      </mesh>
    </group>
  );
}

function GlobeCameraRig() {
  const { camera, size } = useThree();
  useFrame((_, delta) => {
    const isNarrow = size.width < 520;
    const targetZ = isNarrow ? 6.2 : 5.15;
    camera.position.z = THREE.MathUtils.lerp(
      camera.position.z,
      targetZ,
      Math.min(delta, 0.05) * 5,
    );
  });
  return null;
}

export function SnowGlobeScene(props: SnowGlobeSceneProps) {
  const [contextLost, setContextLost] = useState(false);

  if (contextLost) return null;

  return (
    <div
      className="h-full w-full touch-none select-none"
      role="img"
      aria-label="Interactive 3D Christmas snow globe. Drag to rotate or swipe quickly to shake."
    >
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 0.08, 6.0], fov: 38, near: 0.1, far: 40 }}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.06,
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
        <GlobeLights />
        <GlobeCameraRig />
        <GlobeInterior
          shakeToken={props.shakeToken}
          reducedMotion={props.reducedMotion}
          onSwipeShake={props.onSwipeShake}
          onShakeComplete={props.onShakeComplete}
        />
        <ContactShadows
          position={[0, -1.48, 0]}
          opacity={0.48}
          scale={7.5}
          blur={2.8}
          far={4}
          color="#020410"
        />
      </Canvas>
    </div>
  );
}
