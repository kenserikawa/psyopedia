# Psyopedia: Iceberg · Descenso cinematográfico por scroll (prompt de implementación)

Evolutivo de `/[locale]/iceberg`. Sustituye el journey 3D en tiempo real (R3F + drei + postprocessing + GSAP + Lenis) por un **descenso filmado**: un vídeo pregrabado que se *scrubea* por scroll sobre un `<canvas>`, con capas HTML encima. Las operaciones siguen siendo **puntos (dots)** sobre el hielo, uno por operación, agrupados en los cinco niveles de `ICEBERG_LEVELS`.

La técnica viene del prompt «Mossline» (vídeo cacheado frame a frame, still de alta resolución para el arranque, recorte frontal que tapa el titular, sprites que pasan junto a la cámara, banco de niebla tras el texto, capas de texto que entran por palabras). La estética viene del iceberg actual: la paleta por nivel de `src/components/iceberg/constants.ts`, EB Garamond y el tono de «expediente desclasificado».

Los valores de este documento son exactos. Los que dependen de la imagen (mesetas, línea de flotación, picos, regiones de los dots, recortes) no se ajustan a mano: los mide el propio render de los assets y quedan en `src/lib/iceberg-descent.calibration.json` (§3).

---

## 0. Reglas del repo (no negociables)

- Lee `AGENTS.md` y la guía de `node_modules/next/dist/docs/` que aplique antes de escribir código: es Next 16 y hay cambios respecto a lo que conoces.
- Export estático (`output: "export"`, `trailingSlash: true`). Todo lo que esté bajo `[locale]` llama a `setRequestLocale(locale)` antes de usar next-intl.
- Los ficheros de `public/` se referencian **siempre** con `asset()` de `src/lib/site.ts`: ni `<img>`, ni `<video>`, ni `background-image` añaden el basePath (`/psyopedia` en GitHub Pages).
- Sin hosts externos: nada de Google Fonts, CDN ni URLs de terceros. Vídeo e imágenes van en `public/iceberg/` (mismo origen, así que el canvas no queda contaminado y `toBlob` funciona sin `crossorigin`).
- `@/lib/content` es solo para servidor. Los componentes cliente reciben los datos por props desde `page.tsx`.
- Todo texto visible sale de `messages/en.json` y `messages/es.json` (§16). Al añadir claves hay que **reiniciar `next dev`**: los mensajes se cachean.
- Nunca ejecutes `next build` con `next dev` arrancado: comparten `.next`.
- Comentarios de código en español, como el resto del repo.

## 1. Guion

La historia es un único scroll fijado (`#story`, **1200vh**) seguido de un panel claro de archivo.

1. **Superficie (hero).** Cielo polar pálido sobre un mar en calma; la punta del iceberg emerge en el centro y el titular «The Psyop Iceberg» / «El iceberg de las psyops» queda *detrás* de los picos de hielo: los picos tapan la mitad inferior de las letras.
2. **Aproximación.** El scroll scrubea el vídeo: la cámara se eleva desde el ras del agua y rodea la cúpula de hielo hasta dejarla en la mitad derecha del plano. Dos témpanos pequeños pasan junto a la cámara y la frase de visión se enfoca a mitad de vuelo.
3. **Cinco estaciones.** La cámara se detiene en cada nivel (el vídeo se congela en un frame fijo mientras dura la estación). En cada parada se escribe por palabras el texto del nivel, aparecen los dots de sus operaciones sobre la pared de hielo y un banco de bruma o de turbidez entra por la izquierda para limpiar el fondo del texto. Entre el nivel 1 y el 2 la cámara cruza la línea de flotación.
4. **Fin del descenso.** En el abismo: un titular, una tarjeta de cristal «Expedientes en el archivo» con contador y gráfica que se dibuja, y la lista de los cinco niveles (cada fila abre el catálogo filtrado).
5. **Archivo.** Un panel con el fondo del tema sube por encima del escenario: titular, tres tarjetas que se inclinan con el puntero (documentadas / filtradas / alegadas) y cuatro cifras con contador.

## 2. Arquitectura y ficheros

```
src/lib/iceberg-descent.ts            funciones puras (testeadas); reexporta la calibración tipada
src/lib/iceberg-descent.test.ts
src/lib/iceberg-descent.calibration.json   GENERADO por el render (§3); no se edita a mano
scripts/render-descent/               el plató: guion de cámara, arnés y render de los assets (§3)
src/components/iceberg/types.ts       IcebergOperation (se muda desde OperationDot.tsx)
src/components/iceberg/descent/
  DescentJourney.tsx                  raíz cliente: markup del escenario + UN bucle rAF
  descent.module.css                  keyframes, máscaras, capas (lo que Tailwind no expresa bien)
  useFrameCache.ts                    vídeo → caché de JPEG → drawWant()
  Hotspot.tsx                         un dot (botón) con etiqueta
  MarineSnow.ts                       partículas 2D en canvas (sin React por frame)
  ArchivePanel.tsx                    servidor; islas cliente TiltCard.tsx y CountUp.tsx
```

- `IcebergJourneyWrapper.tsx` pasa a cargar `DescentJourney` con `dynamic(..., { ssr: false })`. Su `loading` debe reservar la altura real (`height: 1200vh; background: #b6d5e8`) para que `ArchivePanel` no salte al hidratar.
- `page.tsx` sigue construyendo `operations` como hoy y además calcula en build: recuento por nivel, total de fuentes (`sum(sourceCount)`), actores distintos (`getDistinctActors().length`) y eras distintas. Renderiza `<IcebergJourneyWrapper …/>` y debajo `<ArchivePanel …/>` (servidor: SEO y contenido sin JS).
- Con `ReactDOM.preload(asset("/iceberg/hero.webp"), { as: "image", fetchPriority: "high" })` en la página, el still del hero entra como LCP.
- Las actualizaciones por frame se escriben directamente en el DOM a través de refs, igual que `ScrollDepthIndicator`. React no re-renderiza por scroll.
- El store `useIcebergStore` se conserva: el controlador escribe `scrollProgress` y `activeLevel`; los dots escriben `hoveredOperationId` y `selectedOperationId`. Desaparecen `zoom`, `cameraTargetY` y `hoveredDotPosition`.
- Se conservan `ClassifiedPanel` (recolocado, §11.6), `ScrollDepthIndicator` (sin `ZoomControls`, saltos con `jumpProgress`), `ScrollToTopButton` y `useIcebergPreferences` (`reducedMotion`, `lowPower`, `noHover`).
- Lenis desaparece de esta ruta: el suavizado propio del controlador (§14) lo sustituye, y dos suavizados encadenados dan un scroll gomoso.

## 3. Assets

Todo en `public/iceberg/`, generado con `npm run render:descent` a partir de la escena 3D que ya tiene el repo: sin IA, sin servicios externos y sin coste. El descenso se filma frame a frame en Chrome headless y se codifica con ffmpeg. Presupuesto de peso: los 74 MB del GLB fueron el motivo del rediseño anterior y no se pueden repetir (hoy el conjunto pesa 4,3 MB).

| Fichero | Contenido | Tope |
|---|---|---|
| `descent-1600.mp4` | 15 s, 24 fps, 360 frames, 1600×900, H.264, GOP 48, sin audio, `+faststart` | 6 MB |
| `descent-960.mp4` | el mismo a 960×540 (ruta `lowPower`) | 2,5 MB |
| `hero.webp` | el frame 0 a 2400×1350 | 400 KB |
| `hero-cutout.webp` | el mismo frame con solo el hielo emergido sobre transparencia | 300 KB |
| `floes.webp` | hoja de sprites: dos témpanos sobre transparencia, marco de 1200×678 | 150 KB |
| `plate-1.webp` … `plate-5.webp` | el frame exacto de cada estación a 2400×1350 | 350 KB c/u |

Hero y plates no son recreaciones: son el mismo frame del vídeo renderizado a más resolución, así que el relevo plate ↔ canvas (§14) casa píxel a píxel.

### 3.1 El render (`scripts/render-descent/`)

- **`render.mjs`** orquesta. Empaqueta `harness.tsx` con esbuild, lo sirve en `127.0.0.1:4747` (`--port` para cambiarlo) y lo abre en Chrome headless con ANGLE sobre Vulkan; sin GPU cae a llvmpipe y tarda el doble, pero sale igual. Recibe por POST cada frame (JPEG 2400×1350 al 95 %), los stills (WebP al 92 %) y `calibration.json`. Después codifica los dos MP4 con libx264 (`-preset slow`, CRF 18 y 20, subiendo de 2 en 2 hasta entrar en el tope) y copia los assets a `public/iceberg/` y la calibración a `src/lib/iceberg-descent.calibration.json`. Requisitos: `google-chrome` (o `$CHROME`) y `ffmpeg` con libx264.
- **`harness.tsx`** es lo que corre en el navegador. El plató es la escena del journey (`ProceduralIceberg`, `DepthAtmosphere`, `LightShafts`, `SeaSurface`, `MarineSnow`, `UnderwaterDistortion`) con `frameloop="never"` y `advance(i/24)`. El reloj es determinista: con la misma semilla, dos renders en la misma máquina dan los mismos bytes. Añade lo que la web no podría costear en tiempo real:
  - cielo y agua con degradado;
  - facetas iluminadas en el hielo sumergido (bajo el agua el material de transmisión se queda en una mancha plana);
  - MSAA ×4 y un bloom que no quema el cielo.

  No hornea viñeta ni grano: los pone `.atmo` (§12.1) por encima, y el grano dentro del vídeo arruina la compresión.
- **`path.ts`** es el guion de cámara, puro:
  - **Hero (frame 0):** a ras de agua (y 1,85; z 13,5) mirando a la punta, con cielo libre encima para el titular.
  - **Estaciones (`STATION_FRAMES = [93, 151, 208, 266, 323]`):** la cámara mira al centro de la franja de cada nivel (`LEVEL_Y_RANGE`) desde una distancia que se acorta con la profundidad (de 11 a 5,4, porque el hielo se estrecha y la niebla se espesa). Va desplazada en lateral para que el eje del iceberg caiga a 0,4–0,42 NDC: la pared de hielo llena la mitad derecha y la izquierda queda libre para el texto.
  - **Final (frame 359):** por debajo de la punta sumergida, mirando a la oscuridad.
  - Entre claves, smoothstep: la cámara llega parada a cada estación, que es donde la web congela el vídeo.
  - `atmosphereAt(vt)` vale exactamente (n−1)/4 en la estación n, así que cada parada tiene el aspecto de su nivel en el journey 3D. El cambio de paleta del primer tramo se concentra en el cruce del agua.
  - El iceberg gira 0,45 rad a lo largo del descenso: paralaje sin mover la cámara.
- **Semilla:** el ruido del iceberg sale de `--seed` (12 por defecto). `npx tsx scripts/render-descent/probe-seeds.ts` lista las semillas con buena punta y hielo de sobra en las cinco estaciones.

```bash
npm run render:descent                                  # completo: ~45 s de render + ~1 min de codificación
npm run render:descent -- --frames 0,93,151,208,266,323 # solo esos frames, para revisar encuadres
npm run render:descent -- --skip-render                 # recodificar y publicar sin volver a filmar
```

La salida temporal va a `node_modules/.cache/render-descent/` (`--out` para cambiarla): `frames/`, `stills/` y `preview/`, con cada estación y sus regiones dibujadas y la máscara del hero.

### 3.2 Calibración generada

El arnés mide sobre máscaras del hielo (el mismo témpano pintado en blanco sobre negro, con la cámara del frame) y escribe el JSON. `iceberg-descent.ts` lo importa y lo reexporta tipado como `DESCENT_CALIBRATION`. Todas las coordenadas están en el marco de referencia 1600×900. Extracto:

```jsonc
{
  "frameW": 1600, "frameH": 900, "frames": 360, "seed": 12,
  "stationFrames": [93, 151, 208, 266, 323],
  "plateauVt": [0.259053, 0.420613, 0.579387, 0.740947, 0.899721],
  "waterlineVt": 0.3505,
  "peakY": 372,
  "cutoutMask": [28.5, 31, 66.4, 68.9],   // %: transparente, opaco, opaco, transparente
  "hud": [847, 507],
  "focusX": [1148, 1157, 1170, 1164, 1169],
  "regions": {
    "landscape": { "1": [[1120,360], [1046,420], [994,438], …] /* 27 vértices */, "2": [[832,150], [826,162], …], … },
    "portrait":  { "1": [[978,440], [976,734], …], … }
  },
  "floeCrops": { "fl1": [29, 203, 503, 245], "fl3": [667, 187, 500, 278] }   // x, y, w, h en el marco de 1200×678
}
```

- `plateauVt[n] = stationFrames[n] / 359`: `frameIndex(P_n)` (§7) cae exactamente en el frame que se midió.
- `waterlineVt`: el instante en que la cámara cruza `SEA_LEVEL_Y`, por bisección sobre el guion.
- `peakY`, `cutoutMask` y `hud`: sobre la máscara del hielo emergido en el frame 0. `hud` es un punto de la cara iluminada de la cúpula, al 62 % del ancho y del alto de su caja.
- `regions.landscape[n]`: el hielo visible dentro de la ventana segura x 800–1470, y 150–790 (mitad derecha, lejos del texto, del raíl y de los bordes), recorrido por filas cada 6 px y encogido 26 px por los lados. En el nivel 1 solo cuenta el hielo emergido. Cuando la pared llena la ventana, la región sale rectangular: es lo esperado.
- `focusX[n]`: la mediana del centro del hielo entre y 300 y 800.
- `regions.portrait[n]`: lo mismo dentro de la franja visible de un 390×844 (`focusX ± 208`), entre y 440 y 830, encogido 14 px.
- `floeCrops`: la caja del alfa de cada témpano en `floes.webp`, con 6 px de margen.

### 3.3 Herramienta de comprobación

Ya no hay que medir a mano, pero sí comprobar. Con `?calibrate=1` **y solo** si `process.env.NODE_ENV === "development"`, superpón el índice de frame, `sp` y `vt`, y dibuja las regiones y el ancla del HUD en un SVG sobre `.camD`. Esta herramienta no puede llegar al bundle de producción.

## 4. Tokens de estilo

Se definen en la raíz `.descent`, no en `:root`, para no contaminar el resto del sitio.

```css
.descent {
  --ink:#0a1628; --ink2:#1a3a5c;          /* labelColor / subtitleColor del nivel 1 */
  --sky:#b6d5e8; --ice:#e4f4ff;           /* bgColor / iceColor del nivel 1 */
  --glint:#8fd8ff; --glint-deep:#1f6f9c;  /* acento glaciar: hover, gráfica, flecha de tarjeta */
  --glass-light:rgba(234,246,255,.72); --glass-dark:rgba(4,9,16,.45);
  --line-light:rgba(10,22,40,.15);      --line-dark:rgba(255,255,255,.2);
  --serif:var(--font-sans);  /* EB Garamond, ya cargada con next/font */
  --mono:var(--font-mono);   /* Geist Mono */
}
```

- No se añade ningún acento ajeno al iceberg: el lima de Mossline lo sustituye el **contraste por nivel**. Sobre el cielo, tinta oscura; bajo el agua, el `labelColor` claro del nivel.
- `.mono`: `var(--mono)`, mayúsculas, `letter-spacing:.14em`, 11px.
- `.chip`: inline-flex, centrado, alto 22px, `padding:0 9px`, radio 2px, mono 10.5px, `letter-spacing:.16em`, mayúsculas. Dos variantes:
  - `.chip--surface`: fondo `var(--ink)`, texto `var(--ice)` (sobre cielo y hielo).
  - `.chip--deep`: fondo `var(--ice)`, texto `var(--ink)` (bajo el agua).
- Titulares en serif con peso 500 y `letter-spacing:-.02em`. El `-.045em` de Inter Tight destroza la Garamond.
- `ICEBERG_LEVELS` gana el campo `dotColor`, que se mueve desde `LEVEL_DOT_COLOR` de `IcebergMesh.tsx` con los mismos valores: 1 `#1a5a80`, 2 `#3578a0`, 3 `#5098c0`, 4 `#7ab8de`, 5 `#a8d4f0`. `name` y `subtitle` dejan de leerse de `constants.ts` y pasan a i18n (§16): hoy el nombre del nivel sale en inglés también en `/es/`.

## 5. Escenario

- **`#story`:** `position:relative; height:1200vh`.
- **Stage:** `position:sticky; top:0; height:100vh; overflow:hidden; background:#b6d5e8`. Dentro, por orden de apilado:
  1. **`.cam`** (`position:absolute; inset:-9% -3% -3%; will-change:transform`), que contiene:
     - `<canvas id="cv">` a caja completa.
     - `<img class="plate">`: hero y plates de estación. Se posiciona en px con `coverFit` (§6), sin `object-fit`, para que case píxel a píxel con el canvas.
     - `.mist` (§9.1).
  2. `<video>` oculto: 2×2 px, `opacity:0`, `pointer-events:none`, **dentro del viewport** (Chrome Android pausa los vídeos fuera de pantalla).
  3. `<canvas class="snow">` (§12.3).
  4. `.atmo`: viñeta y grano (§12.1).
  5. `.murk`: banco de bruma y turbidez (§9.2).
  6. **L0:** bloque del titular del hero.
  7. **`.cam.camF`**: el recorte frontal (`hero-cutout.webp`) con la misma inset que `.cam`, `visibility:hidden` al inicio y sin eventos de puntero. Máscara horizontal `linear-gradient(90deg, transparent a%, #000 b%, #000 c%, transparent d%)` con los cuatro valores de `cutoutMask`, también con prefijo `-webkit-`.
  8. Témpanos `.floe.fl1` y `.floe.fl3` (§8.5).
  9. **`.cam.camD`**: la capa de dots. Misma inset y **misma transformación** que `.cam`, así que los dots se mueven pegados al hielo.
  10. **L1** (HUD, pie y pista del hero), **L2** (visión), **L3** (las cinco estaciones), **L4** (fin del descenso), `.splash` (§12.4).
  11. `ClassifiedPanel`, `ScrollDepthIndicator`, `ScrollToTopButton`.
- **Cada `.layer`:** `position:absolute; inset:0; pointer-events:none`; los hijos interactivos vuelven a `pointer-events:auto`.
- Se conserva lo que hoy hace `IcebergJourney`: ocultar la barra de scroll y forzar el footer a `#0a1628` mientras la ruta esté montada, restaurando ambos al desmontar.
- No hay barra `.prog`: el progreso lo muestra `ScrollDepthIndicator`.

## 6. Caché de frames y canvas

El vídeo no se busca en vivo (`seek`): se reproduce una vez al cargar, cada frame se guarda como blob JPEG y el canvas pinta el frame cacheado que toque según el scroll.

- **Constantes:** `FPS=24`, `STEP = lowPower ? 2 : 1`. Fuente: `descent-960.mp4` si `lowPower`; si no, `descent-1600.mp4`. Canvas de captura: 1600×900 (960×540 en `lowPower`).
- **Arranque.** Asigna `video.muted = true` y `video.defaultMuted = true` **por propiedad** antes de `play()`: React no refleja `muted` en el DOM y sin eso el autoplay falla. Con `loadeddata` (o enseguida si `readyState>=2`): `NF = max(2, round(duration*24))` y `frames = new Array(NF)`.
- **Frame 0 primero:** se pinta en el canvas de captura y se guarda con `toBlob("image/jpeg", .9)` en `frames[0]`; después, `drawWant()`. Del frame 0 depende el relevo del hero.
- **Con `requestVideoFrameCallback`:** `playbackRate = 2`. En cada callback, `i = min(NF-1, round(mediaTime*24))`; si `i>0`, `i % STEP === 0 || i === NF-1` y no está cacheado, se captura con calidad .86. Si `i` es el frame buscado, `drawWant()`. Se vuelve a registrar hasta `ended`.
- **Huecos.** Tras `ended` (o si no hay rVFC), recorre los índices que falten con `currentTime = min(i/24, duration-.01)` y captura en cada `seeked`.
- **Modo plates (§18)** si: `play()` rechaza, no llega `loadeddata` en 5000 ms, `navigator.connection?.saveData` es true o hay `prefers-reduced-motion`. En los dos últimos casos el vídeo ni se descarga.
- **`coverFit(boxW, boxH, focusX)`** (pura, en el lib), en coordenadas de referencia 1600×900: `s = max(boxW/1600, boxH/900)`, `DW = 1600*s`, `DH = 900*s`, `dx = clamp(boxW/2 - focusX*s, boxW - DW, 0)`, `dy = (boxH - DH)/2`. La usan los tres que tienen que coincidir: el dibujo del canvas (multiplicado por el DPR), la posición de la plate y la proyección de los dots.
- **Canvas:** el backing store es `clientWidth × clientHeight × min(devicePixelRatio, lowPower ? 1 : 1.5)` y se recalcula en `resize`.
- **`drawWant()`:** si no hay un dibujo en curso, busca el frame cacheado más cercano a `want` (±k hacia fuera). Si cambia el frame o el layout (`resize`, `focusX`), hace `createImageBitmap(blob)`, lo pinta con `coverFit` (`focusX` interpolado según §7), guarda `shown`, cierra el bitmap y repite si `want` cambió entretanto.
- **Al desmontar:** cancela rVFC y rAF, pausa el vídeo, vacía `src` y suelta los blobs (`frames.fill(undefined)`).

## 7. Mapa scroll → vídeo

`vt` (0…1) es el tiempo normalizado del vídeo. El scrub es **lineal a tramos con easing dentro de cada tramo**, y las estaciones son tramos planos: el vídeo se congela.

```ts
const [P1, P2, P3, P4, P5] = DESCENT_CALIBRATION.plateauVt;
export const KEYS = [
  [0.000, 0], [0.050, 0],      // frame 0 quieto: relevo del hero
  [0.200, P1], [0.290, P1],    // inmersión → estación 1 (sobre el agua)
  [0.370, P2], [0.460, P2],    // cruce de la línea de flotación → estación 2
  [0.510, P3], [0.600, P3],
  [0.650, P4], [0.740, P4],
  [0.790, P5], [0.860, P5],
  [0.920, 1],  [1.000, 1],     // último hundimiento hacia el negro
] as const;
```

- `scrub(sp)`: localiza el tramo `[sp_i, sp_{i+1}]` y devuelve `lerp(v_i, v_{i+1}, ease(seg(sp, sp_i, sp_{i+1})))`.
- `frameIndex(vt) = round(vt*(NF-1))`, redondeado al múltiplo de `STEP` más cercano. `F_n = frameIndex(P_n)` es el frame de la estación n.
- **Estaciones** `[p0, p1]`: 1 `[.20,.29]`, 2 `[.37,.46]`, 3 `[.51,.60]`, 4 `[.65,.74]`, 5 `[.79,.86]`.
- `levelAt(sp)`: 1 si `sp<.33`, 2 si `<.485`, 3 si `<.625`, 4 si `<.765` y 5 en adelante.
- `jumpProgress(n) = p0_n + .015`. `ScrollDepthIndicator` salta a `story.offsetTop + jumpProgress(n) * (story.offsetHeight - innerHeight)`: instantáneo con movimiento reducido y `smooth` en el resto.
- `depthAt(sp)`, continuo de 1 a 5 para la atmósfera: vale n durante la estación n e interpola linealmente en los tránsitos (1→2 en `.29–.37`, 2→3 en `.46–.51`, 3→4 en `.60–.65` y 4→5 en `.74–.79`).
- `focusX` actual: el de la estación durante su meseta, interpolado en los tránsitos y 800 en el hero.
- Bajo el agua: `vt >= waterlineVt`.

## 8. Hero (L0 y L1)

### 8.1 Titular `.hero-copy` (L0)

- Absoluto, `left:0; right:0`, texto centrado.
- Un `.chip--surface` con «{count} files · 5 levels».
- `h1` con una sola línea enmascarada: serif 500, `line-height:.92`, `letter-spacing:-.02em`, `margin-top:18px`, color `var(--ink)`. La envoltura de la línea es `display:block; overflow:hidden; padding-bottom:.08em; white-space:nowrap` (las descendentes de la Garamond necesitan más aire). El span interior parte de `translateY(105%)` y hace `rise` hasta `none` en 1.1 s con `cubic-bezier(.2,.8,.2,1)`.

### 8.2 `layoutHero()`

Se ejecuta al cargar, en `resize` y tras `document.fonts.ready`. Coloca los picos sobre la mitad inferior de las letras con cualquier proporción de pantalla:

1. `bw = W*1.06`, `bh = H*1.12`, `k = max(bw/1600, bh/900)`.
2. `peakTop = -.09H + (bh - 900k)/2 + peakY*k + .06H` (`.06H` es el reposo de cámara, §14).
3. `fs = min(112, 78k)` px; si la línea ocupa más del 86 % del viewport, se reduce `fs` hasta que quepa.
4. `top` del bloque = `peakTop + .5*fs - alturaDelBloque`.

Por debajo de 768px se borran los valores en línea, se deja partir la línea y manda el CSS: `top:12.5vh`, tamaño `clamp(40px,9vw,72px)`.

### 8.3 HUD (L1)

Anclado en `DESCENT_CALIBRATION.hud` (coordenadas de referencia sobre la cara iluminada de la cúpula) y proyectado con `coverFit` igual que los dots (§11.3), de modo que no se despega del hielo con ninguna proporción de pantalla:

- Cruz de 22px de `var(--ink)` (dos líneas de 1px), 44px a su izquierda, `top:4px`.
- Un `.chip--surface` con «Level 1 / 5».
- Un `pre` en mono 11px, `letter-spacing:.12em`, `line-height:1.65`, color `var(--ink)`, `text-shadow:0 0 10px rgba(228,244,255,.9)` y `margin-top:12px`:

  ```
  FILES   66
  ACCESS  PUBLIC
  ```

  (66 es el recuento real, no un literal.)
- Marco de esquinas: borde 1px `rgba(10,22,40,.55)`, desplazado -8px a izquierda y arriba, -14px a la derecha y -10px abajo, con `clip-path` para que solo se vean marcas de 14px en las esquinas.

### 8.4 Pie y pista (L1)

- **Pie** (abajo a la izquierda, `left:34px; bottom:34px`): `padding-left:16px`, borde izquierdo de 2px `var(--ink)`; mono 11.5px, `line-height:1.75`, `letter-spacing:.13em`, mayúsculas, color `var(--ink2)`. Texto en tres líneas (§16).
- **Pista** (`right:34px; bottom:36px`): mono 11px, `.16em`, `var(--ink2)`, «SCROLL TO DESCEND». La precede un círculo de 20px (borde 1.3px) con un chevrón que baja 2px y vuelve cada 1.6 s. Comprueba que no choca con `ScrollToTopButton`.

### 8.5 Témpanos (los «rocks» de Mossline)

- Markup: `.floe` (`position:absolute; overflow:hidden`) › `.bob` (inset 0) › `<img>`, recortado de `floes.webp` con las cajas de `floeCrops`. Para un recorte `x,y,w,h`, la imagen es absoluta con `max-width:none`, `width: 1200/w*100%`, `left: -x/w*100%` y `top: -y/h*100%`.
- **`.fl1`:** `left:3%; top:68%; width:9vw`, `aspect-ratio` w/h de su recorte; data `x -.4, y .8, depth 1.3`.
- **`.fl3`:** `left:79%; top:71%; width:15vw`; data `x 1, y .7, depth 1.8`.
- **Balanceo:** `.bob` hace `bob` 7 s ease-in-out infinite alternate, de `translateY(-.8%) rotate(-.8deg)` a `translateY(1%) rotate(.9deg)`. `.fl1` dura 6 s; `.fl3`, 8.5 s con -3 s de retardo.
- **Paso junto a cámara:** `fp = seg(sp,.03,.18)`, `fe = fp²`. Transform `translate3d(x*fp*70 + sx*-24*d vw, y*fp*60 + sy*-16*d vh, 0) scale(1+fe*1.6*d)`, filtro `blur(fe*5*d px)`. Se ocultan cuando `fp` llega a 1.

## 9. Bruma y turbidez

### 9.1 `.mist` (dentro de `.cam`, solo sobre el agua)

`inset:-10%` con dos radiales: `40% 30% at 20% 80%` de `rgba(234,246,255,.55)` a transparente al 70 %, y `35% 25% at 85% 30%` de `rgba(234,246,255,.4)` a transparente al 70 %. Animación `drift` 18 s ease-in-out infinite alternate hasta `translate3d(4%,-2%,0)`. Opacidad `1 - seg(sp,.30,.34)`.

### 9.2 `.murk` (el banco de niebla de Mossline, uno por estación)

Mantiene limpio el fondo del texto de la izquierda. Sobre el agua es bruma marina; debajo, agua turbia del color del nivel.

- **Caja:** `left:-8vw; top:-6vh`, 56vw × 60vh, oculta hasta que haga falta. Máscara `radial-gradient(ellipse 52% 48% at 46% 46%, #000 44%, rgba(0,0,0,.7) 64%, transparent 100%)`, también con prefijo `-webkit-`.
- **m0:** `radial-gradient(60% 55% at 40% 45%, var(--murk-a), var(--murk-b) 60%, var(--murk-c))`, `blur(10px)`.
- **m1:** `inset:-20%`, `background: var(--murk-hi)`, `mask-image` con un SVG en data-URI de ruido fractal (700×460, `feTurbulence type=fractalNoise baseFrequency="0.006 0.014" numOctaves=3 seed=4`; la `feColorMatrix` deja el alfa en `1.4·R - .7`). Opacidad .55, `blur(14px)`, animación `fogA` 26 s alternate hasta `translate3d(6%,3%,0) scale(1.08)`.
- **m2:** igual con `baseFrequency="0.004 0.009"`, 4 octavas, `seed=11` y alfa `1.6·R - .55`. Opacidad .9, `blur(8px)`, `fogB` 19 s alternate hasta `translate3d(-7%,-2%,0) scale(1.12)`.
- **Colores**, escritos por el controlador como variables CSS:
  - Estación 1 (bruma): `--murk-a:#cfe0ec; --murk-b:#c3d8e6; --murk-c:#b9d2e3; --murk-hi:#e4f0f8`.
  - Estaciones 2–5 (turbidez), con `bg` = `bgColor` interpolado por `depthAt(sp)`: `a = bg`, `b = mix(bg, #000, 10%)`, `c = mix(bg, #000, 18%)`, `hi = mix(bg, #fff, 12%)`.
- **Por frame:** para cada estación, `fg_n = ease(seg(sp, p0-.05, p0)) * (1 - ease(seg(sp, p1, p1+.03)))`; se usa `fg = max(fg_n)`. Visibilidad y opacidad = `fg`. Transform `translate3d((fg-1)*18 + sx*-10 vw, sy*-6 px, 0)`, así entra rodando desde la izquierda.

## 10. Visión (L2, durante la inmersión)

- **Bloque:** centrado en 50 %/50 % (`translate(-50%,-50%)`), `width:min(820px,90vw)`, texto centrado, color `var(--ink)`. Sobre el cielo claro el texto es oscuro con halo claro, no blanco con sombra oscura como en Mossline.
- **Contenido:**
  - Un `.chip--surface` «Below the waterline».
  - Un `h2` con cada palabra en su propio span inline-block, en tres líneas (§16). Estilo: serif 500, `clamp(36px,4.8vw,76px)`, `line-height:1`, `letter-spacing:-.02em`, `margin:18px 0 20px`, `text-shadow: 0 0 30px rgba(228,244,255,.85), 0 1px 2px rgba(228,244,255,.6)`.
  - Un párrafo serif de 17px, `line-height:1.45`, con la misma sombra.
- **Por frame:** `vIn = seg(sp,.07,.13)`, `vOut = seg(sp,.16,.19)`.
  - Palabra i: `k = clamp(vIn*1.6 - i*.08)`; transform `translate3d(0, (1-k)*30 - vOut*60 px, 0)`, `blur((1-k)*12 + vOut*14 px)` y opacidad `k*(1-vOut)`.
  - Chip y párrafo: opacidad `clamp(vIn*2-.6)*(1-vOut)` y subida de `-vOut*50px`.

## 11. Estaciones y dots (L3 + `.camD`)

Este es el núcleo del evolutivo. Hay una estación por nivel. Cada una tiene su bloque de texto en L3 y su grupo de dots en `.camD`.

### 11.1 Texto de la estación

`.station[data-level=n]`:

- **Posición:** `left:34px; top:14vh; width:min(560px,86vw)`.
- Chip «Level {n} / 5 · {count} files»: `.chip--surface` en el nivel 1 y `.chip--deep` del 2 al 5.
- `h2` con el nombre del nivel (Surface…Abyss): serif 500, `clamp(40px,4.4vw,68px)`, `line-height:.95`, `letter-spacing:-.02em`, `margin:14px 0 6px`, color `labelColor` del nivel.
- Debajo, la clasificación del nivel (`iceberg.levels.n`) en mono 11px, `.14em`, mayúsculas, color `subtitleColor`.
- Párrafo `.lead` partido en spans de palabra: serif `clamp(20px,1.9vw,28px)`, `line-height:1.2`, color `labelColor`, `margin-top:16px`. Sombra: en el nivel 1, `0 0 24px rgba(228,244,255,.85)`; del 2 al 5, `0 1px 18px rgba(4,9,16,.7)`.
- Mientras hay un dot señalado (hover, foco o selección), el texto de la estación baja su opacidad al 25 % (transición de .3 s) para dejar paso al expediente.

**Por frame** (estación n, meseta `[p0,p1]`):

- `tIn = seg(sp, p0-.03, p0+.035)`, `tOut = seg(sp, p1-.02, p1+.005)`.
- Chip, `h2` y clasificación: opacidad `clamp(tIn*2-.2)*(1-tOut)`, `translateY((1-tIn)*24 - tOut*40 px)` y `blur((1-tIn)*8 + tOut*10 px)`.
- Palabra i de `count`: `k = clamp(tIn*2.2 - i/count*1.2)`; opacidad `(.15+.85k)*(1-tOut)` y `blur((1-k)*6 + tOut*10 px)`.
- `visibility:hidden` cuando todo vale 0.

### 11.2 Colocación de los dots (pura y testeada)

`placeDots(ops, region, minDist, seed)` devuelve `Map<id, {fx, fy}>` en coordenadas de referencia:

- Muestreo Poisson-disc (Bridson) dentro del polígono `regions[orientation][n]`, sembrado con `seededRandom("level-" + n)`. Mueve `seededRandom` desde `src/lib/iceberg-geometry.ts` al nuevo lib.
- `minDist`: 70 en `landscape` y 46 en `portrait` (unidades de referencia). Si tras `30·count` intentos no caben todos, se relaja un 10 % y se reintenta. El test (§20) exige que el contenido real quepa **sin** relajar.
- **Asignación:** las operaciones ordenadas por `sourceCount` descendente y luego por `id` se reparten sobre los puntos ordenados por distancia al centroide de la región. Las mejor documentadas quedan en el centro.
- `orientation = boxW >= boxH ? "landscape" : "portrait"`. Se memoiza por `(nivel, orientación)` y se recalcula al cambiar de orientación.

### 11.3 Proyección

Para la caja de `.camD` (`BW×BH`) y `focusX_n`: `{s, dx, dy} = coverFit(BW, BH, focusX_n)`, con `left = dx + fx*s` y `top = dy + fy*s` en px. Se recalcula solo en `resize`. Como el vídeo está congelado durante la meseta y `.camD` lleva la misma transformación que `.cam`, los dots no necesitan seguimiento por frame. Fuera de su meseta están a escala 0.

### 11.4 Anatomía del dot

Cada dot es un `<button class="hs">` con `aria-label` = «{título} — {nombre del nivel}».

- **Punto:** círculo de 18px con fondo `dotColor` del nivel, borde 1px `rgba(255,255,255,.75)` y `box-shadow:0 0 0 3px rgba(4,9,16,.18)`. Lleva una cruz centrada (dos barras de 8×1.4px): blanca en los niveles 1–3 y `var(--ink)` en los 4–5.
- **Latido:** `ping` de 2.4 s infinito, de `box-shadow 0 0 0 0` con `dotColor` al 60 % a `0 0 0 14px transparent` en el 70 %. `animation-delay: -((i*0.37) % 2.4)s`, para que no laten todos a la vez.
- **Nivel 5:** además `filter: drop-shadow(0 0 8px dotColor)` (bioluminiscencia).
- Zona de toque de al menos 40px con un pseudo-elemento.
- **Etiqueta** (a la derecha, a 10px; variante a la izquierda si `placeLabels` la gira): serif 15px, `line-height:1.15`, en una línea con elipsis y `max-width:220px`; `padding:5px 9px`, radio 3px, `backdrop-filter:blur(8px)`.
  - Nivel 1: fondo `var(--glass-light)`, texto `var(--ink)`, borde 1px `var(--line-light)`.
  - Niveles 2–5: fondo `var(--glass-dark)`, texto `labelColor`, borde 1px `var(--line-dark)`.
- **Meta** en un `em` oculto (`max-height:0`), que se abre a 18px en hover, foco o `.on` (.45 s): mono 9.5px, `.14em`, mayúsculas, color `subtitleColor`, con «{era} · {status}» traducidos con `enums`.
- **Hover/foco:** escala del punto 1.15 y etiqueta opaca.

### 11.5 Etiquetas sin solapes

`placeLabels(dots, viewport, avoidRects)` es pura. Recorre los dots por orden de prominencia, prueba la etiqueta a la derecha y luego a la izquierda, y la acepta si no pisa otras etiquetas ni dots (con 6px de margen), queda dentro del viewport con 24px de margen y no invade el bloque de texto de la estación. Las etiquetas rechazadas solo se ven en hover, foco o `.on`. Se recalcula en `resize` y después de `document.fonts.ready`. En `portrait` no se muestran etiquetas en reposo, solo al seleccionar.

**Por frame:** dot i (en orden de prominencia) de una estación con `count` dots: `δ = .03/count`, `k = seg(sp, p0 + i*δ, p0 + i*δ + .015)`, transform `translate3d(sx*-8px, sy*-6px, 0) scale(k*(1-tOut))`. La etiqueta sigue la misma opacidad. Los grupos que no son de la estación activa llevan `inert`.

### 11.6 Interacción (misma semántica que hoy)

- `pointerenter`/`focus` → `setHoveredOperation(id)`; `pointerleave`/`blur` → `null`.
- **Dispositivo con hover:** el clic (o Enter/Espacio) navega a `/${locale}/catalog/${slug}` con `router.push`.
- **`noHover`:** el primer toque hace `setSelectedOperation(id)` y añade `.on` (solo uno a la vez); el segundo toque sobre el mismo dot navega; un toque en el vacío limpia la selección. Escape limpia en todos los casos.
- Solo se tabulan los dots de la estación activa.
- **`ClassifiedPanel`** se conserva y se recoloca:
  - Escritorio: abajo a la izquierda (`left-6 md:left-12 bottom-24`), donde antes estaba `LevelLabel`. Los dots ocupan la derecha y el raíl el borde derecho.
  - ≤767px: hoja inferior (`left:12px; right:12px; bottom:12px; max-height:46vh; overflow:auto`). Mientras está abierta, el texto y los demás dots bajan al 35 %.

## 12. Atmósfera

Sustituye a `PostFX`, `DepthAtmosphere`, `MarineSnow` y `LightShafts`. Los parámetros salen de `ICEBERG_LEVELS` interpolados con `depthAt(sp)`.

### 12.1 `.atmo`

- **Viñeta:** `radial-gradient(ellipse 120% 90% at 50% 45%, transparent 52%, rgba(4,9,16,var(--vig)) 100%)`, con `--vig = vignette*.8` (de .32 a .9 en `constants.ts`).
- **Grano:** un `::after` con una tesela SVG de 256px (`feTurbulence fractalNoise baseFrequency=".9" numOctaves=2 stitchTiles=stitch`), `mix-blend-mode:overlay` y opacidad `grain*3`. Animación `grain` de .9 s `steps(4)` desplazando `background-position`, apagada con movimiento reducido y en `lowPower`.

### 12.2 Color de fondo

El `background` del stage sigue el `bgColor` interpolado: es lo que se ve si un frame tarda.

### 12.3 Nieve marina (`.snow`, canvas a DPR 1)

- Solo bajo el agua. `N = round(particleDensity * (lowPower ? 50 : 140))`.
- Radio de .6 a 1.8px, color `rgba(220,235,255,α)` con α entre .15 y .5, deriva horizontal de ±4 px/s y vertical de -6 a -14 px/s.
- Acoplada al descenso: cuando `vt` aumenta, todas suben `Δvt*H*2.2` px.
- Se reciclan por los bordes y el canvas no se pinta mientras está oculto.

### 12.4 Cruce de la línea de flotación (`.splash`)

`w = seg(vt, waterlineVt-.012, waterlineVt+.012)`. Una banda `linear-gradient(0deg, transparent, rgba(234,246,255,.9) 50%, transparent)` de 40vh barre de abajo arriba con `translateY((1-w)*140% - 20%)` y opacidad `sin(π·w)*.55`.

## 13. Fin del descenso (L4)

- **Titular `.cred`:** `left:34px; top:13vh; max-width:420px`; serif `clamp(26px,2.4vw,36px)`, `line-height:1.08`, `letter-spacing:-.015em`, color `#e8f0ff`, sombra `0 1px 18px rgba(4,9,16,.8)`. Encima, en su propia línea (`display:flex; width:max-content`), un `.chip--deep` «✕ End of the descent».
- **Tarjeta:**
  - Caja: `left:38%; top:38vh`, 260px de ancho, `padding:18px`, radio 6px, fondo `rgba(16,40,64,.32)`, borde 1px `rgba(255,255,255,.2)`, `backdrop-filter: blur(16px) saturate(1.2)`, color `#e8f0ff`. El padre lleva `perspective:1000px`.
  - `h4` «Files on record» (serif 17px, 500).
  - Nota mono 9.5px al 70 % de opacidad: «Psyopedia · {sources} sources».
  - Número grande (serif 52px, 500, `-.02em`) que cuenta de 0 al total de operaciones, seguido de «FILES» en mono 10px.
  - Etiqueta `.chip--deep` «L1 → L5» en posición absoluta, `right:16px; top:96px`.
  - SVG de 220×70: polilínea con el recuento por nivel, `x = 10 + (n-1)*50`, `y = 64 - count/max*54`, trazo `var(--glint)` de 1.6px. Un punto blanco de r 2.4 en cada nivel; el del máximo, de r 3.4 y en `var(--glint)`.
  - Pie mono «L1 · L2 · L3 · L4 · L5».
- **Lista de niveles `.feats`:**
  - Caja: `right:64px` (deja sitio al raíl), `top:30vh`, `width:min(420px,36vw)`, `padding:6px 16px`, radio 6px, fondo `rgba(4,9,16,.45)`, borde 1px `rgba(255,255,255,.14)`, `backdrop-filter:blur(14px)`, color `#e8f0ff`.
  - Cada fila es un `<a href="/{locale}/catalog/?level={n}">` en rejilla `30px 1fr auto 16px` con 8px de separación: índice «01» (al 60 %), «Surface — well-known & declassified», recuento (al 70 %) y «→».
  - Estilo de fila: `padding:11px 0`, regla inferior 1px `rgba(255,255,255,.12)` (ninguna en la última), mono 11px, `.12em`, mayúsculas.
  - Hover/foco: color `var(--glint)`, 6px más de `padding-left` y la flecha 4px a la derecha (.3 s).
- **Por frame:**
  - `sIn = seg(sp,.86,.90)`: opacidad del titular, subida de `(1-sIn)*30px` y `blur((1-sIn)*8px)`.
  - `cIn = ease(seg(sp,.87,.92))`: opacidad de la tarjeta y transform `translate3d(sx*-14px, (1-cIn)*60 + sy*-10 px, 0) rotateY(sx*8deg) rotateX(-sy*8deg)`.
  - Número = `round(total * seg(sp,.88,.94))`.
  - `stroke-dashoffset` de la polilínea: de su longitud total a 0 con `seg(sp,.885,.95)`.
  - Fila i: `k = ease(seg(sp,.88+i*.012,.92+i*.012))`, opacidad `k` y `translateX((1-k)*40px)`.

## 14. Controlador por frame

Un único bucle rAF, pausado con `IntersectionObserver` cuando `#story` sale de pantalla.

- **Helpers** (en el lib): `clamp`, `lerp`, `mix` de colores, `seg(p,a,b) = clamp((p-a)/(b-a))` y `ease` cúbico in-out (`t<.5 ? 4t³ : 1-(-2t+2)³/2`).
- **Progreso:**
  - Bruto: `p = clamp(-storyRect.top / (story.offsetHeight - innerHeight))`.
  - Suavizado: `sp += (p-sp)*(1-.86^(dt/16.7))`, con `dt` limitado a 64 ms; si la diferencia es menor de .0002, `sp = p`. Con movimiento reducido, `sp = p`.
- **Puntero:** `mx,my` = posición del puntero / viewport − .5; `sx,sy` los siguen al 6 % por frame. Con `noHover`, `sx = sy = 0`.
- **Vídeo:** `vt = scrub(sp)`, `want = frameIndex(vt)` y `drawWant()`.
- **Cámara** (`.cam`, `.camF` y `.camD`): `vpush = ease(seg(sp,.05,.20))`. La respiración de cada estación es `b_n = sin(π·seg(sp, p0-.02, p1+.02))*.02` y vale 0 en ambos extremos, así que no da saltos; `breathe = max(b_n)`. Transform `translate3d(-sx*18px, -sy*12 + (1-vpush)*innerHeight*.06 px, 0) scale(1 + .02*(1-vpush) + breathe)`. Es lo que da vida al encuadre mientras el frame está congelado, y los dots respiran con él.
- **Relevo del hero** (sin salto visible):
  - `ho = shown<0 ? 0 : (shown===0 ? seg(sp,.03,.06) : 1)`.
  - La plate del hero y `.camF` reciben opacidad `1-ho` y se ocultan al llegar a 0.
  - El scrub con easing mantiene el frame 0 hasta pasado `sp .06`, así que las dos capas de alta resolución se funden sobre el mismo frame 0 mientras el titular se desenfoca.
- **Plates de estación:** `opacity = shown===F_n ? min(seg(sp,p0,p0+.015), 1 - seg(sp,p1-.015,p1)) : 0`. El `src` de la plate cambia a `plate-n` al acercarse la estación y la siguiente se precarga con `new Image()` en cuanto `sp > p0_n`.
- **Hero:**
  - `h = seg(sp,.015,.07)`.
  - Titular: `translate3d(-sx*10px, -h*80 - sy*6 px, 0) scale(1+h*.12)`, `blur(h*14px)` y opacidad `1-h`.
  - HUD: `translate3d(sx*26px, sy*18 - h*40 px, 0)` y opacidad `1-seg(sp,.015,.06)`.
  - Pie y pista: opacidad `1-seg(sp,.008,.04)`.
  - L0 y L1 se ocultan cuando `h` llega a 1.
- **Atmósfera:** variables CSS (`--vig`, opacidad del grano, `--murk-*`) y fondo del stage a partir de `depthAt(sp)`.
- **Store:** `setScrollProgress(sp)` (el store ya filtra cambios menores de .005) y `setActiveLevel(levelAt(sp))`.
- El resto de capas pasan a `visibility:hidden` cuando su cantidad calculada es 0.

## 15. Panel del archivo (`ArchivePanel`, servidor)

- **Panel `#archive`:** `position:relative; z-index:5; margin-top:-30vh` (sube sobre el final del escenario); fondo `var(--background)` y color `var(--foreground)`, para que respete el tema claro u oscuro; radio `22px 22px 0 0`; `padding:70px 34px 90px`; sombra `0 -30px 60px rgba(4,9,16,.18)`.
- **Cabecera** (flex, `space-between`, alineada abajo, 40px de separación, con salto de línea):
  - Izquierda: chip «The archive» (`.chip--surface` en tema claro, `.chip--deep` en oscuro) y un `h2` «Start where the evidence is»: serif 500, `clamp(36px,4vw,60px)`, `line-height:1`, `-.02em`, `max-width:640px`, `margin-top:20px`.
  - Derecha: párrafo de 16px, `max-width:360px`, color `var(--muted-foreground)`.
- **Tarjetas:** rejilla de 3 columnas (14px de separación, `margin-top:54px`). Cada tarjeta es un `<a>` de 440px de alto, radio 10px, `overflow:hidden`, base `#0a1628`, texto blanco.
  - Fondo: un div con la plate (vía `asset()`) en `background-size:cover`, que escala a 1.07 en hover (1.2 s, `cubic-bezier(.2,.8,.2,1)`).
  - Overlay: `linear-gradient(180deg, rgba(4,9,16,.45), transparent 35%, transparent 55%, rgba(4,9,16,.8))`.
  - Fila superior (18px de margen): etiqueta mono entre corchetes y un círculo de 28px con fondo `var(--glint)` y «→» en tinta, que gira -45deg en hover.
  - Abajo: `h3` serif de 27px, 500, `-.01em`, `line-height:1.05`, y un párrafo de 14px oculto (`max-height:0`) que se abre a 80px en hover o `:focus-visible` (.6 s). Con `hover:none` el párrafo está siempre visible.
  - Inclinación (isla cliente `TiltCard`): en `pointermove`, `perspective(1000px) rotateY(x*6deg) rotateX(-y*6deg)`, con x e y = posición del puntero en la tarjeta − .5. Se resetea al salir. Desactivada con movimiento reducido y con `hover:none`.
  - **Tarjeta 1:** `plate-1`, posición `60% 40%`, `href ?level=1,2`.
  - **Tarjeta 2:** `plate-3`, `50% 50%`, `?level=3`.
  - **Tarjeta 3:** `plate-5`, `50% 30%`, `?level=4,5`.
  - Los textos están en §16 y los recuentos de cada tarjeta son reales.
- **Cifras:** rejilla de 4 columnas, `margin-top:60px`, regla superior 1px `var(--border)`, `padding-top:22px` en cada celda. Números serif de 48px, 500, `-.02em`; etiquetas mono 10.5px, `.14em`, mayúsculas, `var(--muted-foreground)`.
  - Valores: operaciones, fuentes citadas, actores y eras, todos calculados en build y formateados con `Intl.NumberFormat(locale)`.
  - El servidor pinta el valor final (SEO y sin JS). La isla `CountUp` los anima desde 0 la primera vez que el borde superior del panel pasa del 60 % del viewport: 1.6 s con `ease`. Con movimiento reducido no anima.

## 16. Textos (`messages/*.json` → `iceberg.descent`)

El copy es una propuesta: revísalo antes de dar la fase por cerrada. Los saltos `\n` se pintan con `white-space:pre-line`; en los textos que entran por palabras, primero se parte por `\n` y luego por espacios.

| Clave | EN | ES |
|---|---|---|
| `heroChip` | `{count} files · 5 levels` | `{count} expedientes · 5 niveles` |
| `headline` | The Psyop Iceberg | El iceberg de las psyops |
| `hudFiles` / `hudAccess` / `hudPublic` | FILES / ACCESS / PUBLIC | EXPED. / ACCESO / PÚBLICO |
| `caption` | From the well-known\nto the deep conspiracy:\nfive levels of psychological operations. | De lo conocido\na la conspiración profunda:\ncinco niveles de operaciones psicológicas. |
| `scrollHint` | Scroll to descend | Desliza para descender |
| `visionChip` | Below the waterline | Bajo la línea de flotación |
| `visionTitle` | What you remember\nis only the tip\nof the record. | Lo que recuerdas\nes solo la punta\ndel archivo. |
| `visionBody` | Most of the story sits below the waterline.\nScroll down to see how deep the record goes. | Casi toda la historia está bajo la línea de flotación.\nDesliza para ver hasta dónde llega el archivo. |
| `stationChip` | `Level {level} / 5 · {count, plural, one {# file} other {# files}}` | `Nivel {level} / 5 · {count, plural, one {# expediente} other {# expedientes}}` |
| `levelNames.1…5` | Surface · Shallow · Midwater · Deep · Abyss | Superficie · Aguas someras · Aguas medias · Profundidad · Abismo |
| `lead.1` | Operations that reached the press, the hearings and the history books. Documented and declassified — and still easy to forget how far they went. | Operaciones que llegaron a la prensa, a las comisiones de investigación y a los libros de historia. Documentadas y desclasificadas, y aun así es fácil olvidar hasta dónde llegaron. |
| `lead.2` | On the record, rarely remembered. Campaigns that left a paper trail few people ever read. | Constan en los archivos, pero casi nadie las recuerda. Campañas que dejaron un rastro documental que pocos han leído. |
| `lead.3` | What we know came out sideways: leaks, whistleblowers, partial releases. The outline is confirmed; the full picture is not. | Lo que sabemos salió de lado: filtraciones, denunciantes, desclasificaciones parciales. El contorno está confirmado; el cuadro completo, no. |
| `lead.4` | Credible claims, thin evidence. Reported by serious sources and never officially acknowledged. | Acusaciones creíbles con pruebas escasas. Las han publicado fuentes serias y nunca se han reconocido oficialmente. |
| `lead.5` | Where the documents run out and theory takes over. Read these with the sources open. | Donde se acaban los documentos y empieza la teoría. Léelas con las fuentes abiertas. |
| `endChip` | ✕ End of the descent | ✕ Fin del descenso |
| `endTitle` | Five levels of evidence. {count} files on record. | Cinco niveles de evidencia. {count} expedientes en el archivo. |
| `cardTitle` / `cardUnit` | Files on record / FILES | Expedientes en el archivo / EXPED. |
| `cardNote` | `Psyopedia · {count, plural, one {# source} other {# sources}}` | `Psyopedia · {count, plural, one {# fuente} other {# fuentes}}` |
| `archiveChip` | The archive | El archivo |
| `archiveTitle` | Start where the evidence is | Empieza por donde hay pruebas |
| `archiveBody` | Every operation in Psyopedia carries its sources, its era and its level of evidence — so you can tell what is documented from what is only alleged. | Cada operación de Psyopedia lleva sus fuentes, su época y su nivel de evidencia, para que distingas lo documentado de lo que solo se alega. |
| `card1Label` / `card1Title` / `card1Body` | [Levels 1–2 · {count} files] / Documented\noperations / Declassified records, hearings and court cases: the part of the iceberg nobody disputes. | [Niveles 1–2 · {count} expedientes] / Operaciones\ndocumentadas / Archivos desclasificados, comisiones y sentencias: la parte del iceberg que nadie discute. |
| `card2…` | [Level 3 · {count} files] / Leaked & partially\nverified / Leaks, whistleblowers and partial releases: confirmed in outline, still missing pages. | [Nivel 3 · {count} expedientes] / Filtradas y\nverificadas a medias / Filtraciones, denunciantes y desclasificaciones parciales: el contorno está confirmado, faltan páginas. |
| `card3…` | [Levels 4–5 · {count} files] / Alleged &\nunconfirmed / Serious sources, no official acknowledgement. Read them with the sources open. | [Niveles 4–5 · {count} expedientes] / Alegadas y\nsin confirmar / Fuentes serias, ningún reconocimiento oficial. Léelas con las fuentes abiertas. |
| `stats.files` / `sources` / `actors` / `eras` | Files / Sources cited / Actors / Eras | Expedientes / Fuentes citadas / Actores / Épocas |

Se reutilizan los textos que ya existen: `iceberg.levels.n` (clasificación), `iceberg.dossier.*` (panel) e `iceberg.goToLevel` (raíl). `iceberg.title` e `iceberg.subtitle` siguen siendo los de los metadatos.

## 17. Responsive (≤767px, el mismo corte que `useIcebergPreferences`)

- **Témpanos:** `.fl1` a 16vw; `.fl3` a 28vw con `top:74%`.
- **Hero:** el titular parte línea (§8.2). HUD en `left:50%; top:64%`. Pie en `left:18px; right:18px; bottom:76px`. Pista en `right:18px; bottom:24px`.
- **Estaciones:** `left:18px; right:18px; top:10vh`; `h2` en `clamp(34px,10vw,44px)`; `.lead` a 17px.
- **Dots:** regiones `portrait`, sin etiquetas en reposo y zona de toque de 40px.
- **`ClassifiedPanel`:** hoja inferior (§11.6).
- **Fin del descenso:**
  - Titular: `left:18px; top:10vh; max-width:84vw`.
  - Tarjeta: `left:18px; top:34vh`, 210px de ancho.
  - Lista: `left:18px; right:18px; bottom:6vh`, ancho completo, texto de 10px, sin flechas.
- **Archivo:** `padding:50px 18px 70px`, tarjetas en una columna de 340px de alto y cifras en 2 columnas.

## 18. Movimiento reducido y modo plates

El modo plates se activa con `prefers-reduced-motion`, `saveData`, el fallo de `play()` o 5 s sin `loadeddata`.

- No hay canvas ni caché. `.cam` muestra `hero.webp` hasta `sp .17` y luego `plate-{activeLevel}` con un fundido de opacidad de 400 ms, sin transformaciones.
- Los dots usan la misma colocación y la misma interacción: las plates son los frames `F_n`, así que las coordenadas siguen valiendo.
- Sin parallax, sin vuelo de témpanos, sin desenfoques, sin entrada por palabras (cada bloque cambia de opacidad en 300 ms según `activeLevel`), sin latido, balanceo, animación de grano ni nieve.
- El titular está fijo, sin `rise`, y los contadores muestran directamente el valor final.
- El raíl y sus saltos funcionan (saltos instantáneos).
- Si el modo plates entra por un fallo y no por preferencia del usuario, los textos conservan sus animaciones de entrada.

## 19. Qué se conserva y qué se elimina

- **Se conserva:** el mapeo de datos de `page.tsx`, `IcebergOperation` (movido a `types.ts`), `ClassifiedPanel` (recolocado), `ScrollDepthIndicator` (sin `ZoomControls`, saltos con `jumpProgress`), `ScrollToTopButton`, `useIcebergPreferences` y `useIcebergStore` (recortado).
- **Se muda al plató del render** (`scripts/render-descent/scene/`), en un commit aparte y solo cuando el descenso nuevo esté validado: `ProceduralIceberg`, `DepthAtmosphere`, `LightShafts`, `SeaSurface`, `MarineSnow.tsx`, `UnderwaterDistortion` y `levelSampling`, más la parte de `src/lib/iceberg-geometry.ts` que usa el render (`buildIcebergGeometry`, `ICEBERG_SCALE`, `ICEBERG_ORIGIN_Y`, `SEA_LEVEL_Y`, `ICEBERG_CAMERA_FOV`). La web deja de importarlos, pero son la fuente de los assets: si se borran, nadie puede volver a filmar el descenso. Leen `scrollProgress` de `useIcebergStore`, que sigue en `src/`.
  - Comprobación de la mudanza: `npm run render:descent` en la misma máquina antes y después tiene que dejar `git status public/iceberg src/lib/iceberg-descent.calibration.json` sin cambios.
- **Se elimina**, en el mismo commit:
  - `IcebergCanvas`, `IcebergMesh`, `OperationDot`, `LabelDeclutter`, `labelRegistry`, `CausticsLight`, `DriftParticles`, `MouseParallax`, `OceanWater`, `PostFX`, `useScrollCamera`, `ZoomControls`, `LevelLabel`, `useIcebergInteraction`.
  - El código ya muerto: `IcebergScene`, `IcebergClientWrapper`, `IcebergVisualization`, `IcebergZoneLabel`.
  - El resto de `src/lib/iceberg-geometry.ts` y su test (después de mover `seededRandom` al nuevo lib) y `public/textures/waternormals.jpg` si nada lo usa.
- **Dependencias:** `three`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing` y `postprocessing` pasan a `devDependencies` (solo los usa el render). `esbuild`, que hoy llega como dependencia transitiva, se declara en `devDependencies` porque lo importa `render.mjs`. `gsap`, `lenis`, `framer-motion` y `@react-spring/three` se quitan solo si un `grep` confirma que no queda ningún import.
- **Documentación:** actualiza en `CLAUDE.md` la sección «3D Iceberg Visualization» y la descripción de `npm test` (hoy menciona «iceberg geometry»).

## 20. Tests y verificación

**`src/lib/iceberg-descent.test.ts`** (runner de Node vía tsx, como el resto):

- `scrub`: monótona no decreciente, exactamente plana en cada meseta, continua en las claves, `scrub(0)=0` y `scrub(1)=1`.
- `levelAt`: devuelve n dentro de la meseta n; `jumpProgress(n)` cae dentro de la meseta n.
- `coverFit`: cubre la caja (`DW ≥ boxW`, `DH ≥ boxH`) y `dx ∈ [boxW-DW, 0]` para cualquier `focusX`.
- `placeDots`: determinista, coloca todas las operaciones dentro del polígono y respeta las distancias. Con el **contenido real** (`loadContent`), cada nivel cabe en ambas orientaciones sin relajar `minDist`: así se detecta a tiempo que una región se queda pequeña cuando crece el catálogo.
- `placeLabels`: ninguna etiqueta aceptada se solapa con otra.
- **Calibración generada:** `Math.round(plateauVt[n] * (frames - 1)) === stationFrames[n]` (la meseta cae en el frame medido), `waterlineVt` entre `plateauVt[0]` y `plateauVt[1]`, cinco regiones no vacías por orientación con todos sus vértices dentro de 1600×900, cada región vertical dentro de `focusX ± 208`, y `hud` dentro de la caja del recorte (`cutoutMask`) y por debajo de `peakY`.

**`npm run test:export`:** comprueba que existen en `out/` los assets de §3 y que respetan los topes de peso.

**Verificación visual** con la skill `verify`: build sin dev arrancado, servir `out/` con el mismo `NEXT_PUBLIC_SITE_URL` que el build y probar también con basePath (`https://kenserikawa.github.io/psyopedia`) para cazar rutas sin `asset()`. En Chrome DevTools MCP:

- `/en/iceberg/` y `/es/iceberg/` sin errores en consola.
- Capturas en el hero, en cada meseta, en el fin del descenso y en el archivo, a 1440×900, 1280×720 y 390×844.
- Emulación de `prefers-reduced-motion` y de `hover:none`.
- Recuento de frames cacheados y memoria razonable en `lowPower`.

## 21. Fases

| Fase | Entrega | Hecho cuando |
|---|---|---|
| 0 | Assets y calibración (§3) — **hecho**: `npm run render:descent` | Ficheros en `public/iceberg/` dentro de presupuesto y `iceberg-descent.calibration.json` generado. Si cambia el guion de cámara o la semilla, se vuelve a ejecutar |
| 1 | `iceberg-descent.ts` + tests | `npm test` en verde |
| 2 | Escenario, caché de frames, hero con relevo y recorte | Scrub fluido; el relevo del frame 0 no se nota |
| 3 | Estaciones, dots, etiquetas, panel, store y raíl | Los 66 dots aparecen en su nivel, abren su ficha y navegan |
| 4 | Bruma, turbidez, visión, témpanos, nieve, viñeta, grano y cruce del agua | Lectura limpia del texto en las cinco estaciones |
| 5 | Fin del descenso, panel del archivo e i18n completo | EN y ES sin claves sueltas ni textos en inglés en `/es/` |
| 6 | Movimiento reducido, modo plates y móvil | Recorrido completo en 390×844 y con movimiento reducido |
| 7 | Cambio de ruta, borrado del 3D, dependencias y documentación | `npm run lint`, `npm test`, `npm run build` y `npm run test:export` en verde |
