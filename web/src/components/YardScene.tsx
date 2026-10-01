import { useLayoutEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import * as THREE from "three";
import { Water } from "three/examples/jsm/objects/Water.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BlockDim, URGENCY_COLORS, decodeFrame } from "../lib/data";

/* One scene unit = one container length (6.1 m). */
const CELL_X = 1.12;
const CELL_Z = 0.74;
const BOX_H = 0.5;
const BOX_D = 0.58;
const TIER_H = 0.53;

/** Real photographs of corrugated container walls (Unsplash, free licence - credited in the footer). */
const SKINS = [
  { file: "red.jpg", avg: "#c8431b", dark: true, crop: [0, 1] },
  { file: "green.jpg", avg: "#6cc07b", dark: false, crop: [0, 1] },
  { file: "yellow.jpg", avg: "#f2c200", dark: false, crop: [0, 1] },
  { file: "teal.jpg", avg: "#17bfd2", dark: false, crop: [0, 1] },
  { file: "blue.jpg", avg: "#3a97d2", dark: true, crop: [0, 1] },
  { file: "white.jpg", avg: "#d9d6cd", dark: false, crop: [0, 0.52] },
] as const;
const SKIN_W = [3, 2, 2, 2, 3, 2];                     // how often each colour appears

const hash = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const pickSkin = (a: number, b: number) => {
  let x = hash(a, b) * SKIN_W.reduce((p, c) => p + c, 0);
  for (let i = 0; i < SKIN_W.length; i++) { x -= SKIN_W[i]; if (x <= 0) return i; }
  return 0;
};

/** Turn a wall photograph into a container side: tiled ribs, rails, end posts, door end, stencilled markings. */
function makeSkin(img: HTMLImageElement, spec: (typeof SKINS)[number], serial: number): THREE.CanvasTexture {
  const W = 1024, H = 436;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  const sx = img.width * spec.crop[0], sw = img.width * (spec.crop[1] - spec.crop[0]);
  const sh = Math.min(img.height * 0.6, (sw * H) / (W / 2));
  const sy = img.height * 0.18;
  for (let i = 0; i < 2; i++) {                              // two tiles, the second mirrored so the seam disappears
    g.save();
    if (i) { g.translate(W, 0); g.scale(-1, 1); }
    g.drawImage(img, sx, sy, sw, sh, 0, 0, W / 2, H);
    g.restore();
  }
  // rails, posts, corner castings
  const rail = (y0: number, y1: number, a0: number, a1: number) => { const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, `rgba(0,0,0,${a0})`); gr.addColorStop(1, `rgba(0,0,0,${a1})`); g.fillStyle = gr; g.fillRect(0, y0, W, y1 - y0); };
  rail(0, 34, 0.55, 0.0); rail(H - 34, H, 0.0, 0.6);
  g.fillStyle = "rgba(255,255,255,.22)"; g.fillRect(0, 34, W, 2);
  g.fillStyle = "rgba(0,0,0,.30)"; g.fillRect(0, 0, 30, H); g.fillRect(W - 54, 0, 54, H);
  g.fillStyle = "rgba(0,0,0,.45)"; g.fillRect(W - 54, 0, 3, H);
  for (let k = 0; k < 2; k++) { g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(W - 40 + k * 14, 60, 4, H - 120); g.fillStyle = "rgba(0,0,0,.4)"; g.fillRect(W - 36 + k * 14, 60, 3, H - 120); }
  g.fillStyle = "rgba(10,10,20,.75)";
  for (const [x, y] of [[0, 0], [W - 28, 0], [0, H - 28], [W - 28, H - 28]]) g.fillRect(x, y, 28, 28);
  // weathering streaks (deterministic)
  for (let k = 0; k < 70; k++) {
    const x = hash(serial, k) * W, y0 = 40 + hash(k, serial) * 120, len = 40 + hash(k + 9, serial) * 220;
    g.fillStyle = `rgba(40,25,10,${0.03 + hash(serial + 3, k) * 0.05})`; g.fillRect(x, y0, 2 + hash(k, 5) * 7, len);
  }
  // stencilled markings
  const ink = spec.dark ? "rgba(255,255,255,.92)" : "rgba(20,20,35,.85)";
  g.fillStyle = ink; g.textBaseline = "alphabetic";
  g.font = "bold 40px 'Arial Black', Arial, sans-serif"; g.fillText(`YFSU ${482100 + serial * 17} 2`, 80, 104);
  g.font = "600 24px Arial, sans-serif"; g.fillText("22G1 · MAX GROSS 30480 KG", 80, 140);
  g.font = "bold 74px 'Arial Black', Arial, sans-serif"; g.globalAlpha = 0.92; g.fillText("FORESIGHT", 330, 330); g.globalAlpha = 1;
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function useSkinMaterials() {
  const base = import.meta.env.BASE_URL;
  const loaded = useLoader(THREE.TextureLoader, SKINS.map((s) => `${base}textures/${s.file}`));
  return useMemo(() => SKINS.map((spec, i) => {
    const img = loaded[i].image as HTMLImageElement;
    const map = makeSkin(img, spec, i + 1);
    const side = new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.2 });
    const c = new THREE.Color(spec.avg);
    const end = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(0.72), roughness: 0.6, metalness: 0.2 });
    const roof = new THREE.MeshStandardMaterial({ color: c.clone().lerp(new THREE.Color("#c9c9d6"), 0.35).multiplyScalar(0.85), roughness: 0.7 });
    return [end, end, roof, end, side, side];           // +x, -x, +y, -y, +z, -z
  }), [loaded]);
}

interface Layout { x: Float32Array; z: Float32Array; n: number; w: number; d: number }
function buildLayout(blocks: BlockDim[]): Layout {
  const n = blocks.reduce((a, b) => a + b.bays * b.rows, 0);
  const x = new Float32Array(n), z = new Float32Array(n);
  const colW = Math.max(...blocks.map((b) => b.bays)) * CELL_X + 5;
  const rowD = 6 * CELL_Z + 3.2;
  let s = 0;
  blocks.forEach((b, bi) => {
    const ox = (bi < 5 ? 0 : 1) * colW, oz = (bi % 5) * rowD;
    for (let bay = 0; bay < b.bays; bay++) for (let row = 0; row < b.rows; row++) { x[s] = ox + bay * CELL_X; z[s] = oz + row * CELL_Z; s++; }
  });
  const w = colW + 40 * CELL_X, d = 4 * rowD + 6 * CELL_Z;
  const cx = w / 2 - 2.5, cz = d / 2;
  for (let i = 0; i < n; i++) { x[i] -= cx; z[i] -= cz; }
  return { x, z, n, w, d };
}

/** The yard: thousands of photo-skinned containers, repainted for every replay frame. */
function Yard({ layout, frames, frame, mode }: { layout: Layout; frames: string[]; frame: number; mode: "real" | "urgency" }) {
  const mats = useSkinMaterials();
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const caps = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tint = useMemo(() => new THREE.Color(), []);
  const cap = layout.n * 5;

  useLayoutEffect(() => {
    const meshes = refs.current, c = caps.current;
    if (!c || meshes.length < SKINS.length || meshes.some((m) => !m)) return;
    const { h, u } = decodeFrame(frames[Math.min(frame, frames.length - 1)]);
    const used = new Array(SKINS.length).fill(0);
    for (let s = 0; s < layout.n; s++) {
      const hh = h[s];
      for (let t = 0; t < hh; t++) {
        const k = pickSkin(s, t + 3);
        const m = meshes[k]!;
        dummy.position.set(layout.x[s], t * TIER_H + BOX_H / 2, layout.z[s]);
        dummy.updateMatrix();
        m.setMatrixAt(used[k], dummy.matrix);
        const v = 0.86 + hash(t, s) * 0.14;
        tint.setRGB(v, v, v); m.setColorAt(used[k], tint);
        used[k]++;
      }
      if (hh > 0 && mode === "urgency") {
        dummy.position.set(layout.x[s], hh * TIER_H + 0.015, layout.z[s]);
        dummy.updateMatrix(); c.setMatrixAt(s, dummy.matrix);
        tint.set(URGENCY_COLORS[u[s]]); c.setColorAt(s, tint);
      } else {
        dummy.position.set(0, -50, 0); dummy.updateMatrix(); c.setMatrixAt(s, dummy.matrix);
      }
    }
    meshes.forEach((m, k) => { m!.count = used[k]; m!.instanceMatrix.needsUpdate = true; if (m!.instanceColor) m!.instanceColor.needsUpdate = true; });
    c.instanceMatrix.needsUpdate = true; if (c.instanceColor) c.instanceColor.needsUpdate = true;
  }, [frame, frames, layout, mode, mats, dummy, tint]);

  return (
    <group>
      {mats.map((m, k) => (
        <instancedMesh key={k} ref={(el) => { refs.current[k] = el; }} args={[undefined, undefined, cap]} frustumCulled={false} castShadow receiveShadow material={m}>
          <boxGeometry args={[1.0, BOX_H, BOX_D]} />
        </instancedMesh>
      ))}
      <instancedMesh ref={caps} args={[undefined, undefined, layout.n]} frustumCulled={false}>
        <boxGeometry args={[0.78, 0.1, 0.22]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
    </group>
  );
}

/** Static cargo for the ship. */
function StaticBoxes({ boxes }: { boxes: { x: number; y: number; z: number; k: number }[] }) {
  const mats = useSkinMaterials();
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const groups = useMemo(() => SKINS.map((_, k) => boxes.filter((b) => b.k === k)), [boxes]);
  useLayoutEffect(() => {
    const d = new THREE.Object3D();
    groups.forEach((list, k) => {
      const m = refs.current[k]; if (!m) return;
      list.forEach((b, i) => { d.position.set(b.x, b.y, b.z); d.updateMatrix(); m.setMatrixAt(i, d.matrix); });
      m.instanceMatrix.needsUpdate = true;
    });
  }, [groups]);
  return <>{mats.map((m, k) => groups[k].length > 0 && (
    <instancedMesh key={k} ref={(el) => { refs.current[k] = el; }} args={[undefined, undefined, groups[k].length]} castShadow receiveShadow material={m} frustumCulled={false}>
      <boxGeometry args={[1.0, BOX_H, BOX_D]} />
    </instancedMesh>
  ))}</>;
}

/* ------------------------------------------------------------------ the port around the yard */

const WATER_Y = -0.9;          // sea level (quay top is y = 0)
const QUAY_Z = 27.5;           // quay edge, before the z-mirror that puts the sea behind the yard
const PAL = { steel: "#2c62c9", steelDark: "#214a9a", yellow: "#e8c62f", grey: "#2d3142", white: "#eef0f7", hullRed: "#9b2f26", hullNavy: "#141a30" };

const tex = (t: THREE.Texture, rx: number, ry: number, mirrored = false) => {
  t.wrapS = t.wrapT = mirrored ? THREE.MirroredRepeatWrapping : THREE.RepeatWrapping;
  t.repeat.set(rx, ry); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
  return t;
};

/** A steel member between two points. */
function Beam({ a, b, w = 0.18, h, m }: { a: [number, number, number]; b: [number, number, number]; w?: number; h?: number; m: THREE.Material }) {
  const { pos, quat, len } = useMemo(() => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    return { pos: A.clone().add(B).multiplyScalar(0.5), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), len: d.length() };
  }, [a, b]);
  return <mesh position={pos} quaternion={quat} castShadow material={m}><boxGeometry args={[w, len, h ?? w]} /></mesh>;
}

/** Real photographs: horizon with a distant ship, asphalt, concrete, sea. */
function useScenePhotos() {
  const base = import.meta.env.BASE_URL;
  const [sky, asphalt, concrete, sea, wnorm] = useLoader(THREE.TextureLoader, ["city_wide.jpg", "asphalt.jpg", "concrete.jpg", "sea.jpg", "waternormals.png"].map((f) => `${base}scene/${f}`));
  return useMemo(() => {
    // city panorama: the skyline photo tiled (mirrored) four times around, top faded into the sky dome
    const img = sky.image as HTMLImageElement;
    const TW = 1024, TH = Math.round(TW * img.height / img.width);
    const cv = document.createElement("canvas"); cv.width = TW * 4; cv.height = TH;
    const g = cv.getContext("2d")!;
    for (let i = 0; i < 4; i++) { g.save(); if (i % 2) { g.translate((i + 1) * TW, 0); g.scale(-1, 1); } else g.translate(i * TW, 0); g.drawImage(img, 0, 0, TW, TH); g.restore(); }
    g.globalCompositeOperation = "destination-out";
    const gr = g.createLinearGradient(0, 0, 0, TH * 0.4); gr.addColorStop(0, "rgba(0,0,0,1)"); gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, cv.width, TH * 0.4);
    const pano = new THREE.CanvasTexture(cv); pano.colorSpace = THREE.SRGBColorSpace; pano.anisotropy = 8;
    pano.wrapS = THREE.RepeatWrapping; pano.offset.x = 0.125;
    return { pano, asphalt: tex(asphalt, 12, 7), earth: tex(asphalt.clone(), 120, 76, true), concrete: tex(concrete, 14, 2), sea: tex(sea, 26, 20, true), wnorm: (() => { wnorm.wrapS = wnorm.wrapT = THREE.RepeatWrapping; return wnorm; })() };
  }, [sky, asphalt, concrete, sea, wnorm]);
}

const HORIZON_FRAC = 0.937;    // where the skyline meets the ground in city_wide.jpg (from the top)
const HAZE = "#b9bcb0";

function Backdrop({ pano }: { pano: THREE.Texture }) {
  const R = 640, tile = (2 * Math.PI * R) / 4, Hh = tile / (3200 / 1305);
  const yb = -(1 - HORIZON_FRAC) * Hh;
  const dome = useMemo(() => {
    const cv = document.createElement("canvas"); cv.width = 4; cv.height = 256;
    const g = cv.getContext("2d")!, gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, "#8fb0b6"); gr.addColorStop(0.55, "#a9c4c6"); gr.addColorStop(1, "#c6d3d0");
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  return (
    <group>
      <mesh><sphereGeometry args={[1500, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshBasicMaterial map={dome} side={THREE.BackSide} fog={false} toneMapped={false} /></mesh>
      <mesh position={[0, yb + Hh / 2, 0]}>
        <cylinderGeometry args={[R, R, Hh, 96, 1, true]} />
        <meshBasicMaterial map={pano} side={THREE.BackSide} transparent fog={false} toneMapped={false} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Sea: reflective animated water (mirror render of the whole port + sun glitter), blended into the photo horizon by fog. */
function Sea({ normals }: { normals: THREE.Texture }) {
  const water = useMemo(() => {
    const w = new Water(new THREE.PlaneGeometry(1800, 900), {
      textureWidth: 768, textureHeight: 768, waterNormals: normals,
      sunDirection: new THREE.Vector3(58, 86, 60).normalize(), sunColor: 0xdfe6ee, waterColor: 0x1a5a72,
      distortionScale: 0.8, fog: true, alpha: 1,
      ...({ size: 0.32 } as object),
    });
    // deeper, less mirror-like sea: lower base reflectance, stronger body colour
    w.material.fragmentShader = w.material.fragmentShader
      .replace("float rf0 = 0.3;", "float rf0 = 0.06;")
      .replace("reflectionSample * 0.9", "reflectionSample * 0.5")
      .replace("max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor", "max( 0.35, dot( surfaceNormal, eyeDirection ) ) * waterColor * 1.6");
    w.rotation.x = -Math.PI / 2; w.position.set(0, WATER_Y, QUAY_Z + 450);
    return w;
  }, [normals]);
  useFrame((_, dt) => { water.material.uniforms.time.value += dt * 0.35; });
  return <primitive object={water} />;
}

/** White water where the sea meets steel and concrete. */
function Foam({ x, z, w, d, kind }: { x: number; z: number; w: number; d: number; kind: "quay" | "hull" }) {
  const map = useMemo(() => {
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = kind === "quay" ? 64 : 256;
    const g = cv.getContext("2d")!;
    if (kind === "quay") {
      const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, "rgba(255,255,255,.75)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 1024, 64);
    } else {
      g.filter = "blur(10px)"; g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 34;
      g.beginPath(); g.moveTo(60, 70); g.lineTo(700, 70); g.quadraticCurveTo(1000, 70, 1000, 128); g.quadraticCurveTo(1000, 186, 700, 186); g.lineTo(60, 186); g.closePath(); g.stroke();
      g.filter = "none";
    }
    for (let i = 0; i < 1800; i++) {                       // speckle breaks the gradient into foam
      const px = hash(i, 3) * 1024, py = hash(i, 9) * cv.height;
      g.globalCompositeOperation = "destination-out"; g.fillStyle = `rgba(0,0,0,${0.25 + hash(i, 5) * 0.6})`;
      g.beginPath(); g.ellipse(px, py, 2 + hash(i, 1) * 9, 1 + hash(i, 2) * 3, 0, 0, 7); g.fill();
    }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [kind]);
  useFrame(({ clock }) => { map.offset.x = Math.sin(clock.elapsedTime * 0.2) * 0.01; });
  return (
    <mesh rotation-x={-Math.PI / 2} position={[x, WATER_Y + 0.03, z]} renderOrder={2}>
      <planeGeometry args={[w, d]} /><meshBasicMaterial map={map} transparent depthWrite={false} opacity={0.8} toneMapped={false} fog />
    </mesh>
  );
}

function EnvLight() {
  const { gl, scene } = useThree();
  useLayoutEffect(() => {
    const pm = new THREE.PMREMGenerator(gl); const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env; scene.environmentIntensity = 0.5;
    return () => { scene.environment = null; env.dispose(); pm.dispose(); };
  }, [gl, scene]);
  return null;
}

function Land({ tx }: { tx: ReturnType<typeof useScenePhotos> }) {
  const zBack = -30, depth = QUAY_Z - zBack, cz = (QUAY_Z + zBack) / 2;
  const blocks = useMemo(() => {
    const out: { x: number; z: number; w: number; d: number }[] = [];
    const colW = 40 * CELL_X + 5, rowD = 6 * CELL_Z + 3.2, cx = (colW + 40 * CELL_X) / 2 - 2.5, czz = (4 * rowD + 6 * CELL_Z) / 2;
    const bays = [40, 40, 30, 30, 36, 36, 36, 24, 24, 24];
    for (let bi = 0; bi < 10; bi++) {
      const ox = (bi < 5 ? 0 : 1) * colW, oz = (bi % 5) * rowD;
      out.push({ x: ox + (bays[bi] * CELL_X) / 2 - CELL_X / 2 - cx, z: oz + (6 * CELL_Z) / 2 - CELL_Z / 2 - czz, w: bays[bi] * CELL_X + 1.3, d: 6 * CELL_Z + 1.1 });
    }
    return out;
  }, []);
  const outlines = useMemo(() => blocks.map((b) => {
    const pts = [[-b.w / 2, -b.d / 2], [b.w / 2, -b.d / 2], [b.w / 2, b.d / 2], [-b.w / 2, b.d / 2], [-b.w / 2, -b.d / 2]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    return new THREE.BufferGeometry().setFromPoints(pts);
  }), [blocks]);
  const dash = (x: number, w: number, z: number) => <mesh rotation-x={-Math.PI / 2} position={[x, 0.03, z]}><planeGeometry args={[w, 0.16]} /><meshStandardMaterial color="#f0c64a" roughness={0.8} /></mesh>;
  return (
    <group>
      {/* body of the quay */}
      <mesh position={[0, -1.1, cz]} receiveShadow castShadow><boxGeometry args={[128, 2.2, depth]} /><meshStandardMaterial map={tx.concrete} color="#b4b6c2" roughness={0.95} /></mesh>
      {/* asphalt yard */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.004, (18.4 + zBack) / 2]} receiveShadow><planeGeometry args={[128, 18.4 - zBack]} /><meshStandardMaterial map={tx.asphalt} color="#d0d3e0" roughness={0.97} /></mesh>
      {/* concrete apron under the cranes */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.006, (18.4 + QUAY_Z) / 2]} receiveShadow><planeGeometry args={[128, QUAY_Z - 18.4]} /><meshStandardMaterial map={tx.concrete} color="#d6d8e2" roughness={0.9} /></mesh>
      {/* yellow safety lines */}
      {dash(0, 128, QUAY_Z - 0.7)}{dash(0, 128, 18.5)}
      {Array.from({ length: 22 }, (_, i) => dash(-60 + i * 5.8, 2.6, QUAY_Z - 3.6))}
      {/* block markings */}
      {blocks.map((b, i) => <lineLoop key={i} position={[b.x, 0.05, b.z]} geometry={outlines[i]}><lineBasicMaterial color="#f0c64a" /></lineLoop>)}
      {/* quay fenders + bollards */}
      {Array.from({ length: 20 }, (_, i) => <mesh key={i} position={[-57 + i * 6, -0.35, QUAY_Z + 0.18]} castShadow><boxGeometry args={[0.5, 0.9, 0.3]} /><meshStandardMaterial color="#15161d" roughness={0.9} /></mesh>)}
      {Array.from({ length: 11 }, (_, i) => <mesh key={i} position={[-60 + i * 12, 0.16, QUAY_Z - 1.4]} castShadow><cylinderGeometry args={[0.16, 0.22, 0.32, 10]} /><meshStandardMaterial color="#1c1d26" roughness={0.6} metalness={0.4} /></mesh>)}
      {/* crane rails */}
      {[25.9, 20.3].map((z) => <mesh key={z} position={[0, 0.03, z]}><boxGeometry args={[124, 0.05, 0.16]} /><meshStandardMaterial color="#45464f" metalness={0.7} roughness={0.4} /></mesh>)}
    </group>
  );
}

/** Ship-to-shore gantry crane: A-frame, stays, box-girder boom, trolley with a spreader and a box on its hooks. */
function Crane({ x, z0, phase, mats }: { x: number; z0: number; phase: number; mats: THREE.Material[][] }) {
  const { steel, dark, yellow, white, glass } = useMemo(() => ({
    steel: new THREE.MeshStandardMaterial({ color: PAL.steel, roughness: 0.5, metalness: 0.35 }),
    dark: new THREE.MeshStandardMaterial({ color: PAL.grey, roughness: 0.6, metalness: 0.4 }),
    yellow: new THREE.MeshStandardMaterial({ color: PAL.yellow, roughness: 0.6, metalness: 0.2 }),
    white: new THREE.MeshStandardMaterial({ color: PAL.white, roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: "#7fb4d8", roughness: 0.15, metalness: 0.6 }),
  }), []);
  const stay = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3b3e52", roughness: 0.6, metalness: 0.5 }), []);
  const gx = 3.3, G = 5.8, H = 10.2, BY = H + 0.8, Z1 = 14.6, Z0 = -5.6, AP: [number, number, number] = [0, H + 6.2, 0.5];
  const trolley = useRef<THREE.Group>(null), hoist = useRef<THREE.Group>(null), ropes = useRef<(THREE.Mesh | null)[]>([]);
  const cargo = useMemo(() => mats[Math.floor(hash(x, 4) * mats.length)], [mats, x]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime * 0.5 + phase;
    const tz = 9.3 + 4.4 * Math.sin(t * 0.7);
    const sy = 6.3 + 2.1 * Math.sin(t * 1.4 + 1);            // spreader height
    if (trolley.current) trolley.current.position.z = tz;
    if (hoist.current) hoist.current.position.y = sy;
    const top = H - 0.5;
    ropes.current.forEach((r) => { if (r) { r.scale.y = Math.max(0.1, top - sy - 0.3); r.position.y = sy + 0.25 + (top - sy - 0.3) / 2; } });
  });
  const L = (sx: number, sz: number, y: number): [number, number, number] => [sx, y, sz];
  return (
    <group position={[x, 0, z0]}>
      {[-gx, gx].map((sx) => (
        <group key={sx}>
          {[0, -G].map((sz) => <group key={sz}>
            <Beam a={L(sx, sz, 0.3)} b={L(sx, sz, H)} w={0.36} m={steel} />
            <mesh position={[sx, 0.22, sz]} castShadow material={yellow}><boxGeometry args={[0.9, 0.44, 0.9]} /></mesh>
            <mesh position={[sx, 0.03, sz]} material={dark}><boxGeometry args={[0.96, 0.08, 0.96]} /></mesh>
          </group>)}
          <Beam a={L(sx, 0, H)} b={L(sx, -G, H)} w={0.4} h={0.34} m={steel} />
          <Beam a={L(sx, 0, H * 0.5)} b={L(sx, -G, H * 0.5)} w={0.2} m={steel} />
          <Beam a={L(sx, 0, 0.6)} b={L(sx, -G, 0.6)} w={0.3} m={yellow} />
          <Beam a={L(sx, 0, 0.6)} b={L(sx, -G, H * 0.5)} w={0.1} m={steel} />
          <Beam a={L(sx, -G, 0.6)} b={L(sx, 0, H * 0.5)} w={0.1} m={steel} />
          <Beam a={L(sx, 0, H * 0.5)} b={L(sx, -G, H)} w={0.1} m={steel} />
          <Beam a={L(sx, -G, H * 0.5)} b={L(sx, 0, H)} w={0.1} m={steel} />
        </group>
      ))}
      {[0, -G].map((sz) => <group key={sz}>
        <Beam a={L(-gx, sz, H)} b={L(gx, sz, H)} w={0.36} m={steel} />
        <Beam a={L(-gx, sz, H * 0.5)} b={L(gx, sz, H * 0.5)} w={0.18} m={steel} />
        <Beam a={L(-gx, sz, 0.6)} b={L(gx, sz, H * 0.5)} w={0.1} m={steel} />
        <Beam a={L(gx, sz, 0.6)} b={L(-gx, sz, H * 0.5)} w={0.1} m={steel} />
      </group>)}
      {/* boom girder, hazard-striped tip and handrails */}
      <mesh position={[0, BY, (Z1 + Z0) / 2]} castShadow receiveShadow material={steel}><boxGeometry args={[1.7, 0.95, Z1 - Z0]} /></mesh>
      <mesh position={[0, BY + 0.5, (Z1 + Z0) / 2]} material={dark}><boxGeometry args={[1.5, 0.06, Z1 - Z0 - 0.4]} /></mesh>
      {[-0.86, 0.86].map((bx) => <Beam key={bx} a={[bx, BY + 0.75, Z0]} b={[bx, BY + 0.75, Z1]} w={0.05} m={yellow} />)}
      <mesh position={[0, BY, Z1 - 0.3]} material={yellow}><boxGeometry args={[1.76, 0.99, 0.6]} /></mesh>
      {[-0.88, 0.88].flatMap((bx) => Array.from({ length: 24 }, (_, i) => <Beam key={`${bx}-${i}`} a={[bx, BY + (i % 2 ? 0.44 : -0.44), Z0 + 0.4 + i * 0.8]} b={[bx, BY + (i % 2 ? -0.44 : 0.44), Z0 + 1.2 + i * 0.8]} w={0.05} h={0.05} m={white} />))}
      {/* A-frame mast, fore- and back-stays */}
      {[[-1.0, 1.8], [1.0, 1.8], [-1.0, -1.6], [1.0, -1.6]].map(([bx, bz], i) => <Beam key={i} a={[bx, BY + 0.4, bz]} b={AP} w={0.22} m={steel} />)}
      <Beam a={[-1, BY + 0.6, 1.8]} b={[1, BY + 0.6, 1.8]} w={0.14} m={steel} />
      <Beam a={[-0.5, BY + 3.0, 0.9]} b={[0.5, BY + 3.0, 0.9]} w={0.12} m={steel} />
      {[-0.55, 0.55].map((bx) => <group key={bx}>
        <Beam a={[bx * 0.3, AP[1], AP[2]]} b={[bx, BY + 0.5, Z1 - 0.4]} w={0.07} m={stay} />
        <Beam a={[bx * 0.3, AP[1] - 0.6, AP[2]]} b={[bx, BY + 0.5, Z1 * 0.62]} w={0.06} m={stay} />
        <Beam a={[bx * 0.3, AP[1], AP[2]]} b={[bx, BY + 0.5, Z0 + 0.3]} w={0.07} m={stay} />
      </group>)}
      {/* machinery house + counterweight */}
      <mesh position={[0, BY + 1.35, Z0 + 1.9]} castShadow material={white}><boxGeometry args={[1.6, 1.4, 2.6]} /></mesh>
      <mesh position={[0, BY + 1.35, Z0 + 1.9]} material={steel}><boxGeometry args={[1.64, 0.3, 2.64]} /></mesh>
      <mesh position={[0, BY + 0.5, Z0 + 0.3]} castShadow material={dark}><boxGeometry args={[1.5, 1.1, 1.3]} /></mesh>
      {/* trolley, cab, ropes, spreader and the box it is lifting */}
      <group ref={trolley} position={[0, 0, 9.3]}>
        <mesh position={[0, BY - 0.85, 0]} castShadow material={dark}><boxGeometry args={[1.3, 0.5, 1.3]} /></mesh>
        <mesh position={[0, BY - 1.5, 0.15]} castShadow material={white}><boxGeometry args={[0.95, 0.7, 0.95]} /></mesh>
        <mesh position={[0, BY - 1.5, 0.64]} material={glass}><boxGeometry args={[0.8, 0.5, 0.05]} /></mesh>
        {[[-0.45, -0.22], [0.45, -0.22], [-0.45, 0.22], [0.45, 0.22]].map(([rx, rz], i) => (
          <mesh key={i} ref={(el) => { ropes.current[i] = el; }} position={[rx, 6, rz]} material={stay}><boxGeometry args={[0.03, 1, 0.03]} /></mesh>
        ))}
        <group ref={hoist} position={[0, 7, 0]}>
          <mesh castShadow material={dark}><boxGeometry args={[1.05, 0.12, 0.52]} /></mesh>
          <mesh position={[0, -0.33, 0]} castShadow receiveShadow material={cargo as unknown as THREE.Material[] as never}><boxGeometry args={[1.0, BOX_H, BOX_D]} /></mesh>
        </group>
      </group>
    </group>
  );
}

/** Painted steel plating: weld seams, rivet rows, rust streaks, scuffs (drawn, deterministic). */
function hullPaint(base: string, rust: number) {
  const cv = document.createElement("canvas"); cv.width = 512; cv.height = 256; const g = cv.getContext("2d")!;
  g.fillStyle = base; g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${hash(i, 1) > 0.5 ? "255,255,255" : "0,0,0"},${hash(i, 2) * 0.05})`; g.fillRect(hash(i, 3) * 512, hash(i, 4) * 256, 2 + hash(i, 5) * 10, 1 + hash(i, 6) * 3); }
  g.strokeStyle = "rgba(0,0,0,.28)"; g.lineWidth = 1.5;
  for (let y = 0; y <= 256; y += 64) { g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(512, y + 0.5); g.stroke(); }
  for (let x = 0; x <= 512; x += 128) { g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, 256); g.stroke(); }
  g.strokeStyle = "rgba(255,255,255,.07)"; for (let y = 3; y <= 256; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
  for (let i = 0; i < 46 * rust; i++) {                     // rust runs from the scuppers and weld lines
    const x = hash(i, 11) * 512, y = hash(i, 12) * 256, len = 25 + hash(i, 13) * 120;
    const gr = g.createLinearGradient(0, y, 0, y + len); gr.addColorStop(0, `rgba(120,55,25,${0.35 * rust})`); gr.addColorStop(1, "rgba(120,55,25,0)");
    g.fillStyle = gr; g.fillRect(x, y, 1.5 + hash(i, 14) * 4, len);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

function HullPart({ geo, color, rough = 0.55, rust = 0.6 }: { geo: THREE.BufferGeometry; color: string; rough?: number; rust?: number }) {
  const map = useMemo(() => hullPaint(color, rust), [color, rust]);
  return <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial map={map} roughness={rough} metalness={0.2} side={THREE.DoubleSide} /></mesh>;
}

function Ship({ x, z, mats }: { x: number; z: number; mats: THREE.Material[][] }) {
  const L = 58, B = 7.6, D = 2.0, F = 2.5, N = 64;
  const parts = useMemo(() => {
    const ring = (u: number): [number, number][] => {                           // [y, z-half-width] per level, left side
      let b = B / 2;
      if (u < 0.07) b *= 0.8 + 0.2 * (u / 0.07);
      else if (u > 0.66) { const t = (u - 0.66) / 0.34; b *= Math.sqrt(Math.max(0, 1 - Math.pow(t, 1.9))); }
      const tb = Math.max(0, (u - 0.66) / 0.34);
      return [[F, b * (1.04 + 0.12 * tb * tb)], [0, b], [-D * 0.45, b * 0.93], [-D, b * 0.55]];
    };
    const pts: number[][][] = [];                                               // station -> 8 ring points [x,y,z]
    for (let i = 0; i <= N; i++) {
      const u = i / N, tb = Math.max(0, (u - 0.66) / 0.34), x0 = -L / 2 + u * L, r = ring(u);
      const rake = (lvl: number) => x0 + 1.6 * tb * tb * lvl;
      const left = r.map(([y, w], k) => [rake((F - y) < 0 ? 0 : (y + D) / (F + D)), y, -w]);
      const right = [...r].reverse().map(([y, w]) => [rake((y + D) / (F + D)), y, w]);
      pts.push([...left, ...right]);
    }
    const strips = (idx: [number, number][]) => {
      const pos: number[] = [], ind: number[] = [];
      idx.forEach(([a, b]) => {
        for (let i = 0; i < N; i++) {
          const p = [pts[i][a], pts[i][b], pts[i + 1][b], pts[i + 1][a]], o = pos.length / 3;
          p.forEach((q) => pos.push(q[0], q[1], q[2]));
          ind.push(o, o + 1, o + 2, o, o + 2, o + 3);
        }
      });
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ind); g.computeVertexNormals();
      const uv: number[] = []; for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 9, (pos[i + 1] + pos[i + 2] * 0.15) / 4.2);
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); return g;
    };
    const cap = new THREE.BufferGeometry(); {                                    // stern transom
      const p = pts[0], pos: number[] = [], ind: number[] = [];
      p.forEach((q) => pos.push(...q)); ind.push(0, 1, 7, 1, 6, 7, 1, 2, 6, 2, 5, 6, 2, 3, 5, 3, 4, 5);
      cap.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); cap.setIndex(ind); cap.computeVertexNormals();
    }
    return { lower: strips([[1, 2], [2, 3], [3, 4], [4, 5], [5, 6]]), upper: strips([[0, 1], [6, 7]]), deck: strips([[7, 0]]), cap };
  }, []);
  const hullLabel = useMemo(() => {
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 96; const g = cv.getContext("2d")!;
    g.fillStyle = "#f2f3f8"; g.font = "bold 66px 'Arial Black', Arial, sans-serif"; g.textBaseline = "middle"; g.fillText("FORESIGHT LINES", 10, 52);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
  }, []);
  const houseTex = useMemo(() => {
    const cv = document.createElement("canvas"); cv.width = 256; cv.height = 128; const g = cv.getContext("2d")!;
    g.fillStyle = "#f4f4f9"; g.fillRect(0, 0, 256, 128);
    g.fillStyle = "#26324f"; for (let r = 0; r < 4; r++) for (let c = 0; c < 10; c++) g.fillRect(10 + c * 24, 10 + r * 28, 15, 13);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, []);
  const cargo = useMemo(() => {
    const out: { x: number; y: number; z: number; k: number }[] = [];
    for (let bay = 0; bay < 40; bay++) {
      const bx = -L / 2 + 14 + bay * 1.06;
      if (bx > L / 2 - 9) break;
      const taper = Math.max(0.45, 1 - Math.max(0, bx - (L / 2 - 22)) / 15);
      const cols = Math.max(4, Math.round(10 * taper));
      for (let c = 0; c < cols; c++) {
        const cz = (c - (cols - 1) / 2) * 0.66;
        const hgt = 2 + Math.floor(hash(bay, c) * 4);
        for (let t = 0; t < hgt; t++) out.push({ x: bx, y: F + BOX_H / 2 + 0.03 + t * 0.52, z: cz, k: pickSkin(bay + t * 7, c + 11) });
      }
    }
    return out;
  }, []);
  const grp = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (grp.current) { grp.current.position.y = WATER_Y + Math.sin(clock.elapsedTime * 0.7) * 0.035; grp.current.rotation.x = Math.sin(clock.elapsedTime * 0.5) * 0.004; } });
  return (
    <group ref={grp} position={[x, WATER_Y, z]}>
      <HullPart geo={parts.lower} color={PAL.hullRed} rough={0.7} rust={0.3} />
      <HullPart geo={parts.upper} color={PAL.hullNavy} rough={0.5} />
      <HullPart geo={parts.cap} color={PAL.hullNavy} />
      <HullPart geo={parts.deck} color="#6f7486" rough={0.8} />
      {[-1, 1].map((sd) => <mesh key={sd} position={[-2, F * 0.5, sd * (B / 2) * 1.032]} rotation-y={sd > 0 ? 0 : Math.PI}><planeGeometry args={[17, 1.45]} /><meshBasicMaterial map={hullLabel} transparent toneMapped={false} side={THREE.DoubleSide} /></mesh>)}
      {/* deckhouse, bridge, funnel, mast */}
      <mesh position={[-L / 2 + 7.8, F + 1.4, 0]} castShadow material={new THREE.MeshStandardMaterial({ map: houseTex, roughness: 0.6 })}><boxGeometry args={[4.4, 2.8, B * 0.8]} /></mesh>
      <mesh position={[-L / 2 + 7.8, F + 3.35, 0]} castShadow><boxGeometry args={[3.6, 1.1, B * 0.94]} /><meshStandardMaterial color="#f4f4f9" roughness={0.6} /></mesh>
      <mesh position={[-L / 2 + 7.8, F + 3.45, 0]}><boxGeometry args={[3.64, 0.45, B * 0.96]} /><meshStandardMaterial color="#27324f" roughness={0.2} metalness={0.6} /></mesh>
      <mesh position={[-L / 2 + 5.4, F + 3.3, 0]} castShadow><boxGeometry args={[1.9, 2.4, 2.0]} /><meshStandardMaterial color={PAL.hullNavy} roughness={0.6} /></mesh>
      <mesh position={[-L / 2 + 5.4, F + 4.0, 0]}><boxGeometry args={[1.94, 0.5, 2.04]} /><meshStandardMaterial color="#d8402f" roughness={0.6} /></mesh>
      <mesh position={[-L / 2 + 7.8, F + 4.9, 0]}><cylinderGeometry args={[0.03, 0.03, 1.8, 6]} /><meshStandardMaterial color="#ddd" /></mesh>
      <StaticBoxes boxes={cargo} />
    </group>
  );
}

/** Floodlight mast. */
function Mast({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 4.4, 0]} castShadow><cylinderGeometry args={[0.09, 0.15, 8.8, 8]} /><meshStandardMaterial color="#8a8d9c" metalness={0.6} roughness={0.4} /></mesh>
      <mesh position={[0, 8.9, 0]} castShadow><boxGeometry args={[1.9, 0.22, 0.5]} /><meshStandardMaterial color="#2a2c38" /></mesh>
      {[-0.7, -0.23, 0.23, 0.7].map((lx) => <mesh key={lx} position={[lx, 8.76, 0]}><boxGeometry args={[0.36, 0.06, 0.38]} /><meshStandardMaterial color="#fff6d8" emissive="#fff0b0" emissiveIntensity={1.4} toneMapped={false} /></mesh>)}
    </group>
  );
}

function Shed({ x, z, w, d }: { x: number; z: number; w: number; d: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 1.6, 0]} castShadow receiveShadow><boxGeometry args={[w, 3.2, d]} /><meshStandardMaterial color="#dfe1ea" roughness={0.8} /></mesh>
      <mesh position={[0, 3.45, 0]} castShadow><boxGeometry args={[w + 0.3, 0.3, d + 0.3]} /><meshStandardMaterial color="#8a90a8" roughness={0.7} /></mesh>
      <mesh position={[0, 1.9, 0]}><boxGeometry args={[w + 0.04, 0.5, d + 0.04]} /><meshStandardMaterial color={PAL.steel} roughness={0.6} /></mesh>
      {Array.from({ length: Math.floor(d / 3.2) }, (_, i) => <mesh key={i} position={[w / 2 + 0.02, 1.0, -d / 2 + 1.6 + i * 3.2]}><boxGeometry args={[0.05, 1.8, 2.3]} /><meshStandardMaterial color="#4a4f66" roughness={0.6} /></mesh>)}
    </group>
  );
}

/** Terminal tractor + trailer carrying a box, looping along the lane behind the cranes. */
function Truck({ z, speed, offset, mats, k }: { z: number; speed: number; offset: number; mats: THREE.Material[][]; k: number }) {
  const g = useRef<THREE.Group>(null);
  useFrame(({ clock }) => { if (g.current) { const s = ((clock.elapsedTime * speed + offset) % 124) - 62; g.current.position.x = s; } });
  return (
    <group ref={g} position={[0, 0, z]} rotation-y={speed > 0 ? 0 : Math.PI}>
      <mesh position={[-0.05, 0.24, 0]} castShadow><boxGeometry args={[1.35, 0.1, 0.42]} /><meshStandardMaterial color="#20222b" roughness={0.7} /></mesh>
      <mesh position={[0.78, 0.33, 0]} castShadow><boxGeometry args={[0.42, 0.42, 0.42]} /><meshStandardMaterial color="#e4572e" roughness={0.55} /></mesh>
      <mesh position={[0.94, 0.42, 0]}><boxGeometry args={[0.04, 0.2, 0.36]} /><meshStandardMaterial color="#7fb4d8" roughness={0.2} metalness={0.5} /></mesh>
      <mesh position={[-0.05, 0.54, 0]} castShadow receiveShadow material={mats[k] as unknown as THREE.Material as never}><boxGeometry args={[1.0, BOX_H, BOX_D * 0.8]} /></mesh>
      {[[-0.55, 0.22], [-0.25, 0.22], [0.75, 0.22], [-0.55, -0.22], [-0.25, -0.22], [0.75, -0.22]].map(([wx, wz], i) => <mesh key={i} position={[wx, 0.09, wz]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.09, 0.09, 0.07, 10]} /><meshStandardMaterial color="#111" /></mesh>)}
    </group>
  );
}

const ROADS = [-112, -146, -174, -202, -234, -268, -304];

/** Street trees along the roads (instanced). */
function Trees() {
  const crown = useRef<THREE.InstancedMesh>(null), trunk = useRef<THREE.InstancedMesh>(null);
  const pts = useMemo(() => {
    const out: [number, number, number][] = [];
    ROADS.forEach((z, ri) => { for (let x = -330; x <= 330; x += 11) { const j = hash(x, ri); if (j < 0.22) continue; out.push([x + (j - 0.5) * 3, z + (hash(ri, x) < 0.5 ? 6.3 : -6.3), 0.8 + hash(x, ri + 4) * 0.6]); } });
    return out;
  }, []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D(), c = new THREE.Color();
    pts.forEach(([x, z, sc], i) => {
      d.position.set(x, 1.4 * sc + 0.6, z); d.scale.setScalar(sc); d.updateMatrix(); crown.current!.setMatrixAt(i, d.matrix);
      c.setHSL(0.28 + hash(i, 3) * 0.05, 0.42, 0.13 + hash(i, 4) * 0.08); crown.current!.setColorAt(i, c);
      d.position.set(x, 0.5 * sc, z); d.scale.set(sc, sc, sc); d.updateMatrix(); trunk.current!.setMatrixAt(i, d.matrix);
    });
    crown.current!.instanceMatrix.needsUpdate = true; if (crown.current!.instanceColor) crown.current!.instanceColor.needsUpdate = true; trunk.current!.instanceMatrix.needsUpdate = true;
  }, [pts]);
  return (
    <>
      <instancedMesh ref={crown} args={[undefined, undefined, pts.length]} castShadow frustumCulled={false}><icosahedronGeometry args={[1.5, 1]} /><meshStandardMaterial roughness={0.9} /></instancedMesh>
      <instancedMesh ref={trunk} args={[undefined, undefined, pts.length]} frustumCulled={false}><cylinderGeometry args={[0.1, 0.14, 1.2, 6]} /><meshStandardMaterial color="#4a3a2a" roughness={1} /></instancedMesh>
    </>
  );
}

/** Everything behind the terminal: the ground to the horizon, a road, warehouses and the city blocks. */
function Earth({ tx }: { tx: ReturnType<typeof useScenePhotos> }) {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.03, QUAY_Z - 450]} receiveShadow><planeGeometry args={[1800, 900]} /><meshStandardMaterial map={tx.earth} color="#b9b3a8" roughness={1} /></mesh>
      <mesh position={[0, -0.55, QUAY_Z + 0.3]}><boxGeometry args={[1800, 1.1, 0.6]} /><meshStandardMaterial color="#6f727c" roughness={0.95} /></mesh>
      {/* main road and rail behind the terminal */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.0, -52]} receiveShadow><planeGeometry args={[1800, 9]} /><meshStandardMaterial color="#4a4c55" roughness={0.95} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, -52]}><planeGeometry args={[1800, 0.18]} /><meshStandardMaterial color="#e9e3c9" roughness={0.9} /></mesh>
      {ROADS.map((z) => (
        <group key={z}>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.01, z]} receiveShadow><planeGeometry args={[1800, 9]} /><meshStandardMaterial color="#44464e" roughness={0.95} /></mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.02, z]}><planeGeometry args={[1800, 0.16]} /><meshStandardMaterial color="#e8e2c6" roughness={0.9} /></mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, z + 5.2]}><planeGeometry args={[1800, 1.4]} /><meshStandardMaterial color="#c4c0b6" roughness={1} /></mesh>
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.015, z - 5.2]}><planeGeometry args={[1800, 1.4]} /><meshStandardMaterial color="#c4c0b6" roughness={1} /></mesh>
        </group>
      ))}
      <Trees />
      {[-46, -58].map((z) => <mesh key={z} rotation-x={-Math.PI / 2} position={[0, 0.02, z]}><planeGeometry args={[1800, 0.14]} /><meshStandardMaterial color="#2b2c33" roughness={0.6} metalness={0.4} /></mesh>)}
    </group>
  );
}

const FACADES = [
  { file: "facade_metal.jpg", w: 18, h: 6, d: 36, cell: 9, tint: 1, rough: 0.8, metal: 0.25 },   // warehouse
  { file: "facade_mid.jpg", w: 12, h: 15, d: 12, cell: 6, tint: 1, rough: 0.7, metal: 0.05 },    // office slab
  { file: "facade_apt.jpg", w: 11, h: 19, d: 11, cell: 5.5, tint: 1, rough: 0.85, metal: 0 },    // apartment block
  { file: "facade_office.jpg", w: 10, h: 26, d: 10, cell: 5.5, tint: 1, rough: 0.6, metal: 0.05 },// concrete office
  { file: "facade_glass.jpg", w: 9, h: 40, d: 9, cell: 5, tint: 1, rough: 0.22, metal: 0.45 },    // glass tower
];

function City() {
  const base = import.meta.env.BASE_URL;
  const texs = useLoader(THREE.TextureLoader, FACADES.map((f) => `${base}scene/${f.file}`));
  const kinds = useMemo(() => FACADES.map((f, k) => {
    const wall = new THREE.BoxGeometry(f.w, f.h, f.d);
    const uv = wall.attributes.uv as THREE.BufferAttribute, nrm = wall.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
      if (ny > 0.5) { uv.setXY(i, 0.5, 0.5); continue; }
      uv.setXY(i, uv.getX(i) * (nx > 0.5 ? f.d : f.w) / f.cell, uv.getY(i) * f.h / f.cell);
    }
    // roof: parapet slab and a few plant boxes
    const slab = new THREE.BoxGeometry(f.w + 0.3, 0.35, f.d + 0.3); slab.translate(0, f.h / 2 + 0.17, 0);
    const plant = new THREE.BoxGeometry(f.w * 0.3, 0.9, f.d * 0.18); plant.translate(f.w * 0.15, f.h / 2 + 0.8, f.d * 0.1);
    const plant2 = new THREE.BoxGeometry(f.w * 0.18, 0.6, f.w * 0.18); plant2.translate(-f.w * 0.22, f.h / 2 + 0.65, -f.d * 0.2);
    const g = mergeGeometries([wall, slab, plant, plant2], true)!;
    const t = texs[k]; t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const wallM = new THREE.MeshStandardMaterial({ map: t, roughness: f.rough, metalness: f.metal });
    const roofM = new THREE.MeshStandardMaterial({ color: "#7d8088", roughness: 0.95 });
    return { g, m: [wallM, roofM, roofM, roofM], h: f.h };
  }), [texs]);
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const items = useMemo(() => {
    const out: { k: number; x: number; z: number; s: number; r: number; c: number }[] = [];
    const row = (z: number, step: number, pick: (h: number) => number, sMin: number, sMax: number, skip: number) => {
      const half = 210 + Math.abs(z) * 1.25;
      for (let x = -half, j = 0; x <= half; x += step, j++) {
        const h = hash(z * 0.37 + j, 21);
        if (h < skip || Math.abs(x) < 10) continue;
        out.push({ k: pick(hash(j, z)), x: x + (hash(j, z + 5) - 0.5) * step * 0.25, z: z + (hash(j + 3, z) - 0.5) * 5, s: sMin + hash(j, z + 9) * (sMax - sMin), r: hash(j, z + 11) < 0.25 ? Math.PI / 2 : 0, c: 0.86 + hash(j, z + 13) * 0.18 });
      }
    };
    row(-92, 46, () => 0, 0.9, 1.15, 0.08);                               // dock warehouses
    [-132, -160, -188, -216].forEach((z) => row(z, 27, (h) => (h < 0.4 ? 1 : h < 0.75 ? 2 : 3), 0.8, 1.25, 0.18));
    [-252, -286, -322].forEach((z) => row(z, 30, (h) => (h < 0.45 ? 3 : 4), 0.85, 1.35, 0.15));
    return out;
  }, []);
  useLayoutEffect(() => {
    const d = new THREE.Object3D(), col = new THREE.Color();
    kinds.forEach((kd, k) => {
      const m = refs.current[k]; if (!m) return;
      const list = items.filter((t) => t.k === k); m.count = list.length;
      list.forEach((t, i) => {
        d.position.set(t.x, (kd.h * t.s) / 2, t.z); d.rotation.set(0, t.r, 0); d.scale.setScalar(t.s); d.updateMatrix();
        m.setMatrixAt(i, d.matrix); col.setScalar(t.c); m.setColorAt(i, col);
      });
      m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }, [items, kinds]);
  return <>{kinds.map((kd, k) => (
    <instancedMesh key={k} ref={(el) => { refs.current[k] = el; }} args={[kd.g, kd.m, items.length]} castShadow receiveShadow frustumCulled={false} />
  ))}</>;
}

function Port() {
  const tx = useScenePhotos();
  const mats = useSkinMaterials();
  return (
    <group>
      <Backdrop pano={tx.pano} />
      <Earth tx={tx} />
      <City />
      <Sea normals={tx.wnorm} />
      <group>
        <Land tx={tx} />
        <Foam kind="quay" x={0} z={QUAY_Z + 0.55} w={128} d={1.2} />
        <Foam kind="hull" x={-4} z={31.9} w={64} d={13} />
        {[-14, 2, 18].map((cx, i) => <Crane key={cx} x={cx} z0={25.9} phase={i * 2.1} mats={mats} />)}
        <Ship x={-4} z={31.9} mats={mats} />
        {[-46, -30, 30, 46].map((mx) => <Mast key={mx} x={mx} z={19.4} />)}
        <Shed x={-56} z={4} w={9} d={24} /><Shed x={56} z={-2} w={9} d={20} />
        <Truck z={18.9} speed={2.4} offset={0} mats={mats} k={0} /><Truck z={18.9} speed={2.4} offset={60} mats={mats} k={3} /><Truck z={18.9} speed={-2.0} offset={30} mats={mats} k={1} />
      </group>
    </group>
  );
}

export interface YardSceneProps {
  blocks: BlockDim[];
  frames: string[];
  frame?: number;
  mode?: "real" | "urgency";
  className?: string;
  // legacy props from the earlier hero scene - accepted and ignored
  cinematic?: boolean; playing?: boolean; interval?: number; ship?: boolean; onFrame?: (i: number) => void;
}

export default function YardScene({ blocks, frames, frame = 0, mode = "urgency", className }: YardSceneProps) {
  const layout = useMemo(() => buildLayout(blocks), [blocks]);
  return (
    <Canvas
      className={className} shadows dpr={[1, 2]}
      gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
      camera={{ position: [24, 19, 86], fov: 34, near: 1, far: 3000 }}
    >
      <color attach="background" args={["#a9c4c6"]} />
      <fog attach="fog" args={[HAZE, 90, 620]} />
      <hemisphereLight args={["#fbf4f2", "#9aa3b8", 1.15]} />
      <directionalLight position={[58, 86, 60]} intensity={2.4} color="#fff3e2" castShadow shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-78} shadow-camera-right={78} shadow-camera-top={62} shadow-camera-bottom={-62} shadow-camera-near={10} shadow-camera-far={300} shadow-bias={-0.0003} />
      <directionalLight position={[-50, 30, -40]} intensity={0.5} color="#cfd6ff" />
      <EnvLight />
      <Port />
      <Yard layout={layout} frames={frames} frame={frame} mode={mode} />
      <OrbitControls target={[0, 3, -2]} enablePan={false} minPolarAngle={0.5} maxPolarAngle={1.5} minAzimuthAngle={-0.45} maxAzimuthAngle={0.95} minDistance={24} maxDistance={230} />
    </Canvas>
  );
}
