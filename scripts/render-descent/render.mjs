#!/usr/bin/env node
/**
 * Render del descenso filmado del iceberg.
 *
 *   npm run render:descent                      # render completo + vídeos + assets + calibración
 *   npm run render:descent -- --frames 0,93,151 # solo esos frames, para revisar encuadres
 *   npm run render:descent -- --seed 5          # otra forma de iceberg
 *   npm run render:descent -- --phase profile   # solo el perfil del móvil en vertical
 *     [--widen 1.2] [--squash 0.8] [--rotation 0.1] [--deep 0.25]
 *
 * Empaqueta harness.tsx con esbuild, lo sirve en 127.0.0.1:$PORT (4747 por
 * defecto), lo abre en Chrome headless y recibe por POST los frames, los stills
 * y la calibración. Después codifica los vídeos con ffmpeg y copia el resultado
 * a public/iceberg/ y a src/lib/iceberg-descent.calibration.json.
 *
 * Requisitos: google-chrome (o $CHROME) y ffmpeg con libx264 en el PATH.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { build } from "esbuild";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");

const { values: args } = parseArgs({
  options: {
    frames: { type: "string" },
    seed: { type: "string", default: "12" },
    phase: { type: "string", default: "descent,floes" },
    out: { type: "string", default: path.join(ROOT, "node_modules/.cache/render-descent") },
    port: { type: "string", default: process.env.PORT ?? "4747" },
    "no-encode": { type: "boolean", default: false },
    // Reutiliza los frames de un render anterior: solo codifica y publica.
    "skip-render": { type: "boolean", default: false },
    // Fase profile: solo para el hito de control, si la aguja no se lee como un iceberg.
    widen: { type: "string", default: "1" },
    squash: { type: "string", default: "1" },
    rotation: { type: "string", default: "" },
    deep: { type: "string", default: "0.25" },
  },
});

const OUT = path.resolve(args.out);
const PORT = Number(args.port);
const PREVIEW = Boolean(args.frames);
/** El perfil va aparte: no toca los frames, el vídeo ni la calibración del descenso. */
const PROFILE = args.phase === "profile";
const CHROME = process.env.CHROME ?? "google-chrome";
// Vulkan vía ANGLE da GPU real en headless (Intel/Mesa); sin GPU, Chrome cae a
// llvmpipe y el render tarda el doble pero sale igual. El arnés registra cuál usa.
const CHROME_FLAGS = (
  process.env.CHROME_FLAGS ?? "--ignore-gpu-blocklist --enable-gpu --use-angle=vulkan --enable-features=Vulkan"
)
  .split(/\s+/)
  .filter(Boolean);

/** Topes de peso de §3 del prompt. */
const BUDGET = {
  "descent-1600.mp4": 6e6,
  "descent-960.mp4": 2.5e6,
  "hero.webp": 400e3,
  "hero-cutout.webp": 300e3,
  "floes.webp": 150e3,
  "plate-1.webp": 350e3,
};

/** Topes del perfil: todo junto, la vista general y los píxeles de cada imagen (Safari en iOS). */
const PROFILE_BUDGET = { total: 1e6, overview: 80e3, pixels: 4e6 };

async function bundle() {
  const web = path.join(OUT, "web");
  await fs.mkdir(web, { recursive: true });
  await build({
    entryPoints: [path.join(HERE, "harness.tsx")],
    bundle: true,
    format: "esm",
    outfile: path.join(web, "harness.js"),
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    tsconfig: path.join(ROOT, "tsconfig.json"),
    logLevel: "error",
  });
  await fs.writeFile(
    path.join(web, "index.html"),
    '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:#000;overflow:hidden}</style><div id="root"></div><script type="module" src="/harness.js"></script>',
  );
  return web;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** Sirve el arnés y recoge lo que envía. Resuelve cuando el arnés llama a /done. */
function serve(web) {
  let finish;
  const done = new Promise((resolve, reject) => (finish = { resolve, reject }));
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      if (req.method === "GET") {
        const file = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
        if (!["index.html", "harness.js"].includes(file)) return res.writeHead(404).end();
        const type = file.endsWith(".js") ? "text/javascript" : "text/html";
        return res.writeHead(200, { "content-type": type }).end(await fs.readFile(path.join(web, file)));
      }
      const body = await readBody(req);
      if (url.pathname === "/save") {
        const rel = url.searchParams.get("path") ?? "";
        const target = path.resolve(OUT, rel);
        if (!rel || !target.startsWith(OUT + path.sep)) return res.writeHead(400).end();
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, body);
      } else if (url.pathname === "/log") {
        console.log(`  ${body.toString()}`);
      } else if (url.pathname === "/done") {
        finish.resolve();
      } else if (url.pathname === "/fail") {
        finish.reject(new Error(`el arnés falló:\n${body.toString()}`));
      }
      res.writeHead(200).end("ok");
    } catch (error) {
      res.writeHead(500).end(String(error));
    }
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(PORT, "127.0.0.1", () => resolve({ server, done }));
  });
}

function launchChrome(query) {
  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--hide-scrollbars",
      "--mute-audio",
      `--user-data-dir=${path.join(OUT, "chrome-profile")}`,
      PROFILE ? "--window-size=2400,1800" : "--window-size=2400,1350",
      ...CHROME_FLAGS,
      `http://127.0.0.1:${PORT}/?${query}`,
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  let stderr = "";
  chrome.stderr.on("data", (d) => (stderr = (stderr + d).slice(-4000)));
  const exited = new Promise((_, reject) =>
    chrome.on("exit", (code) => reject(new Error(`Chrome terminó antes de tiempo (código ${code}):\n${stderr}`))),
  );
  return { chrome, exited };
}

function ffmpeg(...argv) {
  const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...argv], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`ffmpeg falló: ffmpeg ${argv.join(" ")}`);
}

/** Codifica bajando calidad hasta entrar en el tope de peso. */
async function encode(name, width, height, crf) {
  const target = path.join(OUT, name);
  for (; crf <= 36; crf += 2) {
    ffmpeg(
      "-framerate", "24",
      "-i", path.join(OUT, "frames/f%04d.jpg"),
      "-vf", `scale=${width}:${height}:flags=lanczos`,
      "-c:v", "libx264", "-preset", "slow", "-crf", String(crf),
      "-g", "48", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an",
      target,
    );
    const { size } = await fs.stat(target);
    console.log(`  ${name}: crf ${crf} → ${(size / 1e6).toFixed(2)} MB`);
    if (size <= BUDGET[name]) return target;
  }
  throw new Error(`${name} no entra en ${BUDGET[name] / 1e6} MB ni con crf 36`);
}

async function publish() {
  const dest = path.join(ROOT, "public/iceberg");
  await fs.mkdir(dest, { recursive: true });
  const stills = (await fs.readdir(path.join(OUT, "stills"))).filter((f) => f.endsWith(".webp"));
  for (const file of [...stills.map((f) => `stills/${f}`), "descent-1600.mp4", "descent-960.mp4"]) {
    const name = path.basename(file);
    const { size } = await fs.stat(path.join(OUT, file));
    const cap = BUDGET[name] ?? (name.startsWith("plate-") ? BUDGET["plate-1.webp"] : Infinity);
    const flag = size > cap ? `  ⚠ supera el tope de ${(cap / 1e3).toFixed(0)} KB` : "";
    console.log(`  public/iceberg/${name}  ${(size / 1e3).toFixed(0)} KB${flag}`);
    await fs.copyFile(path.join(OUT, file), path.join(dest, name));
  }
  const calibration = path.join(ROOT, "src/lib/iceberg-descent.calibration.json");
  await fs.copyFile(path.join(OUT, "calibration.json"), calibration);
  console.log(`  ${path.relative(ROOT, calibration)}`);
}

/** Operaciones por nivel: las vistas previas del perfil colocan sus dots. */
async function levelCounts() {
  const dir = path.join(ROOT, "content/operations");
  const counts = [0, 0, 0, 0, 0];
  for (const slug of await fs.readdir(dir)) {
    const meta = JSON.parse(await fs.readFile(path.join(dir, slug, "meta.json"), "utf8"));
    counts[meta.icebergLevel - 1]++;
  }
  return counts;
}

/** Comprueba los topes del perfil y lo copia a public/iceberg y a src/lib. */
async function publishProfile() {
  const cal = JSON.parse(await fs.readFile(path.join(OUT, "profile-calibration.json"), "utf8"));
  const images = [
    { file: cal.overview.file, pixels: cal.overview.width * cal.overview.height },
    ...cal.strips.map((s) => ({ file: s.file, pixels: cal.width * s.height })),
  ];
  let total = 0;
  const problems = [];
  for (const { file, pixels } of images) {
    const { size } = await fs.stat(path.join(OUT, "profile", file));
    total += size;
    console.log(`  ${file}  ${(size / 1e3).toFixed(0)} KB · ${(pixels / 1e6).toFixed(2)} Mpx`);
    if (pixels > PROFILE_BUDGET.pixels) problems.push(`${file} tiene ${(pixels / 1e6).toFixed(2)} Mpx`);
    if (file === cal.overview.file && size > PROFILE_BUDGET.overview) problems.push(`${file} pesa ${(size / 1e3).toFixed(0)} KB`);
  }
  console.log(`  total ${(total / 1e3).toFixed(0)} KB`);
  if (total > PROFILE_BUDGET.total) problems.push(`el perfil pesa ${(total / 1e3).toFixed(0)} KB`);
  if (problems.length) throw new Error(`el perfil se pasa de los topes:\n  ${problems.join("\n  ")}`);

  const dest = path.join(ROOT, "public/iceberg");
  await fs.mkdir(dest, { recursive: true });
  const keep = new Set(images.map((i) => i.file));
  for (const file of await fs.readdir(dest)) {
    if (/^profile-strip-\d+\.webp$/.test(file) && !keep.has(file)) await fs.rm(path.join(dest, file));
  }
  for (const { file } of images) await fs.copyFile(path.join(OUT, "profile", file), path.join(dest, file));
  const json = JSON.stringify(cal, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, "[$1, $2]");
  const target = path.join(ROOT, "src/lib/iceberg-profile.calibration.json");
  await fs.writeFile(target, `${json}\n`);
  console.log(`  ${path.relative(ROOT, target)}`);
}

async function main() {
  console.log(`→ salida temporal: ${OUT}`);
  if (PROFILE) {
    await film();
    console.log("→ publicando el perfil");
    await publishProfile();
    console.log(`→ listo: revisa ${path.join(OUT, "preview")}`);
    return;
  }
  if (!args["skip-render"]) await film();
  if (PREVIEW || args["no-encode"]) {
    console.log(`→ listo: revisa ${path.join(OUT, "preview")} y ${path.join(OUT, "stills")}`);
    return;
  }
  if (!existsSync(path.join(OUT, "frames/f0359.jpg"))) throw new Error("faltan frames: el render no terminó");
  console.log("→ codificando");
  await encode("descent-1600.mp4", 1600, 900, 18);
  await encode("descent-960.mp4", 960, 540, 20);
  console.log("→ publicando");
  await publish();
}

async function film() {
  if (!PREVIEW && !PROFILE) await fs.rm(path.join(OUT, "frames"), { recursive: true, force: true });
  const web = await bundle();
  const { server, done } = await serve(web);
  const query = new URLSearchParams({ seed: args.seed, phase: args.phase });
  if (args.frames) query.set("frames", args.frames);
  if (PROFILE) {
    for (const name of ["widen", "squash", "rotation", "deep"]) if (args[name]) query.set(name, args[name]);
    query.set("counts", (await levelCounts()).join(","));
  }
  console.log(`→ filmando (semilla ${args.seed}${PREVIEW ? `, frames ${args.frames}` : ""})`);
  const { chrome, exited } = launchChrome(query.toString());
  try {
    await Promise.race([done, exited]);
  } finally {
    chrome.kill("SIGKILL");
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
