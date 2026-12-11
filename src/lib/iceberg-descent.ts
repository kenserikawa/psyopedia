import calibration from "./iceberg-descent.calibration.json";

/**
 * Matemática pura del descenso filmado del iceberg (`/[locale]/iceberg`).
 *
 * El vídeo se scrubea con el scroll: aquí vive el mapa scroll → vídeo, el
 * encaje del frame en la pantalla y la colocación de los dots. Las coordenadas
 * de frame están siempre en el marco de referencia 1600×900 del render
 * (`scripts/render-descent/`), que también genera la calibración.
 */

export type Pt = [number, number];
export type Orientation = "landscape" | "portrait";

export interface DescentCalibration {
  frameW: number;
  frameH: number;
  frames: number;
  seed: number;
  stationFrames: number[];
  plateauVt: number[];
  waterlineVt: number;
  peakY: number;
  /** % de la máscara horizontal del recorte: transparente, opaco, opaco, transparente. */
  cutoutMask: [number, number, number, number];
  hud: Pt;
  focusX: number[];
  regions: Record<Orientation, Record<string, Pt[]>>;
  floeCrops: Record<"fl1" | "fl3", [number, number, number, number]>;
}

/** Generada por `npm run render:descent`; no se edita a mano. */
export const DESCENT_CALIBRATION = calibration as unknown as DescentCalibration;

export const FPS = 24;
export const LEVELS = 5;

/* ─── Ayudantes ────────────────────────────────────────────────────────── */

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Avance de `p` dentro del tramo [a, b], recortado a 0…1. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
/** Cúbica de entrada y salida. */
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Mezcla de dos colores `#rrggbb`. */
export function mixColor(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number) => Math.round(lerp((pa >> shift) & 255, (pb >> shift) & 255, clamp(t)));
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

/* ─── Mapa scroll → vídeo ──────────────────────────────────────────────── */

const [P1, P2, P3, P4, P5] = DESCENT_CALIBRATION.plateauVt;

/** Claves [scroll, vídeo]. Los tramos planos son las estaciones: el vídeo se congela. */
export const KEYS: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.05, 0],
  [0.2, P1],
  [0.29, P1],
  [0.37, P2],
  [0.46, P2],
  [0.51, P3],
  [0.6, P3],
  [0.65, P4],
  [0.74, P4],
  [0.79, P5],
  [0.86, P5],
  [0.92, 1],
  [1, 1],
];

/** Meseta [p0, p1] de cada estación, en progreso de scroll. */
export const STATIONS: readonly (readonly [number, number])[] = [
  [0.2, 0.29],
  [0.37, 0.46],
  [0.51, 0.6],
  [0.65, 0.74],
  [0.79, 0.86],
];

/** Tiempo normalizado del vídeo (0…1) para un progreso de scroll. */
export function scrub(sp: number): number {
  const p = clamp(sp);
  for (let i = 0; i < KEYS.length - 1; i++) {
    const [s0, v0] = KEYS[i];
    const [s1, v1] = KEYS[i + 1];
    if (p <= s1) return lerp(v0, v1, ease(seg(p, s0, s1)));
  }
  return 1;
}

/**
 * Frame del vídeo para `vt`. Con `step > 1` (caché parcial) se redondea al
 * múltiplo más cercano, salvo los frames de estación, que siempre se cachean:
 * son los que se midieron para colocar los dots.
 */
export function frameIndex(vt: number, frames = DESCENT_CALIBRATION.frames, step = 1): number {
  const i = Math.round(clamp(vt) * (frames - 1));
  if (step <= 1 || DESCENT_CALIBRATION.stationFrames.includes(i)) return i;
  return Math.min(frames - 1, Math.round(i / step) * step);
}

/** Nivel activo (1…5) según el scroll. */
export function levelAt(sp: number): number {
  if (sp < 0.33) return 1;
  if (sp < 0.485) return 2;
  if (sp < 0.625) return 3;
  if (sp < 0.765) return 4;
  return 5;
}

/** Entrada y salida de la visión (el texto de la aproximación), en progreso de scroll. */
const VISION_IN = [0.07, 0.13] as const;
const VISION_OUT = [0.16, 0.19] as const;

/** Entrada (0→1) y salida (0→1) de la visión. */
export function visionText(sp: number): { vIn: number; vOut: number } {
  return { vIn: seg(sp, VISION_IN[0], VISION_IN[1]), vOut: seg(sp, VISION_OUT[0], VISION_OUT[1]) };
}

/** Adonde lleva la pista del hero: la visión, ya entera y antes de que empiece a irse. */
export const descendProgress = (VISION_IN[1] + VISION_OUT[0]) / 2;

/** Entrada y salida del texto de una estación, relativas a su meseta: [p0 + a, p0 + b] y [p1 + a, p1 + b]. */
const TEXT_IN = [-0.03, 0.035] as const;
const TEXT_OUT = [-0.02, 0.005] as const;
/** Los dots de una estación arrancan escalonados a lo largo de DOTS_STAGGER y cada uno tarda DOT_IN en crecer. */
const DOTS_STAGGER = 0.03;
const DOT_IN = 0.015;

/** Entrada (0→1) y salida (0→1) del texto de la estación `i` (0…4). */
export function stationText(sp: number, i: number): { tIn: number; tOut: number } {
  const [p0, p1] = STATIONS[i];
  return { tIn: seg(sp, p0 + TEXT_IN[0], p0 + TEXT_IN[1]), tOut: seg(sp, p1 + TEXT_OUT[0], p1 + TEXT_OUT[1]) };
}

/** Escala de entrada (0→1) del dot `di` de los `count` de la estación `i`. */
export function dotIn(sp: number, i: number, di: number, count: number): number {
  const start = STATIONS[i][0] + (di * DOTS_STAGGER) / Math.max(1, count);
  return seg(sp, start, start + DOT_IN);
}

/**
 * Progreso al que salta el raíl para el nivel `n`: el centro del tramo de su
 * meseta en el que el texto y todos los dots ya han entrado y nada ha empezado
 * a salir. Antes del tramo el texto aún está borroso y a medio aparecer.
 */
export const jumpProgress = (n: number) => {
  const [p0, p1] = STATIONS[n - 1];
  const settled = p0 + Math.max(TEXT_IN[1], DOTS_STAGGER + DOT_IN);
  return (settled + p1 + TEXT_OUT[0]) / 2;
};

/** Interpolación lineal por tramos sobre anclas [x, y] ordenadas. */
function piecewise(anchors: readonly (readonly [number, number])[], x: number): number {
  if (x <= anchors[0][0]) return anchors[0][1];
  for (let i = 0; i < anchors.length - 1; i++) {
    const [x0, y0] = anchors[i];
    const [x1, y1] = anchors[i + 1];
    if (x <= x1) return x1 > x0 ? lerp(y0, y1, (x - x0) / (x1 - x0)) : y1;
  }
  return anchors[anchors.length - 1][1];
}

/** Profundidad continua (1…5) para la atmósfera: n en la meseta n, lineal entre medias. */
export function depthAt(sp: number): number {
  const anchors: [number, number][] = [[0, 1]];
  STATIONS.forEach(([p0, p1], n) => anchors.push([p0, n + 1], [p1, n + 1]));
  return piecewise(anchors, sp);
}

/** x de interés del frame (encuadre en pantallas estrechas): la de cada estación. */
export function focusXAt(sp: number): number {
  const fx = DESCENT_CALIBRATION.focusX;
  const anchors: [number, number][] = [
    [0, DESCENT_CALIBRATION.frameW / 2],
    [0.05, DESCENT_CALIBRATION.frameW / 2],
  ];
  STATIONS.forEach(([p0, p1], n) => anchors.push([p0, fx[n]], [p1, fx[n]]));
  return piecewise(anchors, sp);
}

/* ─── Encaje del frame ─────────────────────────────────────────────────── */

export interface Fit {
  s: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Cubre la caja con el frame de referencia, centrado en vertical y, en
 * horizontal, centrado en `focusX` sin dejar huecos. Lo comparten el canvas, las
 * plates y los dots: tienen que caer en el mismo píxel.
 */
export function coverFit(boxW: number, boxH: number, focusX = DESCENT_CALIBRATION.frameW / 2): Fit {
  const { frameW, frameH } = DESCENT_CALIBRATION;
  const s = Math.max(boxW / frameW, boxH / frameH);
  const dw = frameW * s;
  const dh = frameH * s;
  return { s, dw, dh, dx: clamp(boxW / 2 - focusX * s, boxW - dw, 0), dy: (boxH - dh) / 2 };
}

/* ─── Colocación de los dots ───────────────────────────────────────────── */

/** Pseudoaleatorio determinista a partir de una cadena. */
export function seededRandom(str: string): () => number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return () => {
    h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
    h = Math.imul(h ^ (h >>> 13), 0x45d9f3b);
    h = (h ^ (h >>> 16)) >>> 0;
    return h / 0x100000000;
  };
}

export function pointInPolygon([x, y]: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function polygonArea(poly: readonly Pt[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  return Math.abs(a) / 2;
}

function centroid(poly: readonly Pt[]): Pt {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** Muestreo Poisson-disc (Bridson) dentro de un polígono. */
function poisson(poly: readonly Pt[], r: number, rand: () => number): Pt[] {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const points: Pt[] = [];
  const active: Pt[] = [];
  const far = (p: Pt) => points.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= r);

  let seed = centroid(poly);
  for (let k = 0; !pointInPolygon(seed, poly) && k < 200; k++)
    seed = [lerp(minX, maxX, rand()), lerp(minY, maxY, rand())];
  if (!pointInPolygon(seed, poly)) return [];
  points.push(seed);
  active.push(seed);

  while (active.length) {
    const idx = Math.floor(rand() * active.length);
    const [ax, ay] = active[idx];
    let placed = false;
    for (let k = 0; k < 30; k++) {
      const angle = rand() * Math.PI * 2;
      const dist = r * (1 + rand());
      const p: Pt = [ax + Math.cos(angle) * dist, ay + Math.sin(angle) * dist];
      if (pointInPolygon(p, poly) && far(p)) {
        points.push(p);
        active.push(p);
        placed = true;
        break;
      }
    }
    if (!placed) active.splice(idx, 1);
  }
  return points;
}

export interface PlaceableDot {
  id: string;
  sourceCount?: number;
}

export interface PlacedDot {
  id: string;
  fx: number;
  fy: number;
  /** 0 = el más prominente (más fuentes). */
  rank: number;
}

/**
 * Reparte los dots de un nivel sobre su región. Las operaciones mejor
 * documentadas quedan en el centro. La separación crece con el hueco que
 * hay, para que pocos dots no se amontonen; nunca baja de `minDist` salvo que
 * no quepan (entonces se relaja un 10 % por intento: el test exige que el
 * contenido real no lo necesite).
 */
export function placeDots(
  ops: readonly PlaceableDot[],
  region: readonly Pt[],
  minDist: number,
  seed: string,
): { dots: PlacedDot[]; relaxed: boolean } {
  if (!ops.length || region.length < 3) return { dots: [], relaxed: false };
  const ordered = [...ops].sort(
    (a, b) => (b.sourceCount ?? 0) - (a.sourceCount ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  let r = Math.max(minDist, 0.62 * Math.sqrt(polygonArea(region) / ops.length));
  let points: Pt[] = [];
  let relaxed = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    points = poisson(region, r, seededRandom(seed));
    if (points.length >= ops.length) break;
    if (r * 0.9 < minDist) relaxed = true;
    r *= 0.9;
  }
  const [cx, cy] = centroid(region);
  points.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
  return {
    relaxed,
    dots: ordered.slice(0, points.length).map((op, rank) => ({
      id: op.id,
      fx: Math.round(points[rank][0]),
      fy: Math.round(points[rank][1]),
      rank,
    })),
  };
}

/* ─── Etiquetas sin solapes ────────────────────────────────────────────── */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelInput {
  id: string;
  /** Centro del dot en px de viewport. */
  x: number;
  y: number;
  /** Tamaño medido de la etiqueta. */
  w: number;
  h: number;
}

const overlaps = (a: Rect, b: Rect, m = 0) =>
  a.x < b.x + b.w + m && b.x < a.x + a.w + m && a.y < b.y + b.h + m && b.y < a.y + a.h + m;

export const DOT_RADIUS = 9;
const LABEL_GAP = 10;

/** Caja de la etiqueta de un dot a uno u otro lado. */
export function labelRect(d: LabelInput, side: "right" | "left"): Rect {
  const x = side === "right" ? d.x + DOT_RADIUS + LABEL_GAP : d.x - DOT_RADIUS - LABEL_GAP - d.w;
  return { x, y: d.y - d.h / 2, w: d.w, h: d.h };
}

/**
 * Decide a qué lado va cada etiqueta (en orden de prominencia) o si se queda
 * oculta en reposo: no puede pisar otra etiqueta ni un dot (6 px de margen),
 * salirse del viewport (24 px) ni invadir las zonas a evitar.
 */
export function placeLabels(
  dots: readonly LabelInput[],
  viewport: { w: number; h: number },
  avoid: readonly Rect[] = [],
): Map<string, "right" | "left" | null> {
  const result = new Map<string, "right" | "left" | null>();
  const taken: Rect[] = [];
  const dotRects = dots.map((d) => ({
    id: d.id,
    rect: { x: d.x - DOT_RADIUS, y: d.y - DOT_RADIUS, w: DOT_RADIUS * 2, h: DOT_RADIUS * 2 },
  }));
  for (const d of dots) {
    let chosen: "right" | "left" | null = null;
    for (const side of ["right", "left"] as const) {
      const r = labelRect(d, side);
      const inside = r.x >= 24 && r.y >= 24 && r.x + r.w <= viewport.w - 24 && r.y + r.h <= viewport.h - 24;
      if (!inside) continue;
      if (taken.some((t) => overlaps(r, t, 6))) continue;
      if (dotRects.some((o) => o.id !== d.id && overlaps(r, o.rect, 6))) continue;
      if (avoid.some((a) => overlaps(r, a))) continue;
      chosen = side;
      taken.push(r);
      break;
    }
    result.set(d.id, chosen);
  }
  return result;
}
