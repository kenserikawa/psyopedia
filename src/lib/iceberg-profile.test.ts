import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadContent } from "./content/load";
import { STATIONS, placeDots } from "./iceberg-descent";
import calibration from "./iceberg-profile.calibration.json";
import {
  DOT_WINDOW,
  alignRows,
  RAIL_GUTTER,
  REF_VIEWPORT,
  backgroundStops,
  imageToWorld,
  overviewIsEnough,
  overviewView,
  profileMinDist,
  profileRegion,
  rowExtent,
  splashAt,
  stationView,
  toScreen,
  viewAt,
  viewRectImage,
  visibleStrips,
  worldToImage,
  type ProfileCalibration,
  type View,
  type Viewport,
} from "./iceberg-profile";

const cal = calibration as unknown as ProfileCalibration;
const PUBLIC = path.join(process.cwd(), "public/iceberg");

test("backgroundStops: cielo claro arriba, la línea de flotación y el abismo casi negro", () => {
  const cal = {
    waterline: 500,
    height: 7000,
    bands: [[0, 500], [500, 1400], [1400, 2600], [2600, 4100], [4100, 7000]] as [number, number][],
  };
  const s = backgroundStops(cal);
  assert.deepEqual(s[0], [0, "#9cc2db"]);
  assert.ok(s.some(([y, c]) => y === 500 && c === "#cfe5f2")); // cielo justo encima de la lámina
  assert.ok(s.some(([y, c]) => y > 500 && y < 510 && c === "#6fa9cc")); // agua justo debajo
  assert.ok(s.some(([y, c]) => y === 950 && c === "#3d7fa6")); // centro de N2: bgColor del nivel 2
  assert.ok(s.some(([y, c]) => y === 2000 && c === "#2e6f97")); // centro de N3
  assert.ok(s.some(([y, c]) => y === 3350 && c === "#11314f")); // centro de N4
  assert.ok(s.some(([y, c]) => y === 5550 && c === "#040910")); // centro de N5
  assert.deepEqual(s[s.length - 1], [7000, "#02050a"]);
  for (let i = 1; i < s.length; i++) assert.ok(s[i][0] >= s[i - 1][0]);
});

test("worldToImage e imageToWorld son inversas", () => {
  const cal = { k: 150, worldLeft: -6.5, worldTop: 5 } as ProfileCalibration;
  assert.deepEqual(worldToImage(cal, -6.5, 5), [0, 0]);
  assert.deepEqual(worldToImage(cal, 0, 1.5), [975, 525]);
  for (const [x, y] of [[0, 0], [-3.2, 4.1], [6.4, -42.6], [1.25, 1.5]] as const) {
    const [ix, iy] = worldToImage(cal, x, y);
    const [wx, wy] = imageToWorld(cal, ix, iy);
    assert.ok(Math.abs(wx - x) < 1e-9 && Math.abs(wy - y) < 1e-9, `${x},${y} → ${wx},${wy}`);
  }
});

test("calibración del perfil coherente", () => {
  assert.equal(cal.seed, 12);
  // Tiras contiguas de 0 a height, cada una ≤ 4 Mpx, con su fichero en public/iceberg.
  let next = 0;
  let bytes = 0;
  for (const strip of cal.strips) {
    assert.equal(strip.top, next, `${strip.file} empieza en ${strip.top}, no en ${next}`);
    assert.ok(cal.width * strip.height <= 4e6, `${strip.file} pasa de 4 Mpx`);
    bytes += fs.statSync(path.join(PUBLIC, strip.file)).size;
    next = strip.top + strip.height;
  }
  assert.equal(next, cal.height);
  const overview = fs.statSync(path.join(PUBLIC, cal.overview.file)).size;
  assert.ok(overview <= 80e3, `la vista general pesa ${overview} bytes`);
  assert.ok(cal.overview.width * cal.overview.height <= 4e6);
  assert.ok(bytes + overview <= 1e6, `el perfil pesa ${bytes + overview} bytes`);
  // Cinco zonas consecutivas que cubren toda la imagen; la lámina entre N1 y N2.
  assert.equal(cal.bands.length, 5);
  assert.equal(cal.bands[0][0], 0);
  for (let i = 0; i < 4; i++) assert.equal(cal.bands[i][1], cal.bands[i + 1][0]);
  assert.equal(cal.bands[4][1], cal.height);
  for (const [top, bottom] of cal.bands) assert.ok(bottom > top);
  assert.equal(cal.waterline, cal.bands[0][1]);
  assert.ok(Math.abs(cal.waterline - worldToImage(cal, 0, 1.5)[1]) <= 1);
  // Silueta dentro de la imagen.
  assert.ok(cal.outline.length >= 20);
  for (const [x, y] of cal.outline) assert.ok(x >= 0 && x <= cal.width && y >= 0 && y <= cal.height, `${x},${y}`);
});

const VPS: Viewport[] = [
  [360, 640],
  [375, 667],
  [390, 844],
  [430, 932],
  [768, 1024],
].map(([w, h]) => ({ w, h }));
const TOL = 1;

/** Dentro de la ventana de dots del viewport, con 1 px de tolerancia. */
function inDotWindow([x, y]: [number, number], vp: Viewport): boolean {
  return (
    x >= DOT_WINDOW.left - TOL &&
    x <= vp.w - RAIL_GUTTER + TOL &&
    y >= DOT_WINDOW.top * vp.h - TOL &&
    y <= DOT_WINDOW.bottom * vp.h + TOL
  );
}

test("profileRegion: dentro de su zona y sobre el hielo", () => {
  for (let n = 1; n <= 5; n++) {
    const region = profileRegion(cal, n);
    assert.ok(region.length >= 6, `nivel ${n}: región de ${region.length} vértices`);
    const [top, bottom] = cal.bands[n - 1];
    for (const [x, y] of region) {
      assert.ok(y >= top - TOL && y <= bottom + TOL, `nivel ${n}: y ${y} fuera de [${top}, ${bottom}]`);
      const row = rowExtent(cal.outline, y);
      assert.ok(row, `nivel ${n}: la fila ${y} no corta el hielo`);
      assert.ok(x >= row[0] - TOL && x <= row[1] + TOL, `nivel ${n}: x ${x} fuera del hielo [${row[0]}, ${row[1]}]`);
    }
  }
});

test("el contenido real cabe en cada región sin relajar 46 px", () => {
  const store = loadContent(path.join(process.cwd(), "content"));
  for (let n = 1; n <= 5; n++) {
    const ops = store.summaries.filter((op) => op.icebergLevel === n);
    const { dots, relaxed } = placeDots(ops, profileRegion(cal, n), profileMinDist(cal, n), `level-${n}`);
    assert.equal(dots.length, ops.length, `nivel ${n}`);
    assert.equal(relaxed, false, `nivel ${n}: la región se queda pequeña para 46 px`);
  }
});

test("estaciones: la región cae en la ventana de dots en todos los viewports", () => {
  for (const vp of VPS) {
    for (let n = 1; n <= 5; n++) {
      const view = stationView(cal, n, vp);
      for (const [ix, iy] of profileRegion(cal, n)) {
        const p = toScreen(cal, view, vp, ix, iy);
        assert.ok(inDotWindow(p, vp), `${vp.w}×${vp.h} nivel ${n}: ${p.map((v) => v.toFixed(1))} fuera de la ventana`);
      }
    }
  }
});

test("vista general: el iceberg entero", () => {
  for (const vp of VPS) {
    const check = (view: View, [x0, x1]: [number, number], [y0, y1]: [number, number], what: string) => {
      for (const [ix, iy] of cal.outline) {
        const [x, y] = toScreen(cal, view, vp, ix, iy);
        assert.ok(
          x >= x0 - TOL && x <= x1 + TOL && y >= y0 - TOL && y <= y1 + TOL,
          `${vp.w}×${vp.h} ${what}: ${x.toFixed(1)},${y.toFixed(1)} fuera`,
        );
      }
    };
    check(viewAt(cal, 0, vp), [24, vp.w - 72], [0.27 * vp.h, 0.86 * vp.h], "sp 0");
    check(viewAt(cal, 1, vp), [0.56 * vp.w, vp.w - 64], [0.24 * vp.h, 0.94 * vp.h], "sp 1");
    assert.deepEqual(viewAt(cal, 0, vp), overviewView(cal, vp, "center"));
    assert.deepEqual(viewAt(cal, 1, vp), overviewView(cal, vp, "right"));
  }
});

test("viewAt: mesetas planas", () => {
  for (const vp of VPS) {
    STATIONS.forEach(([p0, p1], i) => {
      const a = viewAt(cal, p0, vp);
      assert.deepEqual(a, stationView(cal, i + 1, vp), `${vp.w}×${vp.h} estación ${i + 1}`);
      assert.deepEqual(viewAt(cal, (p0 + p1) / 2, vp), a);
      assert.deepEqual(viewAt(cal, p1, vp), a);
    });
  }
});

test("viewAt: cy no sube entre la estación 1 y la 5", () => {
  for (const vp of VPS) {
    let prev = Infinity;
    for (let sp = STATIONS[0][0]; sp <= STATIONS[4][1] + 1e-9; sp += 0.002) {
      const { cy } = viewAt(cal, sp, vp);
      assert.ok(cy <= prev + 1e-9, `${vp.w}×${vp.h}: cy sube en ${sp.toFixed(3)} (${prev} → ${cy})`);
      prev = cy;
    }
  }
});

test("viewAt: nunca pasa de k/2", () => {
  for (const vp of VPS) {
    for (const reduced of [false, true]) {
      for (let i = 0; i <= 200; i++) {
        const v = viewAt(cal, i * 0.005, vp, reduced);
        assert.ok(v.scale > 0 && v.scale <= cal.k / 2 + 1e-9, `${vp.w}×${vp.h} sp ${i * 0.005}: escala ${v.scale}`);
      }
    }
  }
});

test("viewAt reducido: solo encuadres clave", () => {
  for (const vp of VPS) {
    const keys = [
      overviewView(cal, vp, "center"),
      ...[1, 2, 3, 4, 5].map((n) => stationView(cal, n, vp)),
      overviewView(cal, vp, "right"),
    ];
    for (let i = 0; i <= 500; i++) {
      const v = viewAt(cal, i * 0.002, vp, true);
      assert.ok(
        keys.some((k) => k.cx === v.cx && k.cy === v.cy && k.scale === v.scale),
        `${vp.w}×${vp.h} sp ${i * 0.002}: vista intermedia`,
      );
    }
    assert.deepEqual(viewAt(cal, 0.12, vp, true), keys[0]);
    assert.deepEqual(viewAt(cal, 0.13, vp, true), keys[1]);
    assert.deepEqual(viewAt(cal, 0.88, vp, true), keys[5]);
    assert.deepEqual(viewAt(cal, 0.9, vp, true), keys[6]);
  }
});

test("vista general: basta la imagen general y no pide tiras", () => {
  for (const vp of VPS) {
    // La general de salida, en tableta, roza el límite (19,1 frente a 19,0 px/u) y pide tiras.
    for (const sp of vp.w < 600 ? [0, 0.03, 1] : [0, 0.03]) {
      const view = viewAt(cal, sp, vp);
      assert.equal(overviewIsEnough(cal, view), true, `${vp.w}×${vp.h} sp ${sp}: escala ${view.scale}`);
      assert.deepEqual(visibleStrips(cal, view, vp, true), []);
    }
  }
});

test("estación: pide las tiras que cubren su región", () => {
  for (let n = 1; n <= 5; n++) {
    assert.equal(overviewIsEnough(cal, stationView(cal, n, REF_VIEWPORT)), false, `estación ${n} en 390×844`);
  }
  for (const vp of VPS) {
    for (let n = 1; n <= 5; n++) {
      const view = stationView(cal, n, vp);
      if (overviewIsEnough(cal, view)) continue; // de lejos basta la general
      const ys = profileRegion(cal, n).map(([, y]) => y);
      const [minY, maxY] = [Math.min(...ys), Math.max(...ys)];
      const list = visibleStrips(cal, view, vp, false);
      cal.strips.forEach((strip, i) => {
        if (strip.top <= maxY && strip.top + strip.height >= minY)
          assert.ok(list.includes(i), `${vp.w}×${vp.h} estación ${n}: falta la tira ${i} (${list})`);
      });
      for (let i = 1; i < list.length; i++) assert.equal(list[i], list[i - 1] + 1, "tiras contiguas y en orden");
    }
  }
});

test("prefetch añade la siguiente tira y sin prefetch no", () => {
  const view = stationView(cal, 2, REF_VIEWPORT);
  const base = visibleStrips(cal, view, REF_VIEWPORT, false);
  const next = base[base.length - 1] + 1;
  assert.ok(next < cal.strips.length, "la estación 2 no está en la última tira");
  assert.deepEqual(visibleStrips(cal, view, REF_VIEWPORT, true), [...base, next]);
  // En la última tira no hay siguiente.
  const deepest = stationView(cal, 5, REF_VIEWPORT);
  const last = visibleStrips(cal, deepest, REF_VIEWPORT, false);
  if (last[last.length - 1] === cal.strips.length - 1)
    assert.deepEqual(visibleStrips(cal, deepest, REF_VIEWPORT, true), last);
});

test("alignRows: respeta el orden, la separación y los límites", () => {
  const rows = alignRows([100, 110, 400], 44, 0, 600);
  assert.ok(rows);
  assert.ok(Math.abs(rows[0] - 83) <= 1 && Math.abs(rows[1] - 127) <= 1, `${rows}`); // el par, centrado en sus targets
  assert.equal(rows[2], 400);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i] - rows[i - 1] >= 44 - 1e-9);
  // Pegados a los límites: nadie se sale de [min + rowH/2, max − rowH/2].
  const edge = alignRows([0, 5, 590, 600], 44, 0, 600);
  assert.ok(edge);
  assert.ok(edge[0] >= 22 && edge[3] <= 578, `${edge}`);
  for (let i = 1; i < edge.length; i++) assert.ok(edge[i] - edge[i - 1] >= 44 - 1e-9, `${edge}`);
  // Justo caben: n·rowH === max − min.
  assert.deepEqual(alignRows([50, 50, 50], 40, 0, 120), [20, 60, 100]);
});

test("alignRows: null si no caben", () => {
  assert.equal(alignRows([10, 20, 30, 40, 50], 44, 0, 200), null);
});

function bboxOf(points: readonly (readonly [number, number])[]) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

function contains(rect: { x: number; y: number; w: number; h: number }, b: ReturnType<typeof bboxOf>) {
  return b.x0 >= rect.x - TOL && b.y0 >= rect.y - TOL && b.x1 <= rect.x + rect.w + TOL && b.y1 <= rect.y + rect.h + TOL;
}

test("el recuadro de una estación contiene su región", () => {
  for (let n = 1; n <= 5; n++) {
    const rect = viewRectImage(cal, stationView(cal, n, REF_VIEWPORT), REF_VIEWPORT);
    assert.ok(contains(rect, bboxOf(profileRegion(cal, n))), `estación ${n}: ${JSON.stringify(rect)}`);
    // Es la pantalla: 390×844 px a la escala de la vista.
    const { scale } = stationView(cal, n, REF_VIEWPORT);
    assert.ok(Math.abs(rect.w - (390 * cal.k) / scale) < 1e-6 && Math.abs(rect.h - (844 * cal.k) / scale) < 1e-6);
  }
});

test("el recuadro de la vista general contiene la silueta", () => {
  for (const vp of VPS) {
    const rect = viewRectImage(cal, viewAt(cal, 0, vp), vp);
    assert.ok(contains(rect, bboxOf(cal.outline)), `${vp.w}×${vp.h}: ${JSON.stringify(rect)}`);
  }
});

// Escenarios en los que una meseta cae junto a la lámina: altos de 500–608 px (estación 2)
// y de 973–1119 px (estación 3), además de los de siempre.
const SPLASH_VPS: Viewport[] = [...VPS, { w: 375, h: 553 }, { w: 360, h: 600 }, { w: 390, h: 1000 }, { w: 430, h: 1100 }];
const PLATEAUS: (readonly [number, number])[] = [[0, 0.05], ...STATIONS, [0.92, 1]];

test("la salpicadura está apagada en todas las mesetas", () => {
  for (const vp of SPLASH_VPS) {
    for (const [p0, p1] of PLATEAUS) {
      for (const sp of [p0, (p0 + p1) / 2, p1]) {
        const w = splashAt(cal, sp, vp);
        assert.ok(w === 0 || w === 1, `${vp.w}×${vp.h} sp ${sp}: w = ${w.toFixed(2)}`);
      }
    }
  }
});

test("la salpicadura se ve entera una sola vez, al bajar entre dos estaciones", () => {
  for (const vp of SPLASH_VPS) {
    const visible: number[] = [];
    let peak = 0;
    for (let i = 0; i <= 2000; i++) {
      const sp = i / 2000;
      const w = splashAt(cal, sp, vp);
      if (w > 0 && w < 1) visible.push(sp);
      peak = Math.max(peak, Math.sin(Math.PI * w));
    }
    assert.ok(visible.length > 0 && peak > 0.95, `${vp.w}×${vp.h}: no se ve (pico ${peak.toFixed(2)})`);
    // Todo dentro de un mismo tramo entre dos estaciones.
    const gap = STATIONS.findIndex(([, p1], i) => i < STATIONS.length - 1 && visible[0] > p1 && visible[0] < STATIONS[i + 1][0]);
    assert.ok(gap >= 0, `${vp.w}×${vp.h}: empieza en ${visible[0]}, fuera de un tramo entre estaciones`);
    const [lo, hi] = [STATIONS[gap][1], STATIONS[gap + 1][0]];
    assert.ok(visible.every((sp) => sp > lo && sp < hi), `${vp.w}×${vp.h}: se ve en más de un tramo`);
  }
});
