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
  descendProgress,
  dotIn,
  frameIndex,
  jumpProgress,
  labelRect,
  levelAt,
  placeDots,
  placeLabels,
  pointInPolygon,
  scrub,
  stationText,
  visionText,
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

test("descendProgress (la pista del hero) aterriza con la visión entera y antes del nivel 1", () => {
  const { vIn, vOut } = visionText(descendProgress);
  assert.equal(vIn, 1);
  assert.equal(vOut, 0);
  assert.ok(descendProgress < STATIONS[0][0]);
  for (const d of [-0.002, 0.002]) {
    assert.equal(visionText(descendProgress + d).vIn, 1);
    assert.equal(visionText(descendProgress + d).vOut, 0);
  }
});

test("jumpProgress aterriza con la estación asentada: texto entero y nítido, todos los dots dentro", () => {
  STATIONS.forEach((_, i) => {
    const j = jumpProgress(i + 1);
    const { tIn, tOut } = stationText(j, i);
    assert.equal(tIn, 1, `nivel ${i + 1}: el texto no ha terminado de entrar`);
    assert.equal(tOut, 0, `nivel ${i + 1}: el texto ya está saliendo`);
    for (const count of [1, 7, 13, 17, 40]) {
      for (let di = 0; di < count; di++) assert.equal(dotIn(j, i, di, count), 1, `nivel ${i + 1}: dot ${di}/${count}`);
    }
    // Margen para el redondeo del scroll a px (una centésima ≈ 60 px a 568 de alto).
    for (const d of [-0.002, 0.002]) {
      assert.equal(stationText(j + d, i).tIn, 1);
      assert.equal(stationText(j + d, i).tOut, 0);
    }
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
