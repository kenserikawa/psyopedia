/**
 * Arnés de render del descenso: se ejecuta en Chrome headless (ver render.mjs).
 *
 * Reutiliza la escena del journey 3D como plató y la filma frame a frame con
 * tiempo determinista (`frameloop="never"` + `advance`). Por cada frame envía
 * un JPEG al servidor local; en los frames clave guarda además los stills en
 * WebP y mide sobre máscaras del hielo la calibración que la web necesita.
 */
import { useEffect, useMemo, useRef } from "react";
import { createRoot } from "react-dom/client";
import { Canvas, useFrame, useThree, type RootState } from "@react-three/fiber";
import { EffectComposer, Bloom, DepthOfField, ChromaticAberration } from "@react-three/postprocessing";
import { BlendFunction } from "postprocessing";
import * as THREE from "three";
import { SimplexNoise } from "three/addons/math/SimplexNoise.js";
import {
  ICEBERG_CAMERA_FOV,
  ICEBERG_ORIGIN_Y,
  ICEBERG_SCALE,
  SEA_LEVEL_Y,
  buildIcebergGeometry,
} from "../../src/lib/iceberg-geometry";
import DepthAtmosphere from "../../src/components/iceberg/DepthAtmosphere";
import LightShafts from "../../src/components/iceberg/LightShafts";
import SeaSurface from "../../src/components/iceberg/SeaSurface";
import MarineSnow from "../../src/components/iceberg/MarineSnow";
import ProceduralIceberg from "../../src/components/iceberg/ProceduralIceberg";
import UnderwaterDistortion from "../../src/components/iceberg/UnderwaterDistortion";
import { sampleLevels } from "../../src/components/iceberg/levelSampling";
import { useIcebergStore } from "../../src/components/iceberg/useIcebergStore";
import {
  FPS,
  FRAMES,
  REF_H,
  REF_W,
  RENDER_H,
  RENDER_W,
  STATION_FRAMES,
  atmosphereAt,
  icebergRotation,
  mulberry32,
  shotAt,
  stationVt,
  waterlineVt,
  withSeed,
} from "./path";
import { DEFAULT_ROTATION, OVERVIEW_W, PROFILE_K, ZONE_BOUNDS, deformGeometry, deformY, stripHeight } from "./profile";
import { backgroundStops, worldToImage } from "../../src/lib/iceberg-profile";
import { placeDots } from "../../src/lib/iceberg-descent";

const params = new URLSearchParams(location.search);
const SEED = Number(params.get("seed") ?? 12);
const ONLY = params.get("frames")?.split(",").map(Number) ?? null;
const PHASES = (params.get("phase") ?? "descent,floes").split(",");

/* ─── Comunicación con render.mjs ──────────────────────────────────────── */

async function save(path: string, body: Blob | string) {
  const res = await fetch(`/save?path=${encodeURIComponent(path)}`, { method: "POST", body });
  if (!res.ok) throw new Error(`save ${path}: ${res.status}`);
}
const log = (msg: string) => fetch("/log", { method: "POST", body: msg });
const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob vacío"))), type, quality),
  );
const pad = (i: number) => String(i).padStart(4, "0");

function canvas2d(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  return { c, ctx };
}

/* ─── Escena ───────────────────────────────────────────────────────────── */

/** El punto que enfoca el DOF; lo mueve el director en cada frame. */
const focusTarget = new THREE.Vector3(0, 0, 0);

/**
 * Cielo con degradado. El journey usa un color plano de fondo; en un still a
 * 2400 px eso se lee como un hueco. Se apaga al sumergirse.
 */
function SkyDome() {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        transparent: true,
        uniforms: {
          uTop: { value: new THREE.Color("#9cc2db") },
          uHorizon: { value: new THREE.Color("#cfe5f2") },
          uOpacity: { value: 1 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uTop; uniform vec3 uHorizon; uniform float uOpacity;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            gl_FragColor = vec4(mix(uHorizon, uTop, pow(h, 0.55)), uOpacity);
          }
        `,
      }),
    [],
  );
  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position);
    const p = useIcebergStore.getState().scrollProgress;
    // eslint-disable-next-line react-hooks/immutability -- uniforms de Three.js: mutación por frame, como en ProceduralIceberg
    material.uniforms.uOpacity.value = 1 - THREE.MathUtils.smoothstep(p, 0.03, 0.12);
  });
  return (
    <mesh ref={mesh} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[200, 48, 24]} />
    </mesh>
  );
}

/** Cuánto está la cámara bajo el agua, según el progreso de atmósfera. */
const submergedAt = (progress: number) => THREE.MathUtils.smoothstep(progress, 0.05, 0.2);

/**
 * Agua con degradado: más clara hacia la superficie y más densa hacia abajo,
 * con un resplandor cenital mientras llega luz. El journey usa el `bgColor`
 * plano, que a 2400 px se lee como un fondo de diapositiva.
 */
function WaterDome() {
  const mesh = useRef<THREE.Mesh>(null);
  const sample = useRef(sampleLevels(0));
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        transparent: true,
        uniforms: {
          uBg: { value: new THREE.Color() },
          uOpacity: { value: 0 },
          uGlow: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uBg; uniform float uOpacity; uniform float uGlow;
          varying vec3 vDir;
          void main() {
            float y = vDir.y;
            vec3 c = uBg * (1.0 + 0.55 * clamp(y, 0.0, 1.0)) * (1.0 - 0.5 * clamp(-y, 0.0, 1.0));
            c += vec3(0.55, 0.8, 1.0) * pow(max(y, 0.0), 4.0) * uGlow;
            gl_FragColor = vec4(c, uOpacity);
          }
        `,
      }),
    [],
  );
  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position);
    const p = useIcebergStore.getState().scrollProgress;
    const s = sampleLevels(p, sample.current);
    material.uniforms.uBg.value.copy(s.bgColor);
    // eslint-disable-next-line react-hooks/immutability -- uniforms de Three.js: mutación por frame, como en ProceduralIceberg
    material.uniforms.uOpacity.value = submergedAt(p);
    material.uniforms.uGlow.value = s.godRayIntensity * 0.35;
  });
  return (
    <mesh ref={mesh} material={material} renderOrder={-9} frustumCulled={false}>
      <sphereGeometry args={[190, 48, 24]} />
    </mesh>
  );
}

/**
 * Facetas del hielo: bajo el agua, el material de transmisión deja ver el
 * fondo a través del témpano y la pared se queda en una mancha plana. Esta
 * capa aditiva aclara las caras que miran a la luz de la superficie, así que
 * el relieve se lee a cualquier profundidad.
 */
const deepTint = new THREE.Color("#4f9fe8");

/** `fog={false}`: en el perfil (ortográfica) la distancia a la cámara no significa profundidad. */
function IceFacets({ geometry, fog = true }: { geometry: THREE.BufferGeometry; fog?: boolean }) {
  const sample = useRef(sampleLevels(0));
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: new THREE.Color("#bfe6ff") },
          uIntensity: { value: 0.1 },
          uFog: { value: 0.014 },
          uLight: { value: new THREE.Vector3(0.45, 1, 0.65).normalize() },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalW; varying vec3 vWorld;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor; uniform float uIntensity; uniform float uFog; uniform vec3 uLight;
          varying vec3 vNormalW; varying vec3 vWorld;
          void main() {
            vec3 n = normalize(vNormalW);
            float lambert = max(dot(n, uLight), 0.0);
            float up = smoothstep(-0.3, 1.0, n.y);
            float d = distance(cameraPosition, vWorld);
            float fog = exp(-uFog * uFog * d * d);
            gl_FragColor = vec4(uColor * (lambert * 0.65 + up * 0.35) * uIntensity * fog, 1.0);
          }
        `,
      }),
    [],
  );
  useFrame(() => {
    const p = useIcebergStore.getState().scrollProgress;
    const s = sampleLevels(p, sample.current);
    // eslint-disable-next-line react-hooks/immutability -- uniforms de Three.js: mutación por frame, como en ProceduralIceberg
    material.uniforms.uIntensity.value = 0.07 + 0.2 * submergedAt(p) * (1 - 0.55 * p);
    material.uniforms.uFog.value = fog ? s.fogDensity : 0;
    // En el fondo la poca luz que queda es azul: sin esto el hielo se agrisa.
    material.uniforms.uColor.value.set("#bfe6ff").lerp(deepTint, p);
  });
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={[0, ICEBERG_ORIGIN_Y, 0]}
      scale={ICEBERG_SCALE * 1.003}
      renderOrder={2}
    />
  );
}

/** Los haces de luz son de agua: vistos desde el aire parecen muros brillantes. */
function UnderwaterOnly({ children }: { children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    if (group.current) group.current.visible = camera.position.y < SEA_LEVEL_Y - 0.15;
  });
  return <group ref={group}>{children}</group>;
}

/** PostFX del journey sin viñeta ni grano: esos los pone el CSS encima del vídeo. */
function RenderFX() {
  // Refs de callback: ver el comentario de PostFX.tsx sobre wrapEffect.
  const ca = useRef<{ offset?: { value?: THREE.Vector2 } & Partial<THREE.Vector2> } | null>(null);
  const dof = useRef<{ target?: THREE.Vector3 } | null>(null);
  const bloom = useRef<{ luminanceMaterial?: { threshold: number } } | null>(null);
  const sample = useRef(sampleLevels(0));
  useFrame(() => {
    const p = useIcebergStore.getState().scrollProgress;
    const s = sampleLevels(p, sample.current);
    dof.current?.target?.copy(focusTarget);
    // Sobre el agua el cielo claro supera el umbral y el bloom lo quema.
    if (bloom.current?.luminanceMaterial) bloom.current.luminanceMaterial.threshold = 0.93 - 0.28 * submergedAt(p);
    const off = ca.current?.offset;
    if (off?.value?.set) off.value.set(s.chromaticAberration, s.chromaticAberration);
    else off?.set?.(s.chromaticAberration, s.chromaticAberration);
  });
  return (
    <EffectComposer multisampling={4}>
      <UnderwaterDistortion />
      <Bloom
        ref={(e: unknown) => {
          bloom.current = e as typeof bloom.current;
        }}
        luminanceThreshold={0.93}
        intensity={0.6}
        radius={0.5}
        mipmapBlur
      />
      <DepthOfField
        ref={(e: unknown) => {
          dof.current = e as typeof dof.current;
        }}
        target={[0, 0, 0]}
        focalLength={0.05}
        bokehScale={3}
      />
      <ChromaticAberration
        ref={(e: unknown) => {
          ca.current = e as typeof ca.current;
        }}
        blendFunction={BlendFunction.NORMAL}
        offset={[0.0006, 0.0006]}
      />
    </EffectComposer>
  );
}

const MASK_LAYER = 1;
const maskFull = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false });
const maskAbove = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  toneMapped: false,
  fog: false,
  // Solo lo que asoma por encima de la lámina de agua.
  clippingPlanes: [new THREE.Plane(new THREE.Vector3(0, 1, 0), -SEA_LEVEL_Y)],
});

interface Rig {
  get: () => RootState;
  ice: THREE.Group;
  mask: THREE.Mesh;
}

function Descent({ geometry, onReady }: { geometry: THREE.BufferGeometry; onReady: (rig: Rig) => void }) {
  const get = useThree((s) => s.get);
  const ice = useRef<THREE.Group>(null);
  const mask = useRef<THREE.Mesh>(null);
  useEffect(() => {
    mask.current!.layers.set(MASK_LAYER);
    onReady({ get, ice: ice.current!, mask: mask.current! });
  }, [get, onReady]);
  return (
    <>
      <SkyDome />
      <WaterDome />
      <DepthAtmosphere />
      <UnderwaterOnly>
        <LightShafts />
      </UnderwaterOnly>
      <SeaSurface />
      <MarineSnow />
      <group ref={ice}>
        <ProceduralIceberg geometry={geometry} />
        <IceFacets geometry={geometry} />
        {/* Gemelo para las máscaras: vive en otra capa y la cámara no lo ve al filmar. */}
        <mesh
          ref={mask}
          geometry={geometry}
          material={maskFull}
          position={[0, ICEBERG_ORIGIN_Y, 0]}
          scale={ICEBERG_SCALE}
        />
      </group>
      <RenderFX />
    </>
  );
}

/* ─── Medidas sobre las máscaras ───────────────────────────────────────── */

type Pt = [number, number];

/** Pinta la máscara del hielo (blanco sobre negro) con la cámara del frame. */
function renderMask(rig: Rig, material: THREE.Material) {
  const { gl, scene, camera } = rig.get();
  const previous = { bg: scene.background, fog: scene.fog, layers: camera.layers.mask, autoClear: gl.autoClear };
  rig.mask.material = material;
  scene.background = new THREE.Color(0x000000);
  scene.fog = null;
  camera.layers.set(MASK_LAYER);
  gl.autoClear = true;
  gl.localClippingEnabled = true;
  gl.setRenderTarget(null);
  gl.render(scene, camera);
  scene.background = previous.bg;
  scene.fog = previous.fog;
  camera.layers.mask = previous.layers;
  gl.autoClear = previous.autoClear;
}

/** Lee la máscara del canvas WebGL como una función (x, y) de referencia → 0..1. */
function readMask(gl: THREE.WebGLRenderer) {
  const { c, ctx } = canvas2d(RENDER_W, RENDER_H);
  ctx.drawImage(gl.domElement, 0, 0);
  const data = ctx.getImageData(0, 0, RENDER_W, RENDER_H).data;
  const k = RENDER_W / REF_W;
  const at = (x: number, y: number) => {
    const px = Math.min(RENDER_W - 1, Math.max(0, Math.floor((x + 0.5) * k)));
    const py = Math.min(RENDER_H - 1, Math.max(0, Math.floor((y + 0.5) * k)));
    return data[(py * RENDER_W + px) * 4] / 255;
  };
  return { canvas: c, at };
}

/** Simplificación de Douglas-Peucker: los polígonos van al JSON de calibración. */
function simplify(points: Pt[], tolerance: number): Pt[] {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points[points.length - 1]];
  let index = 0;
  let max = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const d = Math.abs(dy * x - dx * y + b[0] * a[1] - b[1] * a[0]) / len;
    if (d > max) {
      max = d;
      index = i;
    }
  }
  if (max <= tolerance) return [a, b];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

/**
 * Región de dots: el hielo visible dentro de una ventana segura, recorrido por
 * filas y encogido `inset` por cada lado. Devuelve el contorno (borde izquierdo
 * de arriba abajo y derecho de abajo arriba).
 */
function regionFromMask(
  at: (x: number, y: number) => number,
  win: { x0: number; x1: number; y0: number; y1: number },
  inset: number,
): Pt[] {
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let y = win.y0; y <= win.y1; y += 6) {
    let xl = -1;
    let xr = -1;
    for (let x = win.x0; x <= win.x1; x += 2) {
      if (at(x, y) > 0.5) {
        if (xl < 0) xl = x;
        xr = x;
      }
    }
    if (xl < 0 || xr - xl < inset * 2 + 40) continue;
    left.push([xl + inset, y]);
    right.push([xr - inset, y]);
  }
  // Arriba y abajo no hace falta encoger: la ventana segura ya deja margen.
  if (left.length < 2) return [];
  const outline = [...left, ...right.reverse()];
  return simplify(outline, 3).map(([x, y]) => [Math.round(x), Math.round(y)] as Pt);
}

/** Centro horizontal del hielo en una franja de filas: el `focusX` de la estación. */
function iceCenter(at: (x: number, y: number) => number, y0: number, y1: number): number {
  const centers: number[] = [];
  for (let y = y0; y <= y1; y += 10) {
    let xl = -1;
    let xr = -1;
    for (let x = 0; x < REF_W; x += 2) {
      if (at(x, y) > 0.5) {
        if (xl < 0) xl = x;
        xr = x;
      }
    }
    if (xl >= 0) centers.push((xl + xr) / 2);
  }
  centers.sort((a, b) => a - b);
  return centers.length ? centers[Math.floor(centers.length / 2)] : REF_W / 2;
}

/** Dibuja una región sobre el frame para revisarla a ojo. */
async function preview(frame: HTMLCanvasElement, regions: Pt[][], name: string) {
  const { c, ctx } = canvas2d(REF_W, REF_H);
  ctx.drawImage(frame, 0, 0, REF_W, REF_H);
  ctx.lineWidth = 2;
  const colors = ["#ffde59", "#ff5c8a"];
  regions.forEach((poly, i) => {
    if (!poly.length) return;
    ctx.strokeStyle = colors[i % colors.length];
    ctx.beginPath();
    poly.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
    ctx.stroke();
  });
  await save(`preview/${name}.jpg`, await toBlob(c, "image/jpeg", 0.85));
}

/* ─── Director del descenso ────────────────────────────────────────────── */

/** Franja visible de un móvil vertical (390×844) en unidades de referencia. */
const PORTRAIT_HALF = Math.round((REF_H * (390 / 844)) / 2);

async function filmDescent(rig: Rig) {
  const { gl, camera } = rig.get();
  const glCanvas = gl.domElement;
  const wl = waterlineVt();
  const calibration = {
    frameW: REF_W,
    frameH: REF_H,
    frames: FRAMES,
    seed: SEED,
    stationFrames: [...STATION_FRAMES],
    plateauVt: STATION_FRAMES.map((_, n) => Number(stationVt(n).toFixed(6))),
    waterlineVt: Number(wl.toFixed(4)),
    peakY: 0,
    cutoutMask: [0, 0, 0, 0] as number[],
    hud: [0, 0] as number[],
    focusX: [] as number[],
    regions: { landscape: {} as Record<number, Pt[]>, portrait: {} as Record<number, Pt[]> },
    floeCrops: {} as Record<string, number[]>,
  };

  const frames = ONLY ?? Array.from({ length: FRAMES }, (_, i) => i);
  const started = performance.now();
  const keep = canvas2d(RENDER_W, RENDER_H);

  // Calentamiento: compila shaders y llena los buffers de transmisión en t=0.
  for (let k = 0; k < 3; k++) rig.get().advance(0);

  for (const i of frames) {
    const vt = i / (FRAMES - 1);
    const t = i / FPS;
    const shot = shotAt(vt);
    // Vaivén mínimo: la cámara está en el agua, pero las mesetas se miden igual.
    camera.position.set(
      shot.pos[0] + Math.sin(t * 0.37) * 0.05,
      shot.pos[1] + Math.sin(t * 0.29 + 1.1) * 0.04,
      shot.pos[2],
    );
    camera.lookAt(shot.look[0], shot.look[1], shot.look[2]);
    camera.updateMatrixWorld();
    rig.ice.rotation.y = icebergRotation(vt);
    rig.ice.updateMatrixWorld(true);
    focusTarget.set(0, shot.look[1], 2);
    useIcebergStore.setState({ scrollProgress: atmosphereAt(vt, wl), cameraTargetY: shot.look[1] });

    rig.get().advance(t);
    await save(`frames/f${pad(i)}.jpg`, await toBlob(glCanvas, "image/jpeg", 0.95));

    const station = STATION_FRAMES.indexOf(i as (typeof STATION_FRAMES)[number]);
    if (i !== 0 && station < 0) {
      if (i % 24 === 0) await log(`frame ${i}/${FRAMES - 1} · ${((performance.now() - started) / 1000).toFixed(0)} s`);
      continue;
    }

    // Frame clave: se guarda el still antes de pintar máscaras encima.
    keep.ctx.drawImage(glCanvas, 0, 0);
    if (i === 0) {
      await save("stills/hero.webp", await toBlob(keep.c, "image/webp", 0.92));
      renderMask(rig, maskAbove);
      const { at, canvas } = readMask(gl);
      let top = REF_H;
      let bottom = 0;
      let x0 = REF_W;
      let x1 = 0;
      for (let y = 0; y < REF_H; y += 1)
        for (let x = 0; x < REF_W; x += 2)
          if (at(x, y) > 0.5) {
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
            x0 = Math.min(x0, x);
            x1 = Math.max(x1, x);
          }
      calibration.peakY = top;
      const pct = (x: number) => Number(((x / REF_W) * 100).toFixed(1));
      calibration.cutoutMask = [pct(x0 - 40), pct(x0), pct(x1), pct(x1 + 40)];
      // Ancla del HUD: sobre la cara iluminada de la cúpula, abajo a la derecha.
      calibration.hud = [Math.round(x0 + (x1 - x0) * 0.62), Math.round(top + (bottom - top) * 0.62)];

      // Recorte: el still con el alfa de la máscara, suavizada un píxel.
      const cut = canvas2d(RENDER_W, RENDER_H);
      cut.ctx.drawImage(keep.c, 0, 0);
      const alpha = canvas2d(RENDER_W, RENDER_H);
      alpha.ctx.filter = "blur(1px)";
      alpha.ctx.drawImage(canvas, 0, 0, RENDER_W, RENDER_H);
      const img = cut.ctx.getImageData(0, 0, RENDER_W, RENDER_H);
      const a = alpha.ctx.getImageData(0, 0, RENDER_W, RENDER_H).data;
      for (let p = 0; p < img.data.length; p += 4) img.data[p + 3] = a[p];
      cut.ctx.putImageData(img, 0, 0);
      await save("stills/hero-cutout.webp", await toBlob(cut.c, "image/webp", 0.92));
      await save("preview/hero-mask.png", await toBlob(canvas, "image/png"));
      await log(`hero · peakY ${top} · recorte x ${x0}–${x1}`);
      continue;
    }

    await save(`stills/plate-${station + 1}.webp`, await toBlob(keep.c, "image/webp", 0.92));
    const level = station + 1;
    // El nivel 1 es la superficie: sus dots van en el hielo que asoma.
    renderMask(rig, level === 1 ? maskAbove : maskFull);
    const { at } = readMask(gl);
    // Horizontal: mitad derecha, lejos del raíl de profundidad y de los bordes.
    const landscape = regionFromMask(at, { x0: 800, x1: 1470, y0: 150, y1: 790 }, 26);
    // Vertical: la franja visible alrededor del hielo, por debajo del texto.
    const focus = Math.round(
      Math.min(REF_W - PORTRAIT_HALF, Math.max(PORTRAIT_HALF, iceCenter(at, 300, 800))),
    );
    const portrait = regionFromMask(
      at,
      { x0: focus - PORTRAIT_HALF + 22, x1: focus + PORTRAIT_HALF - 22, y0: 440, y1: 830 },
      14,
    );
    calibration.regions.landscape[level] = landscape;
    calibration.regions.portrait[level] = portrait;
    calibration.focusX.push(focus);
    await preview(keep.c, [landscape, portrait], `station-${level}`);
    await log(`estación ${level} · frame ${i} · focusX ${focus} · ${landscape.length}/${portrait.length} vértices`);
  }

  await log(`descenso: ${frames.length} frames en ${((performance.now() - started) / 1000).toFixed(0)} s`);
  return calibration;
}

/* ─── Témpanos (sprites del hero) ──────────────────────────────────────── */

const SHEET_W = 1200;
const SHEET_H = 678;

/** Un témpano pequeño: icosaedro con ruido, aplastado y cortado por la lámina. */
function floeGeometry(seed: number, scale: THREE.Vector3Tuple) {
  const geo = new THREE.IcosahedronGeometry(1, 4);
  const simplex = new SimplexNoise({ random: mulberry32(seed) });
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = simplex.noise3d(v.x * 1.3, v.y * 1.3, v.z * 1.3) * 0.5 + simplex.noise3d(v.x * 3, v.y * 3, v.z * 3) * 0.18;
    v.multiplyScalar(1 + n * 0.35);
    // Cara superior algo más plana, como un bloque desgajado.
    if (v.y > 0.45) v.y = 0.45 + (v.y - 0.45) * 0.6;
    pos.setXYZ(i, v.x * scale[0], v.y * scale[1], v.z * scale[2]);
  }
  const flat = geo.toNonIndexed();
  flat.computeVertexNormals();
  geo.dispose();
  return flat;
}

const above = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02);
const submerged = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0.02), new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.38)];

function Floe({ geometry, position, rotation }: { geometry: THREE.BufferGeometry; position: THREE.Vector3Tuple; rotation: number }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {/* Doble cara: si el corte de la lámina abre un hueco, se ve hielo y no el fondo. */}
      <mesh geometry={geometry}>
        <meshStandardMaterial
          color="#e4f4ff"
          emissive="#9fd6f0"
          emissiveIntensity={0.14}
          roughness={0.42}
          flatShading
          side={THREE.DoubleSide}
          clippingPlanes={[above]}
        />
      </mesh>
      {/* La parte sumergida, vista a través del agua. */}
      <mesh geometry={geometry}>
        <meshStandardMaterial
          color="#5fa9cc"
          roughness={0.3}
          flatShading
          transparent
          opacity={0.55}
          clippingPlanes={submerged}
        />
      </mesh>
    </group>
  );
}

function FloeSheet({ onReady }: { onReady: (get: () => RootState) => void }) {
  const get = useThree((s) => s.get);
  const floes = useMemo(
    () => [floeGeometry(SEED + 101, [1.45, 1.0, 1.05]), floeGeometry(SEED + 202, [1.65, 1.15, 1.2])],
    [],
  );
  useEffect(() => {
    get().gl.localClippingEnabled = true;
    onReady(get);
  }, [get, onReady]);
  return (
    <>
      <hemisphereLight args={["#eaf6ff", "#3f7fa6", 1.3]} />
      <directionalLight position={[5, 10, 5]} intensity={2.4} color="#ffffff" />
      <directionalLight position={[-6, 3, -4]} intensity={0.7} color="#9fd6f0" />
      <Floe geometry={floes[0]} position={[-1.95, 0, 0]} rotation={0.4} />
      <Floe geometry={floes[1]} position={[1.95, 0, 0]} rotation={-0.7} />
    </>
  );
}

async function filmFloes(get: () => RootState) {
  for (let k = 0; k < 3; k++) get().advance(0);
  const { gl, scene, camera, size } = get();
  await log(
    `témpanos · ${gl.info.render.calls} draws · ${scene.children.length} nodos · tamaño ${size.width}×${size.height} · cámara ${camera.position.toArray().map((n) => n.toFixed(1))}`,
  );
  const { c, ctx } = canvas2d(SHEET_W, SHEET_H);
  ctx.drawImage(gl.domElement, 0, 0);
  const data = ctx.getImageData(0, 0, SHEET_W, SHEET_H).data;
  const crop = (x0: number, x1: number) => {
    let minX = SHEET_W;
    let minY = SHEET_H;
    let maxX = 0;
    let maxY = 0;
    for (let y = 0; y < SHEET_H; y++)
      for (let x = x0; x < x1; x++)
        if (data[(y * SHEET_W + x) * 4 + 3] > 8) {
          minX = Math.min(minX, x);
          maxX = Math.max(maxX, x);
          minY = Math.min(minY, y);
          maxY = Math.max(maxY, y);
        }
    const p = 6;
    return [minX - p, minY - p, maxX - minX + 2 * p, maxY - minY + 2 * p];
  };
  await save("stills/floes.webp", await toBlob(c, "image/webp", 0.88));
  return { fl1: crop(0, SHEET_W / 2), fl3: crop(SHEET_W / 2, SHEET_W) };
}

/* ─── Perfil (móvil en vertical) ───────────────────────────────────────── */

/**
 * Filas de más por arriba y por abajo de cada tira: la transmisión y el
 * desenfoque de la máscara leen fuera del encuadre, y sin margen el borde de
 * cada tira saldría distinto del de la siguiente.
 */
const STRIP_MARGIN = 48;
/** Aspectos del hielo: el del aire por encima de la lámina y el del agua por debajo. */
const LOOK_AIR = 0;
const LOOK_WATER = 0.25;

interface ProfileOptions {
  widen: number;
  squash: number;
  rotation: number;
  /** Gris del `multiply` de profundidad en el fondo (1 = sin oscurecer). */
  deep: number;
  /** Operaciones por nivel, para colocar dots en las vistas previas. */
  counts: number[];
}

/** Caja en mundo de la geometría girada `rotation` y colocada como en la escena. */
function profileFrame(geometry: THREE.BufferGeometry, rotation: number, k: number) {
  const pos = geometry.attributes.position;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  let maxX = 0;
  let maxY = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) * cos + pos.getZ(i) * sin;
    const y = pos.getY(i) * ICEBERG_SCALE + ICEBERG_ORIGIN_Y;
    maxX = Math.max(maxX, Math.abs(x * ICEBERG_SCALE));
    maxY = Math.max(maxY, y);
    minY = Math.min(minY, y);
  }
  const width = Math.round(2 * (maxX + 0.5) * k);
  const worldTop = Number((maxY + 0.6).toFixed(4));
  const height = Math.round((worldTop - (minY - 0.9)) * k);
  return { width, height, worldTop, worldLeft: -width / 2 / k, iceTop: maxY, iceBottom: minY };
}

function ProfileStage({
  geometry,
  rotation,
  onReady,
}: {
  geometry: THREE.BufferGeometry;
  rotation: number;
  onReady: (rig: Rig) => void;
}) {
  const get = useThree((s) => s.get);
  const ice = useRef<THREE.Group>(null);
  const mask = useRef<THREE.Mesh>(null);
  useEffect(() => {
    mask.current!.layers.set(MASK_LAYER);
    // DepthAtmosphere (hijo) ya ha puesto su niebla: en ortográfica sobra.
    get().scene.fog = null;
    onReady({ get, ice: ice.current!, mask: mask.current! });
  }, [get, onReady]);
  return (
    <>
      <DepthAtmosphere />
      <group ref={ice} rotation={[0, rotation, 0]}>
        <ProceduralIceberg geometry={geometry} />
        <IceFacets geometry={geometry} fog={false} />
        <mesh
          ref={mask}
          geometry={geometry}
          material={maskFull}
          position={[0, ICEBERG_ORIGIN_Y, 0]}
          scale={ICEBERG_SCALE}
        />
      </group>
    </>
  );
}

/** Extremos x de la silueta en una fila (px de imagen), o null si la fila no la corta. */
function outlineRow(outline: readonly Pt[], iy: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i];
    const [x1, y1] = outline[(i + 1) % outline.length];
    if ((y0 <= iy && y1 > iy) || (y1 <= iy && y0 > iy)) {
      const x = x0 + ((iy - y0) / (y1 - y0)) * (x1 - x0);
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

type Cal = ReturnType<typeof profileFrame> & {
  k: number;
  stripH: number;
  waterline: number;
  bands: [number, number][];
  strips: { file: string; top: number; height: number }[];
};

/**
 * Pinta un encuadre del perfil como lo hará la web: el fondo en degradado, el
 * hielo y la línea de flotación. `view` es el centro en mundo y px CSS por unidad.
 */
function drawProfileView(
  ctx: CanvasRenderingContext2D,
  cal: Cal,
  strips: HTMLCanvasElement[],
  view: { cx: number; cy: number; scale: number },
  w: number,
  h: number,
) {
  const s = view.scale;
  const sy = (iy: number) => h / 2 - (cal.worldTop - iy / cal.k - view.cy) * s;
  const sx = (ix: number) => w / 2 + (cal.worldLeft + ix / cal.k - view.cx) * s;
  const grad = ctx.createLinearGradient(0, sy(0), 0, sy(cal.height));
  for (const [iy, color] of backgroundStops(cal)) grad.addColorStop(iy / cal.height, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  cal.strips.forEach((strip, i) => {
    ctx.drawImage(strips[i], 0, 0, cal.width, strip.height, sx(0), sy(strip.top), (cal.width / cal.k) * s, (strip.height / cal.k) * s);
  });
  ctx.fillStyle = "rgba(255,255,255,.55)";
  ctx.fillRect(0, Math.round(sy(cal.waterline)), w, 1);
  return { sx, sy };
}

async function filmProfile(rig: Rig, cal: Cal, opts: ProfileOptions) {
  const { gl, scene } = rig.get();
  const camera = rig.get().camera as THREE.OrthographicCamera;
  const { k, width, height, waterline } = cal;
  const canvasH = cal.stripH + 2 * STRIP_MARGIN;
  const size = gl.getDrawingBufferSize(new THREE.Vector2());
  await log(`perfil · imagen ${width}×${height} · ${cal.strips.length} tiras · lienzo ${size.x}×${size.y}`);
  if (size.x !== width || size.y !== canvasH) throw new Error(`el lienzo mide ${size.x}×${size.y} y no ${width}×${canvasH}`);

  camera.position.set(0, 0, 12);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();

  /** Encuadra la tira i (con su margen) y pone de fondo el degradado de esas filas. */
  let background: THREE.CanvasTexture | null = null;
  const frameStrip = (i: number) => {
    const r0 = cal.strips[i].top - STRIP_MARGIN;
    camera.left = cal.worldLeft;
    camera.right = cal.worldLeft + width / k;
    camera.top = cal.worldTop - r0 / k;
    camera.bottom = cal.worldTop - (r0 + canvasH) / k;
    camera.updateProjectionMatrix();
    const bg = canvas2d(4, canvasH);
    const grad = bg.ctx.createLinearGradient(0, -r0, 0, height - r0);
    for (const [iy, color] of backgroundStops(cal)) grad.addColorStop(iy / height, color);
    bg.ctx.fillStyle = grad;
    bg.ctx.fillRect(0, 0, 4, canvasH);
    background?.dispose();
    background = new THREE.CanvasTexture(bg.c);
    background.colorSpace = THREE.SRGBColorSpace;
    scene.background = background;
  };

  // Tiempo fijo: con delta 0 las cáusticas y la distorsión no cambian entre tiras.
  let time = 0;
  const setLook = (progress: number) => {
    useIcebergStore.setState({ scrollProgress: progress });
    for (let n = 0; n < 3; n++) rig.get().advance(++time);
  };

  const out = cal.strips.map((s) => canvas2d(width, s.height));
  for (const [look, above] of [
    [LOOK_AIR, true],
    [LOOK_WATER, false],
  ] as const) {
    setLook(look);
    for (let i = 0; i < cal.strips.length; i++) {
      const { top, height: sh } = cal.strips[i];
      const y0 = above ? 0 : Math.max(0, waterline - top);
      const y1 = above ? Math.min(sh, waterline - top) : sh;
      if (y1 <= y0) continue;
      frameStrip(i);
      rig.get().advance(time);
      out[i].ctx.drawImage(gl.domElement, 0, STRIP_MARGIN + y0, width, y1 - y0, 0, y0, width, y1 - y0);
    }
    await log(`perfil · aspecto ${above ? "aire" : "agua"} filmado`);
  }

  // Profundidad: multiply continuo desde la lámina (1) hasta el fondo (`deep`).
  const deep = Math.round(opts.deep * 255);
  for (let i = 0; i < cal.strips.length; i++) {
    const { top, height: sh } = cal.strips[i];
    const y0 = Math.max(0, waterline - top);
    if (y0 >= sh) continue;
    const { ctx } = out[i];
    const grad = ctx.createLinearGradient(0, waterline - top, 0, height - top);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, `rgb(${deep},${deep},${Math.min(255, Math.round(deep * 1.12))})`);
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = grad;
    ctx.fillRect(0, y0, width, sh - y0);
    ctx.globalCompositeOperation = "source-over";
  }

  // Alfa (máscara desenfocada 1 px) y silueta (máscara cruda, una fila de cada 4).
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < cal.strips.length; i++) {
    const { top, height: sh } = cal.strips[i];
    frameStrip(i);
    renderMask(rig, maskFull);
    const raw = canvas2d(width, canvasH);
    raw.ctx.drawImage(gl.domElement, 0, 0);
    const rawData = raw.ctx.getImageData(0, STRIP_MARGIN, width, sh).data;
    const soft = canvas2d(width, canvasH);
    soft.ctx.filter = "blur(1px)";
    soft.ctx.drawImage(gl.domElement, 0, 0);
    const a = soft.ctx.getImageData(0, STRIP_MARGIN, width, sh).data;
    const img = out[i].ctx.getImageData(0, 0, width, sh);
    for (let p = 0; p < img.data.length; p += 4) img.data[p + 3] = a[p];
    out[i].ctx.putImageData(img, 0, 0);
    for (let y = (4 - (top % 4)) % 4; y < sh; y += 4) {
      let xl = -1;
      let xr = -1;
      for (let x = 0; x < width; x++) {
        if (rawData[(y * width + x) * 4] > 127) {
          if (xl < 0) xl = x;
          xr = x;
        }
      }
      if (xl >= 0) {
        left.push([xl, top + y]);
        right.push([xr + 1, top + y]);
      }
    }
  }
  scene.background = null;
  (background as THREE.CanvasTexture | null)?.dispose();
  const outline = simplify([...left, ...right.reverse()], 2).map(([x, y]) => [Math.round(x), Math.round(y)] as Pt);
  await log(`perfil · silueta de ${outline.length} puntos · hielo de la fila ${left[0]?.[1]} a la ${left.at(-1)?.[1]}`);

  // Vista general, con su propio tope (≤ 80 KB).
  const ovH = Math.round((height * OVERVIEW_W) / width);
  const ov = canvas2d(OVERVIEW_W, ovH);
  ov.ctx.imageSmoothingQuality = "high";
  cal.strips.forEach((s, i) =>
    ov.ctx.drawImage(out[i].c, 0, (s.top * OVERVIEW_W) / width, OVERVIEW_W, (s.height * OVERVIEW_W) / width),
  );
  let ovBlob = await toBlob(ov.c, "image/webp", 0.86);
  for (let q = 0.82; ovBlob.size > 80e3 && q >= 0.3; q -= 0.04) ovBlob = await toBlob(ov.c, "image/webp", q);
  await save("profile/profile-overview.webp", ovBlob);

  // Tiras: bajando calidad hasta que todo el perfil quepa en 1 MB.
  let quality = 0.86;
  let blobs: Blob[] = [];
  for (;;) {
    blobs = await Promise.all(out.map((o) => toBlob(o.c, "image/webp", quality)));
    const total = blobs.reduce((sum, b) => sum + b.size, ovBlob.size);
    await log(`perfil · tiras a calidad ${quality.toFixed(2)} → ${(total / 1e3).toFixed(0)} KB con la vista general`);
    if (total <= 1e6 || quality <= 0.5) break;
    quality = Number((quality - 0.04).toFixed(2));
  }
  for (let i = 0; i < blobs.length; i++) await save(`profile/${cal.strips[i].file}`, blobs[i]);

  const calibration = {
    seed: SEED,
    rotation: Number(opts.rotation.toFixed(4)),
    widen: opts.widen,
    squash: opts.squash,
    k,
    worldLeft: cal.worldLeft,
    worldTop: cal.worldTop,
    width,
    height,
    strips: cal.strips,
    overview: { file: "profile-overview.webp", width: OVERVIEW_W, height: ovH },
    waterline,
    bands: cal.bands,
    outline,
  };
  await save("profile-calibration.json", JSON.stringify(calibration));

  await profilePreviews(cal, out.map((o) => o.c), outline, opts);
}

/** Vistas previas del hito de control, a 2× de un 390×844. */
async function profilePreviews(cal: Cal, strips: HTMLCanvasElement[], outline: Pt[], opts: ProfileOptions) {
  const W = 390;
  const H = 844;
  const DPR = 2;
  const ys = outline.map(([, y]) => y);
  const xs = outline.map(([x]) => x);
  const toWorldX = (ix: number) => cal.worldLeft + ix / cal.k;
  const toWorldY = (iy: number) => cal.worldTop - iy / cal.k;
  const shot = async (name: string, view: { cx: number; cy: number; scale: number }, extra?: (ctx: CanvasRenderingContext2D, m: ReturnType<typeof drawProfileView>) => void) => {
    const { c, ctx } = canvas2d(W * DPR, H * DPR);
    ctx.scale(DPR, DPR);
    const m = drawProfileView(ctx, cal, strips, view, W, H);
    extra?.(ctx, m);
    await save(`preview/${name}.jpg`, await toBlob(c, "image/jpeg", 0.88));
  };

  // Vista general: el iceberg entero entre 0,27 H y 0,86 H, con las cinco zonas marcadas.
  const iceTop = toWorldY(Math.min(...ys));
  const iceBottom = toWorldY(Math.max(...ys));
  const iceL = toWorldX(Math.min(...xs));
  const iceR = toWorldX(Math.max(...xs));
  const heroScale = Math.min((0.59 * H) / (iceTop - iceBottom), (W - 96) / (iceR - iceL));
  const heroView = {
    cx: (iceL + iceR) / 2 - ((24 + (W - 72)) / 2 - W / 2) / heroScale,
    cy: (iceTop + iceBottom) / 2 + (0.565 * H - H / 2) / heroScale,
    scale: heroScale,
  };
  await shot("profile-hero", heroView, (ctx, { sx, sy }) => {
    ctx.font = "11px monospace";
    ctx.fillStyle = "rgba(10,20,30,.85)";
    ctx.strokeStyle = "rgba(10,20,30,.5)";
    cal.bands.forEach(([top, bottom], n) => {
      const mid = (Math.max(top, Math.min(...ys)) + bottom) / 2;
      const row = outlineRow(outline, mid);
      const y = sy(mid);
      const x1 = row ? sx(row[0]) - 6 : W / 2;
      const light = n >= 2;
      ctx.fillStyle = light ? "rgba(220,235,245,.9)" : "rgba(10,20,30,.85)";
      ctx.strokeStyle = light ? "rgba(220,235,245,.5)" : "rgba(10,20,30,.5)";
      ctx.fillText(`N${n + 1}`, 24, y + 4);
      ctx.beginPath();
      ctx.moveTo(48, y + 0.5);
      ctx.lineTo(x1, y + 0.5);
      ctx.lineWidth = 1;
      ctx.stroke();
    });
  });

  // Estaciones: la zona arriba a 0,49 H y el hielo al 70 % de 334 px, con sus dots.
  for (let n = 1; n <= 5; n++) {
    const [top, bottom] = cal.bands[n - 1];
    const zoneTop = Math.max(top, Math.min(...ys));
    const row = outlineRow(outline, (zoneTop + bottom) / 2);
    if (!row) continue;
    const iceW = (row[1] - row[0]) / cal.k;
    const frameAt = (scale: number) => ({
      cx: toWorldX((row[0] + row[1]) / 2) + 20 / scale,
      cy: toWorldY(zoneTop) - (0.01 * H) / scale,
      scale,
    });
    /** La región de dots en pantalla: el hielo de la zona dentro de la ventana, encogido 14 px. */
    const regionAt = (view: { cx: number; cy: number; scale: number }) => {
      const sx = (ix: number) => W / 2 + (toWorldX(ix) - view.cx) * view.scale;
      const leftSide: Pt[] = [];
      const rightSide: Pt[] = [];
      for (let y = 0.49 * H; y <= 0.92 * H; y += 6) {
        const iy = cal.k * (cal.worldTop - (view.cy - (y - H / 2) / view.scale));
        if (iy < zoneTop || iy > bottom) continue;
        const r = outlineRow(outline, iy);
        if (!r) continue;
        const xl = Math.max(16, sx(r[0])) + 14;
        const xr = Math.min(W - 56, sx(r[1])) - 14;
        if (xr - xl < 40) continue;
        leftSide.push([xl, y]);
        rightSide.push([xr, y]);
      }
      return [...leftSide, ...rightSide.reverse()];
    };
    const ops = Array.from({ length: opts.counts[n - 1] ?? 0 }, (_, i) => ({ id: `op-${i}` }));
    // El zoom mínimo con el que los dots caben a 46 px, como hará la web (tope k/2).
    let view = frameAt(Math.min((0.7 * 334) / iceW, cal.k / 2));
    for (let scale = view.scale; scale <= cal.k / 2; scale *= 1.04) {
      view = frameAt(scale);
      if (!placeDots(ops, regionAt(view), 46, `level-${n}`).relaxed) break;
    }
    const poly = regionAt(view);
    const { dots, relaxed } = placeDots(ops, poly, 46, `level-${n}`);
    const scale = view.scale;
    await shot(`profile-band-${n}`, view, (ctx) => {
      // Donde irá el texto de la estación.
      ctx.fillStyle = "rgba(255,255,255,.08)";
      ctx.fillRect(0, 0.08 * H, W, 0.4 * H - 0.08 * H);
      for (const d of dots) {
        ctx.beginPath();
        ctx.arc(d.fx, d.fy, 9, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255,255,255,.92)";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "rgba(10,20,30,.6)";
        ctx.stroke();
      }
      void log(`perfil · estación ${n} · escala ${scale.toFixed(1)} px/u · ${dots.length}/${ops.length} dots${relaxed ? " (relajados)" : ""}`);
    });
  }
}

/* ─── Arranque ─────────────────────────────────────────────────────────── */

async function main() {
  const root = createRoot(document.getElementById("root")!);
  // Todo lo aleatorio de la escena (nieve marina incluida) sale de la semilla.
  Math.random = mulberry32(SEED * 7919);
  const geometry = withSeed(SEED, () => buildIcebergGeometry(false));

  const gl = { antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: "high-performance" as const };
  const info = (r: THREE.WebGLRenderer) => {
    const ctx = r.getContext();
    const ext = ctx.getExtension("WEBGL_debug_renderer_info");
    return ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "desconocido";
  };

  let calibration: Awaited<ReturnType<typeof filmDescent>> | null = null;
  if (PHASES.includes("descent")) {
    const rig = await new Promise<Rig>((resolve) =>
      root.render(
        <div key="descent" style={{ width: RENDER_W, height: RENDER_H }}>
          <Canvas
            frameloop="never"
            dpr={1}
            gl={gl}
            camera={{ fov: ICEBERG_CAMERA_FOV, near: 0.1, far: 1000, position: [0, 4, 12] }}
          >
            <Descent geometry={geometry} onReady={resolve} />
          </Canvas>
        </div>,
      ),
    );
    await log(`GPU: ${info(rig.get().gl)}`);
    calibration = await filmDescent(rig);
  }

  if (PHASES.includes("floes")) {
    const get = await new Promise<() => RootState>((resolve) =>
      root.render(
        // La `key` fuerza un Canvas nuevo: con el mismo tipo en la misma posición
        // React reutilizaría el del descenso, con su fondo opaco y su niebla.
        <div key="floes" style={{ width: SHEET_W, height: SHEET_H }}>
          <Canvas
            frameloop="never"
            dpr={1}
            gl={{ ...gl, alpha: true }}
            camera={{ fov: 30, near: 0.1, far: 100, position: [0, 1.7, 8] }}
            onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
          >
            <FloeSheet onReady={resolve} />
          </Canvas>
        </div>,
      ),
    );
    const crops = await filmFloes(get);
    if (calibration) calibration.floeCrops = crops;
    await log(`témpanos · ${JSON.stringify(crops)}`);
  }

  if (PHASES.includes("profile")) {
    const num = (name: string, fallback: number) => (params.get(name) ? Number(params.get(name)) : fallback);
    const opts: ProfileOptions = {
      widen: num("widen", 1),
      squash: num("squash", 1),
      rotation: num("rotation", DEFAULT_ROTATION),
      deep: num("deep", 0.25),
      counts: (params.get("counts") ?? "").split(",").filter(Boolean).map(Number),
    };
    const geo = deformGeometry(geometry, opts);
    const frame = profileFrame(geo, opts.rotation, PROFILE_K);
    const k = PROFILE_K;
    const iy = (y: number) => Math.round(worldToImage({ k, ...frame }, 0, y)[1]);
    const b = ZONE_BOUNDS.map((y) => iy(deformY(y, opts.squash)));
    const stripH = stripHeight(frame.width);
    const cal: Cal = {
      ...frame,
      k,
      stripH,
      waterline: iy(SEA_LEVEL_Y),
      bands: [[0, b[0]], [b[0], b[1]], [b[1], b[2]], [b[2], b[3]], [b[3], frame.height]],
      strips: Array.from({ length: Math.ceil(frame.height / stripH) }, (_, i) => ({
        file: `profile-strip-${i}.webp`,
        top: i * stripH,
        height: Math.min(stripH, frame.height - i * stripH),
      })),
    };
    await log(`perfil · widen ${opts.widen} · squash ${opts.squash} · giro ${opts.rotation.toFixed(3)} · hielo y ${frame.iceTop.toFixed(2)} a ${frame.iceBottom.toFixed(2)}`);
    const rig = await new Promise<Rig>((resolve) =>
      root.render(
        <div key="profile" style={{ width: frame.width, height: stripH + 2 * STRIP_MARGIN }}>
          <Canvas
            frameloop="never"
            dpr={1}
            gl={gl}
            orthographic
            camera={{ position: [0, 0, 12], near: 0.1, far: 40, left: -1, right: 1, top: 1, bottom: -1 }}
          >
            <ProfileStage geometry={geo} rotation={opts.rotation} onReady={resolve} />
          </Canvas>
        </div>,
      ),
    );
    await log(`GPU: ${info(rig.get().gl)}`);
    await filmProfile(rig, cal, opts);
  }

  if (calibration && !ONLY) await save("calibration.json", JSON.stringify(calibration, null, 2));
  await fetch("/done", { method: "POST" });
}

main().catch(async (error: unknown) => {
  await fetch("/fail", { method: "POST", body: String((error as Error)?.stack ?? error) });
});
