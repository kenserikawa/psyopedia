import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { loadContent } from "./content/load";
import {
  DESCENT_CALIBRATION as C,
  KEYS,
  STATIONS,
  coverFit,
  depthAt,
  frameIndex,
  jumpProgress,
  labelRect,
  levelAt,
  placeDots,
  placeLabels,
  pointInPolygon,
  scrub,
} from "./iceberg-descent";

const steps = Array.from({ length: 1001 }, (_, i) => i / 1000);

test("scrub: monótono, plano en las estaciones, continuo y de 0 a 1", () => {
  assert.equal(scrub(0), 0);
  assert.equal(scrub(1), 1);
  let prev = -1;
  for (const p of steps) {
    const v = scrub(p);
    assert.ok(v >= prev - 1e-12, `retrocede en ${p}`);
    prev = v;
  }
  STATIONS.forEach(([p0, p1], n) => {
    for (let p = p0; p <= p1; p += 0.005) assert.equal(scrub(p), C.plateauVt[n]);
  });
  for (const [s, v] of KEYS) {
    assert.ok(Math.abs(scrub(s - 1e-7) - v) < 1e-4 && Math.abs(scrub(s + 1e-7) - v) < 1e-4, `salto en ${s}`);
  }
});

test("las mesetas caen en el frame que midió el render", () => {
  STATIONS.forEach((_, n) => {
    assert.equal(frameIndex(scrub(STATIONS[n][0])), C.stationFrames[n]);
    assert.equal(frameIndex(C.plateauVt[n], C.frames, 2), C.stationFrames[n], "la caché parcial también");
  });
});

test("levelAt y jumpProgress: cada salto cae dentro de su meseta y su nivel", () => {
  STATIONS.forEach(([p0, p1], n) => {
    assert.equal(levelAt((p0 + p1) / 2), n + 1);
    const j = jumpProgress(n + 1);
    assert.ok(j > p0 && j < p1);
    assert.equal(levelAt(j), n + 1);
    assert.equal(depthAt(j), n + 1);
  });
});

test("coverFit cubre la caja sin huecos para cualquier focusX", () => {
  for (const [w, h] of [
    [1440, 900],
    [390, 844],
    [2560, 1080],
    [768, 1024],
  ]) {
    for (const fx of [0, 400, 800, 1169, 1600]) {
      const f = coverFit(w, h, fx);
      assert.ok(f.dw >= w - 1e-9 && f.dh >= h - 1e-9);
      assert.ok(f.dx <= 1e-9 && f.dx >= w - f.dw - 1e-9);
    }
  }
});

test("calibración generada coherente", () => {
  assert.equal(C.frameW, 1600);
  assert.equal(C.frameH, 900);
  C.stationFrames.forEach((f, n) => assert.equal(Math.round(C.plateauVt[n] * (C.frames - 1)), f));
  assert.ok(C.waterlineVt > C.plateauVt[0] && C.waterlineVt < C.plateauVt[1]);
  for (const orientation of ["landscape", "portrait"] as const) {
    for (let n = 1; n <= 5; n++) {
      const poly = C.regions[orientation][n];
      assert.ok(poly && poly.length >= 3, `${orientation} ${n} vacía`);
      for (const [x, y] of poly) assert.ok(x >= 0 && x <= 1600 && y >= 0 && y <= 900);
      if (orientation === "portrait")
        for (const [x] of poly) assert.ok(Math.abs(x - C.focusX[n - 1]) <= 208, `vertical ${n} fuera de franja`);
    }
  }
  const [x0, , , x1] = C.cutoutMask.map((v) => (v / 100) * 1600);
  assert.ok(C.hud[0] > x0 && C.hud[0] < x1 && C.hud[1] > C.peakY);
});

test("placeDots: determinista, dentro de la región y separado", () => {
  const ops = Array.from({ length: 12 }, (_, i) => ({ id: `op${i}`, sourceCount: i % 4 }));
  const region = C.regions.landscape[3];
  const a = placeDots(ops, region, 70, "level-3");
  const b = placeDots(ops, region, 70, "level-3");
  assert.deepEqual(a, b);
  assert.equal(a.dots.length, ops.length);
  for (const d of a.dots) assert.ok(pointInPolygon([d.fx, d.fy], region));
  for (const d of a.dots)
    for (const e of a.dots) if (d !== e) assert.ok(Math.hypot(d.fx - e.fx, d.fy - e.fy) >= 69);
  assert.equal(a.dots[0].id.startsWith("op3") || a.dots[0].id === "op7" || a.dots[0].id === "op11", true);
});

test("el contenido real cabe en cada nivel sin relajar la separación", () => {
  const store = loadContent(path.join(process.cwd(), "content"));
  for (let n = 1; n <= 5; n++) {
    const ops = store.summaries.filter((op) => op.icebergLevel === n);
    for (const [orientation, minDist] of [
      ["landscape", 70],
      ["portrait", 46],
    ] as const) {
      const { dots, relaxed } = placeDots(ops, C.regions[orientation][n], minDist, `level-${n}`);
      assert.equal(dots.length, ops.length, `nivel ${n} ${orientation}`);
      assert.equal(relaxed, false, `nivel ${n} ${orientation} necesita relajar: la región se queda pequeña`);
    }
  }
});

test("placeLabels: ninguna etiqueta aceptada se solapa con otra", () => {
  const dots = Array.from({ length: 20 }, (_, i) => ({
    id: `d${i}`,
    x: 700 + (i % 5) * 90,
    y: 200 + Math.floor(i / 5) * 60,
    w: 160,
    h: 26,
  }));
  const sides = placeLabels(dots, { w: 1440, h: 900 });
  const rects = dots.flatMap((d) => {
    const side = sides.get(d.id);
    return side ? [labelRect(d, side)] : [];
  });
  assert.ok(rects.length > 0);
  for (const a of rects)
    for (const b of rects)
      if (a !== b) assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h));
});
