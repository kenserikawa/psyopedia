import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import calibration from "./iceberg-profile.calibration.json";
import { backgroundStops, imageToWorld, worldToImage, type ProfileCalibration } from "./iceberg-profile";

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
