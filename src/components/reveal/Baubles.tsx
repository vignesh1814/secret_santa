"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useRef, useMemo, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { useThree } from "@react-three/fiber";

function Reflections() {
  const { scene, gl } = useThree();
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl),
      studio = new RoomEnvironment();
    const env = generator.fromScene(studio, 0.04);
    scene.environment = env.texture;
    studio.dispose();
    generator.dispose();
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [scene, gl]);
  return null;
}

function Pendant({
  x,
  length,
  size,
  tint,
  offset,
}: {
  x: number;
  length: number;
  size: number;
  tint: string;
  offset: number;
}) {
  const pivot = useRef<THREE.Group>(null),
    orb = useRef<THREE.Group>(null);
  const spring = useRef({ angle: 0, speed: 0 });
  const gold = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#ffcf72",
        metalness: 0.88,
        roughness: 0.23,
      }),
    [],
  );
  useEffect(() => () => gold.dispose(), [gold]);
  useFrame(({ clock, pointer }, delta) => {
    if (!pivot.current || !orb.current) return;
    const dt = Math.min(0.04, delta),
      t = clock.elapsedTime,
      body = spring.current;
    const target = 0.028 * Math.sin(t * 1.25 + offset) + pointer.x * 0.035;
    body.speed +=
      (((target - body.angle) * 9.8) / length - body.speed * 0.82) * dt;
    body.angle += body.speed * dt;
    // Limit travel so the jewel stays inside its corresponding touch target.
    pivot.current.rotation.z = THREE.MathUtils.clamp(body.angle, -0.055, 0.055);
    orb.current.rotation.y = t * 0.22 + offset + pointer.x * 0.7;
  });
  return (
    <group position={[x, 2.25, 0]} ref={pivot}>
      <mesh position={[0, -length / 2, 0]} material={gold}>
        <cylinderGeometry args={[0.007, 0.007, length, 6]} />
      </mesh>
      <group ref={orb} position={[0, -length, 0]} scale={size}>
        <mesh>
          <sphereGeometry args={[1, 48, 32]} />
          <meshPhysicalMaterial
            color={tint}
            metalness={0.63}
            roughness={0.19}
            clearcoat={1}
            envMapIntensity={1.7}
          />
        </mesh>
        <mesh position={[0, 1.02, 0]} material={gold}>
          <cylinderGeometry args={[0.19, 0.25, 0.22, 16]} />
        </mesh>
        <mesh position={[0, 1.21, 0]} material={gold}>
          <torusGeometry args={[0.116, 0.026, 8, 24]} />
        </mesh>
        {[-0.31, -0.25, 0.25, 0.31].map((y) => (
          <mesh
            key={y}
            position={[0, y, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            material={gold}
          >
            <torusGeometry args={[Math.sqrt(1 - y * y), 0.018, 6, 48]} />
          </mesh>
        ))}
        {Array.from({ length: 14 }, (_, i) => {
          const a = (i * Math.PI) / 7;
          return (
            <mesh
              key={i}
              material={gold}
              position={[Math.sin(a), 0, Math.cos(a)]}
              rotation={[0, a, 0]}
              scale={[1, 1.85, 0.48]}
            >
              <octahedronGeometry args={[0.1]} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}

export default function Baubles() {
  const [phone,setPhone]=useState(false);
 useEffect(()=>{const query=matchMedia("(max-width: 600px)"); const sync=()=>setPhone(query.matches);sync(); query.addEventListener("change",sync);return ()=>query.removeEventListener("change",sync)},[]);
  return (
    <Canvas
      // Widen just the camera viewport. Vertical FOV and label positions stay fixed.
      style={{ width: "132%", left: "-16%", pointerEvents: "none" }}
      dpr={[1, 1.5]}
      gl={{ alpha: true, antialias: true }}
      camera={{ position: [0, 0, 6], fov: 36 }}
      fallback={null}
    >
      <Reflections />
      <ambientLight intensity={0.55} />
      <directionalLight position={[-2, 3, 4]} intensity={2.1} color="#ffdfaa" />
      <pointLight position={[2, 0, 2]} intensity={12} color="#ffc985" />
      <Pendant x={phone?-1.22:-1.18} length={phone?1.86:2.8} size={phone?0.36:0.51} tint="#bf0928" offset={1} />
      <Pendant x={phone?0:0.12} length={phone?1.48:1.64} size={phone?0.31:0.39} tint="#efb945" offset={3} />
      <Pendant x={phone?1.22:1.33} length={phone?1.86:2.32} size={phone?0.36:0.43} tint="#087454" offset={4} />
    </Canvas>
  );
}
