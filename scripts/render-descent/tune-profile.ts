/**
 * Afina los encuadres de estación del modo perfil (390×844) e imprime el
 * literal de `PROFILE_FRAMES` para `src/lib/iceberg-profile.ts`.
 *
 * Para cada nivel busca el zoom mínimo con el que el contenido real cabe a
 * 46 px sin relajar, como las vistas previas del arnés: el hielo de la zona,
 * centrado en x = 175 (el centro útil, sin el minimapa), y el techo de la
 * zona a 0,49 H. La escalera sube ×1,04 hasta k/2.
 *
 *   ./node_modules/.bin/tsx scripts/render-descent/tune-profile.ts
 */
import path from "node:path";
import { loadContent } from "../../src/lib/content/load";
import { placeDots } from "../../src/lib/iceberg-descent";
import calibration from "../../src/lib/iceberg-profile.calibration.json";
import {
  DOT_WINDOW,
  PORTRAIT_MIN_DIST,
  RAIL_GUTTER,
  REF_VIEWPORT,
  imageToWorld,
  profileRegion,
  rowExtent,
  type ProfileCalibration,
  type View,
} from "../../src/lib/iceberg-profile";

const cal = calibration as unknown as ProfileCalibration;
const { w: W, h: H } = REF_VIEWPORT;
const usefulCenter = (DOT_WINDOW.left + W - RAIL_GUTTER) / 2; // 175
const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d;

const store = loadContent(path.join(process.cwd(), "content"));
const iceTop = Math.min(...cal.outline.map(([, y]) => y));
const frames: View[] = [];

for (let n = 1; n <= 5; n++) {
  const ops = store.summaries.filter((op) => op.icebergLevel === n);
  const [bandTop, bottom] = cal.bands[n - 1];
  // En N1 la zona empieza en el cielo: manda la punta del hielo.
  const zoneTop = Math.max(bandTop, iceTop);
  const row = rowExtent(cal.outline, (zoneTop + bottom) / 2);
  if (!row) throw new Error(`nivel ${n}: la mitad de la zona no corta el hielo`);
  const iceW = (row[1] - row[0]) / cal.k;
  const [iceCenter, zoneTopWorld] = imageToWorld(cal, (row[0] + row[1]) / 2, zoneTop);
  const frameAt = (s: number): View => ({
    cx: round(iceCenter + (W / 2 - usefulCenter) / s, 4),
    cy: round(zoneTopWorld - ((0.5 - DOT_WINDOW.top) * H) / s, 4),
    scale: round(s, 3),
  });

  let found: View | null = null;
  for (let s = Math.min((0.7 * (W - RAIL_GUTTER)) / iceW, cal.k / 2); s <= cal.k / 2 + 1e-9; s *= 1.04) {
    const frame = frameAt(s);
    const minDist = (PORTRAIT_MIN_DIST * cal.k) / frame.scale;
    const { dots, relaxed } = placeDots(ops, profileRegion(cal, n, frame), minDist, `level-${n}`);
    if (!relaxed && dots.length === ops.length) {
      found = frame;
      break;
    }
  }
  if (!found) {
    console.error(`nivel ${n}: los ${ops.length} dots no caben a 46 px ni a k/2 (${cal.k / 2} px/u)`);
    process.exit(1);
  }
  console.error(`nivel ${n}: ${ops.length} dots · escala ${found.scale} px/u (k/2 = ${cal.k / 2})`);
  frames.push(found);
}

const body = frames.map((f) => `  { cx: ${f.cx}, cy: ${f.cy}, scale: ${f.scale} },`).join("\n");
console.log(`export const PROFILE_FRAMES: readonly View[] = [\n${body}\n];`);
