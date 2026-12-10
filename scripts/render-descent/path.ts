/**
 * Guion de cámara del descenso filmado.
 *
 * Es matemática pura: la usan el arnés del navegador (para colocar la cámara en
 * cada frame) y la sonda de semillas en Node. Todas las cotas están en
 * coordenadas de mundo de la escena 3D (`src/lib/iceberg-geometry.ts`).
 */
import { ICEBERG_CAMERA_FOV, SEA_LEVEL_Y } from "../../src/lib/iceberg-geometry";

export type Vec3 = [number, number, number];

/** Vídeo: 15 s a 24 fps. El último frame es el 359. */
export const FPS = 24;
export const FRAMES = 360;

/** Marco de render (×1,5 del marco de referencia 1600×900 de la web). */
export const RENDER_W = 2400;
export const RENDER_H = 1350;
export const REF_W = 1600;
export const REF_H = 900;

/**
 * Frames de las cinco estaciones. Son enteros a propósito: la web congela el
 * vídeo en `round(vt*(NF-1))` y tiene que caer exactamente en el frame que se
 * midió para colocar los dots.
 */
export const STATION_FRAMES = [93, 151, 208, 266, 323] as const;
export const stationVt = (n: number) => STATION_FRAMES[n] / (FRAMES - 1);

const TAN_V = Math.tan(((ICEBERG_CAMERA_FOV / 2) * Math.PI) / 180);
const TAN_H = TAN_V * (RENDER_W / RENDER_H);

interface Shot {
  pos: Vec3;
  look: Vec3;
}

/**
 * Plano de estación: la cámara mira a la cota `y` desde `distance` con
 * `elevation` grados de picado, desplazada en lateral para que el eje del
 * iceberg caiga en `screenX` (fracción NDC, 0 centro, 1 borde derecho). Cámara
 * y objetivo se desplazan juntos: el plano no gira, se traslada.
 */
function station(y: number, distance: number, elevation: number, screenX: number): Shot {
  const e = (elevation * Math.PI) / 180;
  const shift = -screenX * TAN_H * distance;
  return {
    look: [shift, y, 0],
    pos: [shift, y + distance * Math.sin(e), distance * Math.cos(e)],
  };
}

/** Claves del recorrido: hero, cinco estaciones y el fundido al negro. */
export function shotKeys(stations: readonly Shot[]): { vt: number; shot: Shot }[] {
  return [
    { vt: 0, shot: HERO },
    ...stations.map((shot, n) => ({ vt: stationVt(n), shot })),
    { vt: 1, shot: END },
  ];
}

/** Hero: a ras de un mar en calma, la punta del iceberg recortada contra el cielo. */
export const HERO: Shot = { pos: [0, 1.85, 13.5], look: [0, 3.3, 0] };

/** Final: por debajo de la punta sumergida, mirando a la oscuridad. */
export const END: Shot = station(-47, 7, 12, 0.32);

/**
 * Estaciones por defecto. La cota de cada una es el centro de la franja del
 * nivel (`LEVEL_Y_RANGE`); la distancia se acorta con la profundidad porque el
 * hielo se estrecha y la niebla se espesa, y así la pared ocupa siempre la
 * mitad derecha del plano.
 */
export const STATIONS: Shot[] = [
  station(3.2, 11, 11, 0.4),
  station(-1.6, 10.5, 3, 0.42),
  station(-8.6, 9, 1, 0.42),
  station(-17.6, 7, 0, 0.42),
  station(-29, 5.4, 0, 0.42),
];

const smooth = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/**
 * Cámara en el tiempo normalizado `vt`. Entre claves se interpola con
 * smoothstep: la cámara llega parada a cada estación, que es donde la web
 * congela el vídeo, así que la meseta no empieza con un tirón.
 */
export function shotAt(vt: number, keys = shotKeys(STATIONS)): Shot {
  const v = Math.min(Math.max(vt, 0), 1);
  let i = 0;
  while (i < keys.length - 2 && v > keys[i + 1].vt) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const t = smooth((v - a.vt) / (b.vt - a.vt || 1));
  return { pos: mix3(a.shot.pos, b.shot.pos, t), look: mix3(a.shot.look, b.shot.look, t) };
}

/** Tiempo normalizado en el que la cámara cruza la lámina de agua. */
export function waterlineVt(keys = shotKeys(STATIONS)): number {
  let lo = stationVt(0);
  let hi = stationVt(1);
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) / 2;
    if (shotAt(mid, keys).pos[1] > SEA_LEVEL_Y) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * Progreso de atmósfera (el `scrollProgress` que leen `levelSampling` y los
 * componentes de la escena) en función de `vt`. Vale exactamente (n-1)/4 en la
 * estación n, para que cada parada tenga el aspecto del nivel en el journey 3D.
 * El cambio de paleta del primer tramo se concentra alrededor del cruce del
 * agua: `sampleLevels` lo reparte entre 0.0375 y 0.2 de progreso.
 */
export function atmosphereAt(vt: number, wl = waterlineVt()): number {
  const anchors: [number, number][] = [
    [0, 0],
    [stationVt(0), 0],
    [wl - 0.03, 0.0375],
    [wl + 0.03, 0.2],
    [stationVt(1), 0.25],
    [stationVt(2), 0.5],
    [stationVt(3), 0.75],
    [stationVt(4), 1],
    [1, 1],
  ];
  const v = Math.min(Math.max(vt, 0), 1);
  for (let i = 0; i < anchors.length - 1; i++) {
    const [x0, y0] = anchors[i];
    const [x1, y1] = anchors[i + 1];
    if (v <= x1) return mix(y0, y1, x1 > x0 ? (v - x0) / (x1 - x0) : 1);
  }
  return 1;
}

/** Giro lento del iceberg a lo largo del descenso: da paralaje sin mover la cámara. */
export const icebergRotation = (vt: number) => -0.25 + vt * 0.45;

/** Generador determinista (mulberry32) para sustituir a Math.random en el render. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ejecuta `fn` con Math.random sembrado y lo restaura después. */
export function withSeed<T>(seed: number, fn: () => T): T {
  const original = Math.random;
  Math.random = mulberry32(seed);
  try {
    return fn();
  } finally {
    Math.random = original;
  }
}
