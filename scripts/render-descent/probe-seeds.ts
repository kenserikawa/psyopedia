/**
 * Sonda de semillas: mide la forma del iceberg para varias semillas del ruido y
 * lista las que tienen buena punta y llegan con hielo de sobra a la estación 5.
 *
 *   npx tsx scripts/render-descent/probe-seeds.ts [desde] [hasta]
 */
import { buildIcebergGeometry, buildSilhouette, silhouetteRadiusAt } from "../../src/lib/iceberg-geometry";
import { withSeed } from "./path";

const STATION_Y = [3.4, -1.6, -8.6, -17.6, -29];
const from = Number(process.argv[2] ?? 1);
const to = Number(process.argv[3] ?? 40);

const rows: { seed: number; peak: number; tip: number; radii: number[]; score: number }[] = [];
for (let seed = from; seed <= to; seed++) {
  const geometry = withSeed(seed, () => buildIcebergGeometry(false));
  const sil = buildSilhouette(geometry, 0.25);
  const radii = STATION_Y.map((y) => silhouetteRadiusAt(sil, y));
  // Punta alta, aguja larga y sin estrangulamientos en las estaciones.
  const score = sil.maxY + Math.min(0, -sil.minY - 40) + Math.min(...radii.slice(1)) * 2;
  rows.push({ seed, peak: sil.maxY, tip: sil.minY, radii, score });
  geometry.dispose();
}

rows.sort((a, b) => b.score - a.score);
for (const r of rows.slice(0, 12)) {
  console.log(
    `seed ${String(r.seed).padStart(3)}  pico ${r.peak.toFixed(2)}  fondo ${r.tip.toFixed(1)}  radios ${r.radii
      .map((x) => x.toFixed(2))
      .join(" ")}`,
  );
}
