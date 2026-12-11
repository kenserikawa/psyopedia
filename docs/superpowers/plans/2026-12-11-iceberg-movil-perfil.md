# Iceberg en móvil: el perfil completo · Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** En vertical, el descenso del iceberg recorre un perfil completo renderizado (vista general → estaciones → vista general) con un minimapa «estás aquí», en lugar del vídeo 16:9.

**Architecture:**
- **Render:** una fase nueva del arnés (`--phase profile`) filma el iceberg de perfil, con cámara ortográfica, en tiras webp con alfa. Genera también una vista general y una calibración JSON.
- **Matemática:** un módulo puro (`src/lib/iceberg-profile.ts`) convierte el scroll en un encuadre `{cx, cy, scale}` y coloca las zonas y los dots.
- **Web:** `DescentJourney` elige el modo por orientación. En vertical, un `ProfileRenderer` pinta el fondo y las tiras en un canvas, y `ProfileRail` sustituye al raíl.

**Tech Stack:**
- Next.js 16 (export estático), React 19 y TypeScript estricto;
- three.js / @react-three/fiber en el arnés (Chrome headless);
- canvas 2D en la web;
- next-intl;
- tests con `tsx --test`.

**Spec:** `docs/superpowers/specs/2026-12-11-iceberg-movil-perfil-design.md`

## Global Constraints

**Sitio y escena:**
- Sitio estático (`output: "export"`, GitHub Pages). Los activos van en `public/iceberg/` y se cargan con `asset()`.
- Semilla 12, `buildIcebergGeometry(false)` y el hielo con `ProceduralIceberg` + `IceFacets`. La semilla no cambia.

**Peso y nitidez:**
- Ninguna imagen pasa de 4 Mpx.
- Los activos del perfil suman ≤ 1 MB y la vista general pesa ≤ 80 KB.
- Nitidez: la escala del encuadre nunca pasa de `k / 2` (≥ 2 px de imagen por px CSS).

**Táctil y maquetación:**
- Objetivos táctiles de 44 px. Los dots van separados 46 px en vertical y nunca en el agua.
- Lo anclado abajo suma `--fold`. Las zonas reservadas son el minimapa (56 px a la derecha) y el texto de la estación (arriba).

**Textos y movimiento:**
- Textos en `messages/{en,es}.json` y español en sentence case. No hay fuentes nuevas: todo hereda `.report` (Plex Mono en mayúsculas).
- Con movimiento reducido no hay zoom ni paneo, solo cortes entre encuadres clave. Con ahorro de datos no se precarga.

**Alcance:** el escritorio y el móvil en horizontal (`orientation === "landscape"`) no cambian.

**Proceso:**
- Un commit por tarea en `feat/iceberg-movil-perfil`, con `git commit` solo en su propia llamada Bash.
- Sin push ni merge.
- Nunca `next build` con `next dev` en marcha.

## Review Focus

1. **Girar el móvil a mitad del descenso** (vertical ↔ horizontal). Se conserva la estación, no quedan dos canvas ni dos cachés y el expediente abierto se cierra. Lo verifica la Tarea 4, paso 7.
2. **La barra del navegador al colapsar o expandirse.** Dispara `resize` sin que cambie el escenario (100vh). No puede recargar tiras ni parpadear. Lo prueba la Tarea 3: `resize` con el mismo tamaño no invalida nada.
3. **Una tira que no ha llegado al alcanzar la estación** (red lenta). Se ve la vista general escalada y no un hueco; al cargar, se cambia a nítido. Lo verifica la Tarea 3, paso 6, con throttling.
4. **Móviles pequeños (360×640, 375×667).** El texto de la estación puede bajar de 0,49 H y pisar los dots. Lo comprueba la Tarea 4, paso 7, midiendo los rectángulos.
5. **Tocar un dot mientras la cámara aún se mueve** (entrada en la meseta). El toque abre el dot que hay bajo el dedo, porque las posiciones se actualizan en cada frame. Lo verifica la Tarea 4, paso 7, con un toque en `p0 + 0.005`.

---

### Task 1: Render del perfil y calibración (con hito de control)

**Files:**
- Create: `scripts/render-descent/profile.ts`: constantes y deformación, puro.
- Create: `src/lib/iceberg-profile.ts`: solo tipos, conversión mundo↔imagen y `backgroundStops`. Más adelante crece.
- Create: `src/lib/iceberg-profile.test.ts`.
- Modify: `scripts/render-descent/harness.tsx`: fase `profile`.
- Modify: `scripts/render-descent/render.mjs`: flags y publicación del perfil.
- Generated: `public/iceberg/profile-overview.webp`, `public/iceberg/profile-strip-<i>.webp` y `src/lib/iceberg-profile.calibration.json`.

**Interfaces:**

Produces (`src/lib/iceberg-profile.ts`):

```ts
import type { Pt } from "./iceberg-descent";
export interface ProfileCalibration {
  seed: number; rotation: number; widen: number; squash: number;
  k: number;                       // px de imagen por unidad de mundo
  worldLeft: number; worldTop: number; // mundo del píxel (0,0)
  width: number; height: number;   // imagen virtual en px
  strips: { file: string; top: number; height: number }[];
  overview: { file: string; width: number; height: number };
  waterline: number;               // y en px de SEA_LEVEL_Y
  bands: [number, number][];       // 5 zonas [top, bottom] en px, consecutivas, de 0 a height
  outline: Pt[];                   // silueta en px: borde izquierdo de arriba abajo, derecho de abajo arriba
}
export function worldToImage(cal: ProfileCalibration, x: number, y: number): Pt;
export function imageToWorld(cal: ProfileCalibration, ix: number, iy: number): Pt;
export function backgroundStops(cal: Pick<ProfileCalibration, "bands" | "waterline" | "height">): [number, string][]; // [iy, #rrggbb] ordenadas
```

El módulo no importa el JSON: todas las funciones reciben `cal`. Así el arnés lo puede usar antes de que exista la calibración.

Produces (`scripts/render-descent/profile.ts`):
- `PROFILE_K = 150`, `STRIP_H = 1600`, `OVERVIEW_W = 600`;
- `ZONE_BOUNDS = [1.5, -4.75, -12.75, -23]`: fronteras entre zonas en mundo, antes de deformar;
- `DEFAULT_ROTATION = icebergRotation(stationVt(2))`;
- `deformY(y, squash): number`: aplasta solo por debajo de `SEA_LEVEL_Y`, con `y' = SEA + (y − SEA)·squash`;
- `deformGeometry(geo, { widen, squash }): THREE.BufferGeometry`: x/z ×`widen` y `deformY` en los vértices cuya y de mundo (`y·ICEBERG_SCALE + ICEBERG_ORIGIN_Y`) queda por debajo de `SEA_LEVEL_Y`; después recalcula las normales.

- [ ] **Step 1: Escribe el test de `backgroundStops` y de la conversión**

```ts
test("backgroundStops: cielo claro arriba, la línea de flotación y el abismo casi negro", () => {
  const cal = { waterline: 500, height: 7000, bands: [[0,500],[500,1400],[1400,2600],[2600,4100],[4100,7000]] as [number,number][] };
  const s = backgroundStops(cal);
  assert.deepEqual(s[0], [0, "#9cc2db"]);
  assert.ok(s.some(([y, c]) => y === 500 && c === "#cfe5f2"));       // cielo justo encima de la lámina
  assert.ok(s.some(([y, c]) => y > 500 && y < 510 && c === "#6fa9cc")); // agua justo debajo
  assert.ok(s.some(([y, c]) => y === 950 && c === "#3d7fa6"));       // centro de N2: bgColor del nivel 2
  assert.deepEqual(s[s.length - 1], [7000, "#02050a"]);
  for (let i = 1; i < s.length; i++) assert.ok(s[i][0] >= s[i - 1][0]);
});
test("worldToImage e imageToWorld son inversas", () => { /* k=150, worldLeft=-6.5, worldTop=5 */ });
```

Paradas:
- cielo `#9cc2db` en iy 0 y `#cfe5f2` en la línea de flotación;
- agua `#6fa9cc` justo debajo (+1 px);
- en el centro de cada zona N2…N5, su `bgColor` de `ICEBERG_LEVELS` (`#3d7fa6`, `#2e6f97`, `#11314f`, `#040910`);
- `#02050a` en `height`.

- [ ] **Step 2: Ejecuta los tests y comprueba que fallan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: FAIL, el módulo no existe.

- [ ] **Step 3: Implementa los tipos, la conversión y `backgroundStops` en `src/lib/iceberg-profile.ts`**

La conversión es `ix = (x − worldLeft)·k` e `iy = (worldTop − y)·k`.

- [ ] **Step 4: Ejecuta los tests y comprueba que pasan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: PASS.

- [ ] **Step 5: Implementa la fase `profile` en `harness.tsx` y `profile.ts`**

**Escena y cámara:**
- Escena nueva con `ProceduralIceberg` + `IceFacets` + `DepthAtmosphere` (sus luces), sobre la geometría deformada y girada `rotation`.
- Después del montaje, `scene.fog = null`.
- Sin domos, mar, nieve ni postproceso.
- Cámara `OrthographicCamera` en z = 12, mirando a −z, con `near` 0,1 y `far` 40.
- El marco es la caja de la geometría deformada: x simétrica `±(max|x| + 0.5)`, y de `maxY + 0.6` a `minY − 0.9`.

**Tiras:**
- Cada tira es un sub-frustum: `top` y `bottom` de mundo de sus filas, con un canvas de `width × STRIP_H` a dpr 1. La última tira se recorta en 2D.

**Sin costuras entre tiras:**
- El material y las luces son constantes. Solo hay dos aspectos: «aire» por encima de la línea de flotación (`scrollProgress = 0`) y «agua» por debajo (`scrollProgress = 0.25`).
- Se cortan exactamente en `waterline`.
- El oscurecimiento por profundidad es un `multiply` 2D continuo en y: 1 en la línea de flotación y unos 0,25 en el fondo. El valor final se ajusta en el hito.

**Alfa, silueta y zonas:**
- Alfa con `renderMask(maskFull)`, desenfocada 1 px, como `hero-cutout`.
- `outline`: en cada fila, cada 4 px, el primer y el último píxel con alfa > 0,5. Después `simplify(…, 2)`.
- `bands` = `ZONE_BOUNDS` pasadas por `deformY` y `worldToImage`, con 0 arriba y `height` abajo.

**Codificación:**
- webp con calidad 0,86. Mientras el total pase de 1e6 bytes, se baja 0,04, hasta un mínimo de 0,5.
- La vista general es la composición entera reducida a `OVERVIEW_W` y, por separado, pesa ≤ 80e3.

**Previews**, con `backgroundStops`, la línea de flotación (1 px, `rgba(255,255,255,.55)`) y el hielo, a 2× de 390×844:
- `preview/profile-hero.jpg`: el iceberg entero en `y ∈ [0.27H, 0.86H]`;
- `preview/profile-band-<n>.jpg`: la zona n con el hielo al 70 % de 334 px.

**Parámetros:** `seed`, `widen`, `squash` y `rotation` llegan por query.

- [ ] **Step 6: Haz que `render.mjs` publique solo el perfil con `--phase profile`**

**Flags y comportamiento:**
- Flags nuevos: `--widen` (por defecto 1), `--squash` (1) y `--rotation` (vacío = por defecto).
- Con `phase === "profile"`, no se borra `frames/`, no se codifica vídeo y no se toca `iceberg-descent.calibration.json`.

**Publicación:**
- copia `profile/*.webp` a `public/iceberg/`;
- copia `profile-calibration.json` a `src/lib/iceberg-profile.calibration.json`;
- imprime los pesos;
- falla si se pasa de los topes.

- [ ] **Step 7: Renderiza**

Run: `npm run render:descent -- --phase profile`.

Expected:
- termina con `public/iceberg/profile-overview.webp` y 5 tiras (`profile-strip-0..4.webp`);
- se crea el JSON;
- el total es ≤ 1 MB.

- [ ] **Step 8: Escribe el test de la calibración del perfil**

```ts
test("calibración del perfil coherente", () => {
  // tiras contiguas de 0 a height, cada una ≤ 4e6 px, ficheros en public/iceberg
  // peso total ≤ 1e6 bytes y vista general ≤ 80e3
  // bands: 5, bands[0][0] === 0, bands[i][1] === bands[i+1][0], bands[4][1] === height
  // waterline === bands[0][1]; Math.abs(waterline - worldToImage(cal, 0, 1.5)[1]) <= 1
  // outline: ≥ 20 puntos, todos dentro de [0,width]×[0,height]; cal.seed === 12
});
```

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: PASS.

- [ ] **Step 9: Hito de control con el usuario: PARA aquí**

Envía al usuario `preview/profile-hero.jpg` y dos `profile-band-<n>.jpg` (N2 y N5), que están en `node_modules/.cache/render-descent/`. Pregunta si se lee como un iceberg y si convence de cerca.

**Si no convence:**
1. repite el paso 7 con `--widen` (sin tope) y `--squash` (≥ 0,7);
2. si hace falta, cambia `--rotation` y el `multiply` de profundidad;
3. si nada funciona, para y pregunta.

**No sigas a la Tarea 2 sin un sí.**

- [ ] **Step 10: Commit**

```bash
git add scripts/render-descent/profile.ts scripts/render-descent/harness.tsx scripts/render-descent/render.mjs src/lib/iceberg-profile.ts src/lib/iceberg-profile.test.ts src/lib/iceberg-profile.calibration.json public/iceberg/profile-*.webp docs/superpowers/specs/2026-12-11-iceberg-movil-perfil-design.md docs/superpowers/plans/2026-12-11-iceberg-movil-perfil.md
git commit -m "feat(iceberg): render del perfil completo para el móvil en vertical"
```

---

### Task 2: Zonas, regiones, encuadres y cámara del modo perfil

**Files:**
- Modify: `src/lib/iceberg-profile.ts`
- Create: `scripts/render-descent/tune-profile.ts`: imprime `PROFILE_FRAMES`.
- Test: `src/lib/iceberg-profile.test.ts`

**Interfaces:**

Consumes: `ProfileCalibration`, `worldToImage` e `imageToWorld` (Tarea 1); `placeDots`, `seg`, `ease`, `lerp`, `clamp`, `STATIONS` y `pointInPolygon` de `iceberg-descent.ts`.

Produces:

```ts
export interface View { cx: number; cy: number; scale: number } // centro en mundo; px CSS por unidad
export interface Viewport { w: number; h: number }
export const REF_VIEWPORT: Viewport = { w: 390, h: 844 };
export const RAIL_GUTTER = 56;
export const DOT_WINDOW = { left: 16, top: 0.49, bottom: 0.92 } as const; // derecha: w − RAIL_GUTTER
export const PORTRAIT_MIN_DIST = 46;
export const PROFILE_FRAMES: readonly View[];               // 5 encuadres de referencia (390×844)
export function toScreen(cal: ProfileCalibration, view: View, vp: Viewport, ix: number, iy: number): Pt;
export function rowExtent(outline: readonly Pt[], iy: number): [number, number] | null;
export function profileRegion(cal: ProfileCalibration, level: number, frame?: View, vp?: Viewport): Pt[]; // px de imagen
export function profileMinDist(cal: ProfileCalibration, level: number): number; // PORTRAIT_MIN_DIST·k/frame.scale
export function stationView(cal: ProfileCalibration, level: number, vp: Viewport): View;
export function overviewView(cal: ProfileCalibration, vp: Viewport, place: "center" | "right"): View;
export function viewAt(cal: ProfileCalibration, sp: number, vp: Viewport, reduced?: boolean): View;
```

- [ ] **Step 1: Escribe los tests**

Usa `cal` = el JSON real y `VPS` = `[[360,640],[375,667],[390,844],[430,932],[768,1024]]`. La ventana de dots es `x ∈ [16, w−56]` e `y ∈ [0.49h, 0.92h]`, con 1 px de tolerancia.

```ts
test("profileRegion: dentro de su zona y sobre el hielo", ...)        // cada vértice: y en bands[n-1]; x en rowExtent(outline, y)
test("el contenido real cabe en cada región sin relajar 46 px", ...) // placeDots(ops, profileRegion(cal,n), profileMinDist(cal,n), `level-${n}`) → dots.length === ops.length, relaxed === false
test("estaciones: la región cae en la ventana de dots en todos los viewports", ...) // toScreen de cada vértice con stationView(cal,n,vp)
test("vista general: el iceberg entero", ...)  // sp 0: outline en x∈[24,w−72], y∈[0.27h,0.86h]; sp 1: outline en x∈[0.56w,w−64], y∈[0.24h,0.94h]
test("viewAt: mesetas planas", ...)             // viewAt(p0) deepEqual viewAt((p0+p1)/2) y viewAt(p1), cada estación
test("viewAt: cy no sube entre la estación 1 y la 5", ...) // muestreo cada 0.002
test("viewAt: nunca pasa de k/2", ...)          // sp 0…1 cada 0.005, todos los VPS, reduced true y false
test("viewAt reducido: solo encuadres clave", ...) // cada vista es la general, una de stationView o la general derecha
```

- [ ] **Step 2: Ejecuta los tests y comprueba que fallan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: FAIL, faltan las exportaciones.

- [ ] **Step 3: Implementa `toScreen`, `rowExtent` y `profileRegion`**

**Conversión a pantalla:** `sx = w/2 + (x − cx)·scale` y `sy = h/2 − (y − cy)·scale`, con `(x, y) = imageToWorld(cal, ix, iy)`.

**Región:**
- se recorren filas cada 6 px de imagen dentro de `bands[n−1]` ∩ la ventana de dots del encuadre `frame` en `vp`;
- en cada fila, `rowExtent`: la intersección de la horizontal con el polígono, del mínimo al máximo x;
- se recorta a la ventana y se encoge `14·k/frame.scale` px por cada lado;
- se descartan las filas con menos de `2·inset + 40·k/scale` de ancho;
- el contorno es el borde izquierdo de arriba abajo más el derecho invertido, redondeado;
- valores por defecto: `frame = PROFILE_FRAMES[n−1]` y `vp = REF_VIEWPORT`.

- [ ] **Step 4: Escribe `tune-profile.ts` y genera `PROFILE_FRAMES`**

Entrada: el JSON más `loadContent("content")`, para el número de operaciones de cada nivel.

Para cada nivel:
- `iceW` = el ancho de `rowExtent` en mitad de la zona, en mundo;
- la escalera de escalas va desde `0.7·334/iceW` hasta `cal.k/2`, con pasos de ×1,04;
- de cada escala candidata `s` sale un encuadre:
  - `cx = iceCenter + (195 − 175)/s`: el centro útil está en 175 de 390;
  - `cy = bandTopWorld − 0.01·844/s`: la parte de arriba de la zona queda a 0,49 H;
- se elige la primera escala con la que `placeDots(ops, profileRegion(cal, n, frame), 46·k/s)` no relaja;
- si ninguna sirve, sale con un error que nombra el nivel.

El script imprime el literal de `PROFILE_FRAMES`, que se pega en `iceberg-profile.ts`.

Run: `npx tsx scripts/render-descent/tune-profile.ts`. Expected: 5 encuadres, ninguno con escala > k/2.

- [ ] **Step 5: Implementa `stationView`, `overviewView` y `viewAt`**

**`stationView`:**
- `scale = min(frame.scale, k/2, (w−72)/bboxW, 0.43h/bboxH)`, con `bbox` = la región de referencia en mundo;
- el centro de la `bbox` va al centro de la ventana: x = `(16 + w − 56)/2`, y = `0.705h`.

**`overviewView`:** encaja la caja de `outline` (más 0,6 unidades de cielo) en el área de la vista general del test.

**`viewAt`, claves:**

| Scroll | Encuadre |
|---|---|
| `[0, 0.05]` | general, centrada |
| `STATIONS[i]` | `stationView(i+1)` |
| `[0.92, 1]` | general, a la derecha |

**`viewAt`, interpolación entre claves:**
- `ease(seg(…))`, con el centro lineal y la escala en log;
- solo entre estaciones, la escala se multiplica por `1 − 0.2·sin(π·t)`.

**Con `reduced`:** la vista de la clave más cercana, cortando a mitad de cada tramo (la general para sp < 0,125 y la general derecha a partir de 0,89).

- [ ] **Step 6: Ejecuta los tests y comprueba que pasan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts && npm test`. Expected: PASS y el resto de la suite sigue verde.

- [ ] **Step 7: Commit**

```bash
git add src/lib/iceberg-profile.ts src/lib/iceberg-profile.test.ts scripts/render-descent/tune-profile.ts
git commit -m "feat(iceberg): cámara, zonas y dots del modo perfil"
```

---

### Task 3: `ProfileRenderer`: fondo, tiras y carga progresiva en canvas

**Files:**
- Create: `src/components/iceberg/descent/ProfileRenderer.ts`
- Modify: `src/lib/iceberg-profile.ts`: `visibleStrips`.
- Test: `src/lib/iceberg-profile.test.ts`

**Interfaces:**

Consumes: `View`, `Viewport`, `toScreen`, `backgroundStops` y `ProfileCalibration`.

Produces:

```ts
// iceberg-profile.ts
export function overviewIsEnough(cal: ProfileCalibration, view: View): boolean; // 2·scale ≤ k·overview.width/width
export function visibleStrips(cal: ProfileCalibration, view: View, vp: Viewport, prefetch: boolean): number[]; // índices; +1 abajo si prefetch
// ProfileRenderer.ts
export class ProfileRenderer {
  constructor(canvas: HTMLCanvasElement, cal: ProfileCalibration, opts: { src: (file: string) => string; prefetch: boolean; dprCap?: number });
  start(): void;                 // carga la vista general
  setView(view: View): void;     // marca sucio solo si cambia (|Δ| > 1e-4)
  resize(): void;                // solo invalida si cambia el tamaño en px del canvas
  draw(): void;                  // no hace nada si no está sucio
  dispose(): void;
}
```

- [ ] **Step 1: Escribe los tests de `visibleStrips` y `overviewIsEnough`**

```ts
test("vista general: basta la imagen general y no pide tiras", ...) // overviewIsEnough(cal, viewAt(cal,0,vp)) === true; visibleStrips(...) deepEqual []
test("estación: pide las tiras que cubren su región", ...)       // para n: las tiras con top ≤ maxY de la región y top+height ≥ minY están incluidas
test("prefetch añade la siguiente tira y sin prefetch no", ...)
```

- [ ] **Step 2: Ejecuta los tests y comprueba que fallan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implementa las dos funciones**

Si `overviewIsEnough`, la lista va vacía. Si no, contiene las tiras que cortan las filas visibles (de `0` a `h` pasadas a px de imagen) y, con `prefetch`, la siguiente.

- [ ] **Step 4: Ejecuta los tests y comprueba que pasan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: PASS.

- [ ] **Step 5: Implementa `ProfileRenderer`**

**Tamaño del canvas:** `clientWidth/Height × min(devicePixelRatio, dprCap ?? 2)`.

**Orden de `draw()`:**
1. el degradado de `backgroundStops` proyectado con la vista: un `createLinearGradient` vertical entre las y de pantalla de 0 y `height`, relleno del canvas entero; por encima de 0 se repite la primera parada y por debajo la última;
2. la vista general escalada;
3. las tiras ya cargadas;
4. la línea de flotación (1 px CSS, `rgba(255,255,255,.55)`) y un brillo de 24 px por debajo (`rgba(255,255,255,.12)`→0).

**Carga de imágenes:**
- se usa `new Image()` con `decoding="async"` y caché por índice;
- se carga solo lo que pide `visibleStrips`;
- al llegar una imagen, se marca sucio;
- si una tira falla, se ignora y sigue la vista general.

- [ ] **Step 6: Verificación manual de la carga lenta**

En el paso 7 de la Tarea 4, con el script CDP, activa `Network.emulateNetworkConditions` (400 kbps) y salta a la estación 4.

Expected: la captura inmediata muestra hielo borroso y no un hueco; la de 5 s después lo muestra nítido.

- [ ] **Step 7: Commit**

```bash
git add src/components/iceberg/descent/ProfileRenderer.ts src/lib/iceberg-profile.ts src/lib/iceberg-profile.test.ts
git commit -m "feat(iceberg): el perfil se pinta en canvas con carga por tiras"
```

---

### Task 4: Modo perfil en `DescentJourney`

**Files:**
- Modify: `src/components/iceberg/descent/DescentJourney.tsx`
- Modify: `src/components/iceberg/descent/descent.module.css`
- Modify: `src/lib/iceberg-profile.ts`: `alignRows`.
- Modify: `messages/en.json` y `messages/es.json`
- Test: `src/lib/iceberg-profile.test.ts`

**Interfaces:**

Consumes: todo lo de las Tareas 2 y 3, más `PROFILE_CALIBRATION` (el JSON importado en el componente).

Produces:

```ts
export function alignRows(targets: readonly number[], rowH: number, min: number, max: number): number[] | null;
// Centros de fila lo más cerca posible de cada target, en orden, separados ≥ rowH y dentro de [min+rowH/2, max−rowH/2]. null si no caben.
```

Produce también el atributo `data-mode="profile" | "film"` en la raíz `.descent`.

- [ ] **Step 1: Escribe los tests de `alignRows`**

```ts
test("alignRows: respeta el orden, la separación y los límites", ...) // alignRows([100,110,400],44,0,600) → [ ~83, ~127, 400 ] con diferencias ≥ 44
test("alignRows: null si no caben", ...)                              // alignRows([10,20,30,40,50],44,0,200) === null
```

- [ ] **Step 2: Ejecuta los tests y comprueba que fallan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implementa `alignRows`**

Primero se recorta cada target a los límites. Una pasada hacia abajo empuja cada fila a ≥ `rowH` de la anterior y otra hacia arriba desde `max`. Devuelve `null` si `n·rowH > max − min`.

- [ ] **Step 4: Ejecuta los tests y comprueba que pasan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: PASS.

- [ ] **Step 5: Integra el modo perfil en `DescentJourney.tsx`**

**Selección del modo:**
- `mode = orientation === "portrait" ? "profile" : "film"`, que se pone en `data-mode`.
- En perfil no se monta `<video>`, `FrameCache`, las plates ni el hero, ni tampoco `camF` (recorte), los témpanos ni el HUD.
- En su lugar va `<canvas data-r="profile">` en la capa 1 con un `ProfileRenderer` (`prefetch: !saveData`, `src: (f) => asset(`/iceberg/${f}`)`).

**Bucle (`tick`) en perfil:**
- **Encuadre:** `view = viewAt(cal, sp, {w: W, h: H}, rm)`.
  - Sin movimiento reducido, `view.scale *= 1 + breathe`.
  - El parallax del puntero desplaza el centro `sx·18/scale`.
  - Después, `renderer.setView(view)` y `renderer.draw()`.
- **Transform de las cámaras:** las capas `data-cam` no llevan transform en perfil.
- **Dots:** `placements` en perfil usan `profileRegion(cal, n)` y `profileMinDist(cal, n)`, y `fx/fy` son px de imagen.
  - En cada frame, solo los botones del grupo con `tIn > 0 && tOut < 1` se colocan con `toScreen`.
  - Se conservan el `inert` y el cierre del expediente que ya hay.
- **Salpicón:** `w = seg(iyCentro, waterline − 0.6k, waterline + 0.6k)`, con `iyCentro = worldToImage(cal, 0, view.cy)[1]`.
- **Nieve:** está bajo el agua si `view.cy < 1.5`.

**Etiquetas del hero** (nueva capa `data-r="bands"`, solo en perfil):
- cinco `<span>` con `N{n} · {levelName(n)}` y una hairline hasta el borde izquierdo de la silueta;
- cada una va a la altura del centro de su zona en pantalla;
- se desvanecen con `h`, el fundido del hero.

**Final en perfil:**
- `layout()` calcula los centros de las zonas en pantalla con `viewAt(cal, 1, vp)`;
- `alignRows(centros, 44, credBottom + 12, H − fold − 24)` coloca las filas de `feats`, cada una con su hairline hacia la silueta;
- si devuelve `null`, se pone `data-stacked="1"` y se mantiene la lista apilada actual.

**Rotación:** el cambio de `orientation` ya remonta los efectos. Tienen que desmontarse el renderer y `FrameCache` del modo anterior, y `setSelectedOperation(null)`.

- [ ] **Step 6: CSS y textos**

**Bloque `.descent[data-mode="profile"]`:**
- aplica la maquetación móvil de `.station`, `.cred`, `.feats`, `.vision`, `.heroCopy`, `.caption` y `.hint` (la del bloque `max-width: 767px`) con cualquier ancho, para que una tablet en vertical quede igual;
- añade los estilos de las etiquetas `.bandLbl` (11px, hairline `currentColor` al 50 %) y de las filas alineadas `.feats:not([data-stacked])`.

**Textos nuevos:** ninguno en esta tarea; las etiquetas usan los `levelNames` que ya existen.

- [ ] **Step 7: Verificación visual y táctil con Chrome headless**

Herramientas: el script CDP de la sesión, con el dev server en `localhost:3000` y reservado con `ccres`.

**Capturas a 390×844:**
- sp 0, 0,12, cada meseta, 0,33 (entre estaciones) y 0,95;
- también 360×640, 375×667, 430×932 y 768×1024 en sp 0, 0,24 y 0,95.

**Comprobaciones:**
- en cada meseta y viewport, con `eval`, `station.getBoundingClientRect().bottom` < el `top` mínimo de los dots visibles (Review Focus 4);
- el primer toque en un dot en `p0 + 0.005` abre el expediente de ese dot, el segundo navega y salir de la estación lo cierra (Review Focus 5);
- en sp 0,55, girar de 390×844 a 844×390 muestra la estación 3 con vídeo; al volver aparece la estación 3 en perfil, con un solo canvas de perfil y ningún `<video>` (Review Focus 1);
- en 844×390 y 1440×900 se ve igual que las capturas de antes (`scratchpad/shots/v10*`).

Expected: todo lo anterior se cumple y no hay errores en consola, salvo el ruido conocido.

- [ ] **Step 8: Commit**

```bash
git add src/components/iceberg/descent/DescentJourney.tsx src/components/iceberg/descent/descent.module.css src/lib/iceberg-profile.ts src/lib/iceberg-profile.test.ts
git commit -m "feat(iceberg): el móvil en vertical recorre el perfil completo"
```

---

### Task 5: `ProfileRail`: el minimapa «estás aquí»

**Files:**
- Create: `src/components/iceberg/ProfileRail.tsx`
- Modify: `src/lib/iceberg-profile.ts`: `viewRectImage`.
- Modify: `src/components/iceberg/descent/DescentJourney.tsx`: en perfil, `ProfileRail` en lugar de `ScrollDepthIndicator`.
- Modify: `messages/en.json` y `messages/es.json`
- Test: `src/lib/iceberg-profile.test.ts`

**Interfaces:**

Consumes: `viewAt`, `ProfileCalibration` y el store (`scrollProgress`, `activeLevel`).

Produces:

```ts
export function viewRectImage(cal: ProfileCalibration, view: View, vp: Viewport): { x: number; y: number; w: number; h: number };
// ProfileRail.tsx
export default function ProfileRail(props: { calibration: ProfileCalibration; onSelectLevel: (level: number) => void }): JSX.Element;
```

Claves de mensajes en `iceberg.*`:

| Clave | en | es |
|---|---|---|
| `icebergMap` | "Iceberg map" | "Mapa del iceberg" |
| `goToLevelNamed` | "Go to level {level}: {name}" | "Ir al nivel {level}: {name}" |
| `youAreHere` | "You are here" | "Estás aquí" |

- [ ] **Step 1: Escribe los tests de `viewRectImage`**

```ts
test("el recuadro de una estación contiene su región", ...)      // bbox de profileRegion(cal,n) ⊂ viewRectImage(cal, stationView(cal,n,REF_VIEWPORT), REF_VIEWPORT)
test("el recuadro de la vista general contiene la silueta", ...) // bbox de outline ⊂ viewRectImage(cal, viewAt(cal,0,vp), vp)
```

- [ ] **Step 2: Ejecuta los tests y comprueba que fallan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: FAIL.

- [ ] **Step 3: Implementa `viewRectImage`**

Es la pantalla `[0,w]×[0,h]` pasada a px de imagen con la vista.

- [ ] **Step 4: Ejecuta los tests y comprueba que pasan**

Run: `npx tsx --test src/lib/iceberg-profile.test.ts`. Expected: PASS.

- [ ] **Step 5: Implementa `ProfileRail.tsx` y móntalo en perfil**

**Posición:** `<nav aria-label={t("icebergMap")}>` en `absolute right-1 top-[calc(50%-var(--fold,0px)/2)] -translate-y-1/2`.

**Tamaño:** alto 220 px (5 × 44) y ancho `220·width/height`.

**SVG:**
- `viewBox="0 0 width height"`;
- `<path>` de `outline` con trazo hairline (`vector-effect: non-scaling-stroke`) en el color del hielo y relleno al 15 %;
- la línea de flotación y las marcas de las 5 zonas;
- el recuadro de `viewRectImage`, actualizado por suscripción al store (sin re-render, como hace `ScrollDepthIndicator`), con `<title>{t("youAreHere")}</title>`;
- la zona activa resaltada.

**Etiquetas a la izquierda del recuadro:** `N{activeLevel}` siempre; «Estás aquí» delante, solo con sp entre 0,05 y 0,2.

**Interacción:** cinco `<button>` de 44 px apilados encima del SVG, con `aria-label={t("goToLevelNamed", {level, name})}`, `aria-current` y `onClick={() => onSelectLevel(level)}`.

**Montaje:** `DescentJourney` en perfil renderiza `<ProfileRail calibration={cal} onSelectLevel={jumpToLevel} />` y no `ScrollDepthIndicator`. Hay que reiniciar el dev server, porque los mensajes nuevos se quedan cacheados.

- [ ] **Step 6: Verificación**

Con el script CDP, a 390×844:
- capturas del raíl en sp 0, 0,24, 0,55 y 0,83: el recuadro baja y la zona resaltada cambia;
- un toque en la tercera zona salta a la estación 3, es decir, `useIcebergStore.getState().activeLevel === 3` tras el scroll suave;
- con Tab se recorren los 5 botones, con anillo de foco visible.

Expected: todo lo anterior.

- [ ] **Step 7: Commit**

```bash
git add src/components/iceberg/ProfileRail.tsx src/components/iceberg/descent/DescentJourney.tsx src/lib/iceberg-profile.ts src/lib/iceberg-profile.test.ts messages/en.json messages/es.json
git commit -m "feat(iceberg): el raíl en vertical es un iceberg en miniatura"
```

---

### Task 6: Export, documentación y verificación final

**Files:**
- Modify: `tests/static-export.test.ts`
- Modify: `CLAUDE.md`: la viñeta **Mobile** de 3D Iceberg y el comando del render.

- [ ] **Step 1: Añade el test de los activos del perfil en `out/`**

```ts
test("el iceberg en vertical tiene sus activos en el export", () => {
  // out/iceberg/profile-overview.webp existe y cada strips[i].file de la calibración está en out/iceberg/
});
```

- [ ] **Step 2: Actualiza `CLAUDE.md`**

**Mobile:** en vertical el descenso es el perfil, con `iceberg-profile.ts`, `ProfileRenderer` y `ProfileRail`; en horizontal sigue el vídeo.

**Render:** `npm run render:descent -- --phase profile [--widen --squash --rotation]` y después `npx tsx scripts/render-descent/tune-profile.ts`. Si cambia el contenido de un nivel y el test de dots falla, hay que volver a ajustar `PROFILE_FRAMES`.

- [ ] **Step 3: Pasa todas las comprobaciones con el dev server parado**

Run: `npx eslint <ficheros tocados> && npx tsc --noEmit && npm test && NEXT_PUBLIC_SITE_URL=http://127.0.0.1:4280/psyopedia npm run build && npm run test:export`

Expected: 0 errores de lint, tsc limpio y todos los tests en verde (incluidos los nuevos del export).

- [ ] **Step 4: Dispositivo real, si está libre**

`ccres comprobar movil`. Si está libre, `ccres reservar movil --hasta 1h --motivo "probar iceberg en vertical"`. Sirve `out/` (skill `verify`) y ábrelo en el móvil con `adb reverse tcp:4280 tcp:4280`.

Recorre el descenso con la barra del navegador real (Review Focus 2) y saca capturas con `adb exec-out screencap -p`. Al terminar, `ccres liberar movil`. Si está ocupado, díselo al usuario y sigue.

- [ ] **Step 5: Commit**

```bash
git add tests/static-export.test.ts CLAUDE.md
git commit -m "docs(iceberg): el modo perfil en CLAUDE.md y su comprobación en el export"
```
