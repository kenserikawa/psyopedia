// Modo perfil del descenso: en vertical, la cámara recorre una imagen del
// iceberg entero, de perfil (ortográfica), en lugar del vídeo 16:9.
//
// Todo es puro y recibe la calibración como argumento: el arnés de render lo
// usa antes de que exista `iceberg-profile.calibration.json`, y la web la
// importa aparte.
//
// Coordenadas:
// - mundo: las de la escena (y hacia arriba, SEA_LEVEL_Y = 1,5);
// - imagen: px de la imagen virtual (y hacia abajo), `k` px por unidad;
// - pantalla: px CSS del escenario.

import { ICEBERG_LEVELS } from "../components/iceberg/constants";
import { STATIONS, ease, lerp, seg, type Pt } from "./iceberg-descent";

export interface ProfileCalibration {
  seed: number;
  rotation: number;
  widen: number;
  squash: number;
  /** px de imagen por unidad de mundo. */
  k: number;
  /** Mundo del píxel (0, 0). */
  worldLeft: number;
  worldTop: number;
  /** Imagen virtual en px. */
  width: number;
  height: number;
  strips: { file: string; top: number; height: number }[];
  overview: { file: string; width: number; height: number };
  /** y en px de SEA_LEVEL_Y. */
  waterline: number;
  /** 5 zonas [top, bottom] en px, consecutivas, de 0 a height. */
  bands: [number, number][];
  /** Silueta en px: borde izquierdo de arriba abajo y derecho de abajo arriba. */
  outline: Pt[];
}

type Frame = Pick<ProfileCalibration, "k" | "worldLeft" | "worldTop">;

export function worldToImage(cal: Frame, x: number, y: number): Pt {
  return [(x - cal.worldLeft) * cal.k, (cal.worldTop - y) * cal.k];
}

export function imageToWorld(cal: Frame, ix: number, iy: number): Pt {
  return [cal.worldLeft + ix / cal.k, cal.worldTop - iy / cal.k];
}

const SKY_TOP = "#9cc2db";
const SKY_HORIZON = "#cfe5f2";
const SHALLOW_WATER = "#6fa9cc";
const ABYSS = "#02050a";

/**
 * Paradas del fondo (cielo, mar y abismo) en px de imagen, ordenadas: el
 * cielo de la escena hasta la lámina y, debajo, el `bgColor` de cada nivel
 * en el centro de su zona.
 */
export function backgroundStops(
  cal: Pick<ProfileCalibration, "bands" | "waterline" | "height">,
): [number, string][] {
  const stops: [number, string][] = [
    [0, SKY_TOP],
    [cal.waterline, SKY_HORIZON],
    [cal.waterline + 1, SHALLOW_WATER],
  ];
  for (let n = 2; n <= 5; n++) {
    const [top, bottom] = cal.bands[n - 1];
    stops.push([(top + bottom) / 2, ICEBERG_LEVELS[n - 1].bgColor]);
  }
  stops.push([cal.height, ABYSS]);
  return stops;
}

/* ─── Cámara ───────────────────────────────────────────────────────────── */

/** Encuadre: centro en mundo y px CSS por unidad. */
export interface View {
  cx: number;
  cy: number;
  scale: number;
}

export interface Viewport {
  w: number;
  h: number;
}

/** El móvil de referencia con el que se afinan los encuadres. */
export const REF_VIEWPORT: Viewport = { w: 390, h: 844 };
/** Franja derecha que ocupa el minimapa. */
export const RAIL_GUTTER = 56;
/** Ventana de los dots: x ∈ [left, w − RAIL_GUTTER], y ∈ [top·h, bottom·h]. */
export const DOT_WINDOW = { left: 16, top: 0.49, bottom: 0.92 } as const;
/** Separación mínima entre dots, en px CSS. */
export const PORTRAIT_MIN_DIST = 46;
/** Margen de la región respecto al borde del hielo y de la ventana, en px CSS. */
const DOT_INSET = 14;
/** Filas más estrechas que esto (después del margen) no entran en la región. */
const MIN_ROW = 40;
/** Paso entre filas de la región, en px de imagen. */
const ROW_STEP = 6;
/** Cielo sobre la punta en la vista general, en unidades. */
const OVERVIEW_SKY = 0.6;

/**
 * Encuadres de referencia de cada estación (390×844): el zoom mínimo con el
 * que caben los dots del nivel a 46 px. Los genera
 * `scripts/render-descent/tune-profile.ts`; no se editan a mano.
 */
export const PROFILE_FRAMES: readonly View[] = [
  { cx: 0.3535, cy: 4.2192, scale: 51.155 },
  { cx: 0.1882, cy: 1.3161, scale: 46.527 },
  { cx: 0.2409, cy: -3.158, scale: 29.907 },
  { cx: 0.4906, cy: -8.8371, scale: 23.361 },
  { cx: 0.7307, cy: -15.8458, scale: 42.928 },
];

export function toScreen(cal: Frame, view: View, vp: Viewport, ix: number, iy: number): Pt {
  const [x, y] = imageToWorld(cal, ix, iy);
  return [vp.w / 2 + (x - view.cx) * view.scale, vp.h / 2 - (y - view.cy) * view.scale];
}

function fromScreen(cal: Frame, view: View, vp: Viewport, sx: number, sy: number): Pt {
  return worldToImage(cal, view.cx + (sx - vp.w / 2) / view.scale, view.cy - (sy - vp.h / 2) / view.scale);
}

/** Corte de la horizontal `iy` con el polígono: del x mínimo al máximo, o null. */
export function rowExtent(outline: readonly Pt[], iy: number): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i];
    const [xj, yj] = outline[j];
    if (yi > iy !== yj > iy) {
      const x = xi + ((iy - yi) * (xj - xi)) / (yj - yi);
      min = Math.min(min, x);
      max = Math.max(max, x);
    }
  }
  return min <= max ? [min, max] : null;
}

const regionCache = new WeakMap<ProfileCalibration, Pt[][]>();

/**
 * Región de los dots del nivel, en px de imagen: el hielo de su zona que cae
 * en la ventana de dots del encuadre, encogido 14 px de pantalla por cada lado.
 */
export function profileRegion(
  cal: ProfileCalibration,
  level: number,
  frame: View = PROFILE_FRAMES[level - 1],
  vp: Viewport = REF_VIEWPORT,
): Pt[] {
  const isDefault = frame === PROFILE_FRAMES[level - 1] && vp === REF_VIEWPORT;
  const cached = isDefault ? regionCache.get(cal)?.[level - 1] : undefined;
  if (cached) return cached;

  const [bandTop, bandBottom] = cal.bands[level - 1];
  const [winLeft, winTop] = fromScreen(cal, frame, vp, DOT_WINDOW.left, DOT_WINDOW.top * vp.h);
  const [winRight, winBottom] = fromScreen(cal, frame, vp, vp.w - RAIL_GUTTER, DOT_WINDOW.bottom * vp.h);
  const px = cal.k / frame.scale; // px de imagen por px de pantalla
  const inset = DOT_INSET * px;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let iy = Math.ceil(Math.max(bandTop, winTop)); iy <= Math.min(bandBottom, winBottom); iy += ROW_STEP) {
    const row = rowExtent(cal.outline, iy);
    if (!row) continue;
    const xl = Math.max(winLeft, row[0]);
    const xr = Math.min(winRight, row[1]);
    if (xr - xl < 2 * inset + MIN_ROW * px) continue;
    left.push([Math.round(xl + inset), iy]);
    right.push([Math.round(xr - inset), iy]);
  }
  const region = [...left, ...right.reverse()];

  if (isDefault) {
    const all = regionCache.get(cal) ?? [];
    all[level - 1] = region;
    regionCache.set(cal, all);
  }
  return region;
}

/** Separación mínima de los dots del nivel, en px de imagen. */
export function profileMinDist(cal: Pick<ProfileCalibration, "k">, level: number): number {
  return (PORTRAIT_MIN_DIST * cal.k) / PROFILE_FRAMES[level - 1].scale;
}

/** Encuadra `box` (px de imagen) en el rectángulo de pantalla `area`, sin pasar de `maxScale`. */
function fitBox(
  cal: Frame,
  vp: Viewport,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  [ax0, ay0, ax1, ay1]: readonly [number, number, number, number],
  maxScale: number,
): View {
  const scale = Math.min(maxScale, ((ax1 - ax0) * cal.k) / (x1 - x0), ((ay1 - ay0) * cal.k) / (y1 - y0));
  const [xc, yc] = imageToWorld(cal, (x0 + x1) / 2, (y0 + y1) / 2);
  return {
    cx: xc - ((ax0 + ax1) / 2 - vp.w / 2) / scale,
    cy: yc + ((ay0 + ay1) / 2 - vp.h / 2) / scale,
    scale,
  };
}

function bbox(points: readonly Pt[]): [number, number, number, number] {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Encuadre de la estación en cualquier viewport: la región de referencia entera en la ventana de dots. */
export function stationView(cal: ProfileCalibration, level: number, vp: Viewport): View {
  const frame = PROFILE_FRAMES[level - 1];
  const area = [DOT_WINDOW.left, DOT_WINDOW.top * vp.h, vp.w - RAIL_GUTTER, DOT_WINDOW.bottom * vp.h] as const;
  return fitBox(cal, vp, bbox(profileRegion(cal, level)), area, Math.min(frame.scale, cal.k / 2));
}

/** El iceberg entero (con un poco de cielo): centrado al entrar, a la derecha al salir. */
export function overviewView(cal: ProfileCalibration, vp: Viewport, place: "center" | "right"): View {
  const [x0, y0, x1, y1] = bbox(cal.outline);
  const area =
    place === "center"
      ? ([24, 0.27 * vp.h, vp.w - 72, 0.86 * vp.h] as const)
      : ([0.56 * vp.w, 0.24 * vp.h, vp.w - 64, 0.94 * vp.h] as const);
  return fitBox(cal, vp, [x0, y0 - OVERVIEW_SKY * cal.k, x1, y1], area, cal.k / 2);
}

type CameraKey = readonly [number, number, Readonly<View>];
let keysMemo: { cal: ProfileCalibration; w: number; h: number; keys: readonly CameraKey[] } | null = null;

/**
 * Claves de la cámara: [p0, p1, encuadre]. Entre ellas, la cámara viaja. Se piden
 * en cada frame (cámara, salpicadura y minimapa): se guardan las del último
 * escenario, congeladas porque `viewAt` devuelve los encuadres de las mesetas tal cual.
 */
function cameraKeys(cal: ProfileCalibration, vp: Viewport): readonly CameraKey[] {
  if (keysMemo && keysMemo.cal === cal && keysMemo.w === vp.w && keysMemo.h === vp.h) return keysMemo.keys;
  const keys: CameraKey[] = [
    [0, 0.05, overviewView(cal, vp, "center")],
    ...STATIONS.map(([p0, p1], i): CameraKey => [p0, p1, stationView(cal, i + 1, vp)]),
    [0.92, 1, overviewView(cal, vp, "right")],
  ].map(([p0, p1, view]) => Object.freeze([p0, p1, Object.freeze({ ...(view as View) })] as const) as CameraKey);
  keysMemo = { cal, w: vp.w, h: vp.h, keys };
  return keys;
}

/**
 * Encuadre para un progreso de scroll. En las estaciones la cámara se queda
 * quieta; entre ellas el centro avanza en línea y la escala en logaritmo, con
 * un leve alejamiento a mitad de camino entre estaciones. Con `reduced`, solo
 * los encuadres clave, cambiando a mitad de cada tramo.
 */
export function viewAt(cal: ProfileCalibration, sp: number, vp: Viewport, reduced = false): View {
  const keys = cameraKeys(cal, vp);
  for (let i = 0; i < keys.length; i++) {
    const [p0, p1, view] = keys[i];
    if (sp <= p1 || i === keys.length - 1) {
      if (sp >= p0 || i === 0) return view;
      const [, a1, from] = keys[i - 1];
      if (reduced) return sp < (a1 + p0) / 2 ? from : view;
      const t = ease(seg(sp, a1, p0));
      const betweenStations = i > 1 && i < keys.length - 1;
      const dip = betweenStations ? 1 - 0.2 * Math.sin(Math.PI * t) : 1;
      return {
        cx: lerp(from.cx, view.cx, t),
        cy: lerp(from.cy, view.cy, t),
        scale: Math.exp(lerp(Math.log(from.scale), Math.log(view.scale), t)) * dip,
      };
    }
  }
  return keys[keys.length - 1][2];
}

/**
 * Fase de la salpicadura: 0 antes del cruce, 1 después, y entre medias solo
 * mientras el centro del encuadre baja de la superficie al agua en un tramo
 * entre estaciones. La ventana de ±0,6 unidades se recorta a ese tramo: una
 * meseta junto a la lámina no deja la salpicadura a medias, y el zoom desde
 * la vista general (que no es una inmersión) no la dispara.
 */
export function splashAt(cal: ProfileCalibration, sp: number, vp: Viewport): number {
  const keys = cameraKeys(cal, vp);
  const iy = (view: Readonly<View>) => worldToImage(cal, 0, view.cy)[1];
  const half = 0.6 * cal.k;
  for (let i = 2; i < keys.length - 1; i++) {
    const [, a1, from] = keys[i - 1];
    const [p0, , to] = keys[i];
    const y0 = iy(from);
    const y1 = iy(to);
    if (!(y0 < cal.waterline && cal.waterline <= y1)) continue;
    if (sp <= a1) return 0;
    if (sp >= p0) return 1;
    // El centro viaja como en viewAt: en línea, con la misma curva.
    const y = lerp(y0, y1, ease(seg(sp, a1, p0)));
    return seg(y, Math.max(cal.waterline - half, y0), Math.min(cal.waterline + half, y1));
  }
  return 0;
}

/** La pantalla [0, w]×[0, h] en px de imagen: el recuadro «estás aquí» del minimapa. */
export function viewRectImage(
  cal: Frame,
  view: View,
  vp: Viewport,
): { x: number; y: number; w: number; h: number } {
  const [x, y] = fromScreen(cal, view, vp, 0, 0);
  return { x, y, w: (vp.w * cal.k) / view.scale, h: (vp.h * cal.k) / view.scale };
}

/* ─── Carga por tiras ──────────────────────────────────────────────────── */

/** De lejos basta la imagen general: tiene resolución para un DPR de 2. */
export function overviewIsEnough(cal: Pick<ProfileCalibration, "k" | "width" | "overview">, view: View): boolean {
  return 2 * view.scale <= (cal.k * cal.overview.width) / cal.width;
}

/**
 * Índices de las tiras que hacen falta para la vista: las que cortan las filas
 * visibles y, con `prefetch`, la siguiente hacia abajo. Vacía si basta la general.
 */
export function visibleStrips(cal: ProfileCalibration, view: View, vp: Viewport, prefetch: boolean): number[] {
  if (overviewIsEnough(cal, view)) return [];
  const top = fromScreen(cal, view, vp, 0, 0)[1];
  const bottom = fromScreen(cal, view, vp, 0, vp.h)[1];
  const list: number[] = [];
  cal.strips.forEach((strip, i) => {
    if (strip.top < bottom && strip.top + strip.height > top) list.push(i);
  });
  const next = (list.length ? list[list.length - 1] : -1) + 1;
  if (prefetch && list.length && next < cal.strips.length) list.push(next);
  return list;
}

/* ─── Filas del final ──────────────────────────────────────────────────── */

/**
 * Centros de fila lo más cerca posible de cada target (mínimos cuadrados), en
 * orden, separados ≥ `rowH` y dentro de [min + rowH/2, max − rowH/2]; null si
 * no caben. Con zᵢ = filaᵢ − i·rowH, la separación es que z no baje: regresión
 * isotónica (fusión de bloques vecinos) y después el recorte a los límites.
 */
export function alignRows(targets: readonly number[], rowH: number, min: number, max: number): number[] | null {
  const n = targets.length;
  if (n * rowH > max - min + 1e-9) return null;
  const blocks: { sum: number; count: number }[] = [];
  targets.forEach((t, i) => {
    blocks.push({ sum: t - i * rowH, count: 1 });
    while (blocks.length > 1) {
      const b = blocks[blocks.length - 1];
      const a = blocks[blocks.length - 2];
      if (a.sum / a.count <= b.sum / b.count) break;
      a.sum += b.sum;
      a.count += b.count;
      blocks.pop();
    }
  });
  const lo = min + rowH / 2;
  const hi = max - rowH / 2 - (n - 1) * rowH;
  const rows: number[] = [];
  for (const { sum, count } of blocks)
    for (let j = 0; j < count; j++) rows.push(Math.min(hi, Math.max(lo, sum / count)) + rows.length * rowH);
  return rows;
}
