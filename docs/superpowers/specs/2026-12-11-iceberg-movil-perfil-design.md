# Iceberg en móvil: el perfil completo

Fecha: 2026-12-11 · Estado: borrador, pendiente de aprobación · Enfoque elegido: A

## Intención

En el móvil, el descenso de `/[locale]/iceberg` no se lee como un iceberg. Lo que queremos:

- que se entienda **a la primera**: una punta pequeña fuera del agua, una masa enorme debajo y cinco niveles;
- que bajar por él sea **la mejor experiencia móvil posible**.

Para eso, el móvil en vertical deja de enseñar el vídeo y pasa a recorrer un perfil completo del iceberg, renderizado con la misma escena 3D.

### Por qué falla hoy

- **Recorte:** el vídeo es 16:9. Un móvil en vertical (390×844) muestra solo el 26 % central del ancho del frame.
- **Lo que se ve en cada nivel:** las estaciones son una pared de hielo azul o agua, sin forma.
- **Nunca sale entero:** la cámara baja pegada a la pared y en ningún frame aparece el iceberg completo.

### El iceberg real (semilla 12)

La geometría, medida con `buildSilhouette`, ya cuenta la historia que queremos:

| Medida | Valor |
|---|---|
| Altura total | de y = 4,4 a y = −42,6 (47 unidades) |
| Ancho máximo | ~10 unidades, justo en la línea de flotación |
| Forma bajo el agua | una aguja que se estrecha hacia abajo |
| Volumen sobre el agua | **9,6 %** |

## Objetivos

- **Primera pantalla:** en vertical aparece el iceberg completo. Arriba el cielo, después la punta y la línea de flotación, debajo la masa sumergida que baja hasta el abismo, y los cinco niveles marcados.
- **Cada estación:** encuadra su franja del hielo. Los dots quedan sobre el hielo, por debajo del texto de la estación.
- **Saber dónde estás:** un iceberg en miniatura con «estás aquí» sustituye al raíl de profundidad en vertical. Tocar un nivel salta a él.
- **El final:** vuelve a mostrar el iceberg entero, con el número de operaciones de cada nivel junto a su franja.
- **Rendimiento:** más ligero y fluido que hoy en el móvil. No se decodifica vídeo, el scroll va a 60 fps y la imagen se ve nítida en cada zoom.

## No objetivos

- No cambia el escritorio ni el móvil en horizontal: siguen con el vídeo, las plates y la calibración actual.
- El contenido no cambia: niveles, operaciones y textos de las estaciones siguen como están.
- No se usan IA externas ni ilustraciones nuevas: el activo sale del render del repo.

## Antiobjetivos

Sería un fracaso aunque funcione si:

- el perfil parece una zanahoria o una estalactita y no un iceberg;
- se ve borroso o pixelado al hacer zoom en las estaciones;
- pesa más que el vídeo móvil actual (`descent-960.mp4`, 1,0 MB);
- el descenso pierde el tono de informe desclasificado: Plex Mono, hairlines, paleta de `ICEBERG_LEVELS`;
- el iPhone se queda sin memoria por imágenes demasiado grandes.

## Restricciones

- **Sitio estático:** Next.js 16, `output: "export"`, GitHub Pages. Los activos van en `public/iceberg/` y se cargan con `asset()`.
- **Geometría y estilo:** semilla 12, las mismas componentes de hielo (`ProceduralIceberg`, `IceFacets`) y `buildIcebergGeometry(false)`.
- **Tamaño de imagen:** ninguna pasa de ~4 Mpx; Safari en iOS sufre al decodificar imágenes mayores.
- **Zona de la barra del navegador:** se respeta `--fold`. Lo anclado abajo suma la barra del navegador, ya definido en `descent.module.css`.
- **Táctil:** objetivos de 44 px. Se mantiene el comportamiento actual del expediente: el primer toque abre la hoja, el segundo navega y salir de la estación la cierra.
- **Textos:** todos en `messages/{en,es}.json`; el español en sentence case.
- **Proceso:** no hay commit ni push sin pedirlo. Hacer merge a `master` publica el sitio.

## Enfoques considerados

| | Enfoque | Ventaja | Coste |
|---|---|---|---|
| **A (elegido)** | **Perfil renderizado con nuestra escena** y una cámara de scroll sobre él, más un minimapa | Mismo estilo que el escritorio, más ligero que el vídeo y se entiende de un vistazo | Hay que afinar el render: iluminación por profundidad, nitidez y tiras |
| B | Esquema SVG de informe (corte del iceberg) como hero y minimapa, manteniendo el vídeo | Rápido y muy de marca | La imagen principal sigue siendo una pared azul en cada estación |
| C | Ilustración vertical generada con IA | Puede ser espectacular | Difícil de casar con el estilo de polígonos; los dots se colocarían a mano; menos fiable |

El usuario eligió A. Del enfoque B se conserva la idea del minimapa con «estás aquí».

## Diseño

### Cuándo se usa

El modo perfil se activa con `orientation === "portrait"` (ancho < alto), el mismo estado que ya tiene `DescentJourney`. Cubre los móviles en vertical y también las tablets en vertical, donde el recorte del vídeo es igual de pobre.

En horizontal se queda todo como hoy. Al girar el dispositivo se cambia de modo conservando el progreso del scroll.

En modo perfil no se monta el `<video>` ni `FrameCache`. Tampoco se descarga ningún mp4.

### El activo: el perfil del iceberg

Una fase nueva del arnés, `profile`, se ejecuta con `npm run render:descent -- --phase profile`. Esa fase no puede tocar el vídeo, las plates ni `iceberg-descent.calibration.json`.

**Cámara:**
- ortográfica y de perfil (elevación 0°), mirando el iceberg desde el mismo lado que el vídeo;
- el giro del témpano se elige para que la silueta se lea mejor; de partida, el de las estaciones del vídeo.

**Solo el hielo:**
- fondo transparente (alfa);
- el cielo, el mar, el abismo y la línea de flotación se dibujan en código (ver «La cámara en vertical»), así que son nítidos a cualquier zoom y no pesan;
- sin la niebla de la escena, que depende de la distancia y en ortográfica es igual en todas partes.

**Tinte por altura:**
- sobre el agua, el hielo es blanco azulado y lo ilumina el sol;
- bajo el agua se tiñe de azul y se oscurece con la profundidad, como en el vídeo; en el abismo apenas brilla.

**Cobertura:** x de ±6,5 (radio máximo 5,14 más margen) e y de +5 a −43,5.

**Resolución:**
- la referencia es la estación más profunda, que es la que más zoom pide: al menos 2 px de imagen por px CSS en un 390×844, unos 160–180 px por unidad de mundo;
- eso da una imagen virtual de ~2100×8000 px, que se parte en **tiras horizontales de ≤4 Mpx**;
- las tiras se renderizan como sub-frustums de la misma cámara ortográfica, así que encajan sin costuras;
- las tiras de arriba pueden ir a menos resolución, porque allí el zoom es menor (lo decide el constructor).

**Vista general:**
- `profile-overview.webp`, de unos 600 px de ancho y ≤80 KB, con el iceberg entero;
- se pinta en la primera pantalla y sirve de respaldo de baja resolución mientras carga una tira, de modo que nunca queda un hueco.

**Peso total en móvil:** ≤1 MB.

**Calibración** en un fichero nuevo, `src/lib/iceberg-profile.calibration.json`, generado y nunca editado a mano:
- `seed`, `rotation`;
- `k` (px por unidad), el origen en mundo y el tamaño de la imagen virtual;
- `strips`: `[{ file, top, height }]` y `overview: { file, width, height }`;
- `waterline`: la y en px de `SEA_LEVEL_Y`;
- `bands`: `{1…5: [top, bottom]}` en px, las zonas de nivel (ver «Dots»);
- `regions`: `{1…5: Pt[]}`, las zonas de los dots. Cada una es el hielo de su zona según la máscara alfa, dentro de la ventana de dots del encuadre de su estación y encogido como hace hoy `regionFromMask`;
- `outline`: la silueta simplificada, para el minimapa.

### La cámara en vertical

Una función pura nueva, `viewAt(sp, viewport)`, en `src/lib/iceberg-profile.ts`. Devuelve el centro del encuadre en mundo (`cx`, `cy`) y la escala en px CSS por unidad. Sigue el mismo patrón que `scrub` / `coverFit`: claves e interpolación, y el zoom se interpola en escala logarítmica para que se sienta uniforme.

| Scroll | Encuadre | Capas |
|---|---|---|
| 0–0,05 | **Vista general:** el iceberg entero bajo el titular | Titular arriba sobre el cielo, en tinta. Etiquetas N1…N5 con hairlines a un lado de la silueta, como un esquema de informe. Pie y pista abajo, sobre el abismo |
| 0,05–0,20 | Acercamiento a la punta (estación 1) | La visión, como hoy. Las etiquetas N1…N5 se desvanecen |
| Mesetas (`STATIONS`) | **Zona del nivel n.** La zona queda en la mitad inferior, bajo el texto de la estación. El zoom sigue la regla de «Encuadre de las estaciones» | Texto de la estación y dots, como hoy |
| Entre mesetas | Bajada a lo largo del hielo, con un ligero alejamiento a mitad de tramo (~20 %) para no perder el contexto | Banco de bruma, nieve |
| 0,86–1 | **Vuelta a la vista general** | El final: el título arriba y los cinco niveles con su número de operaciones alineados con su franja |

**Encuadre de las estaciones:**
- Los encuadres son datos en mundo (centro y escala) en `src/lib/iceberg-profile.ts`, medidos para un 390×844 de referencia. El arnés los importa para calcular las `regions`, así que web y render usan los mismos números.
- **Zoom:** el menor con el que los dots reales del nivel caben con su separación de siempre en vertical (46 px, la de hoy), dentro del hielo visible, bajo el texto y fuera del minimapa.
- **Desbordes:** en N1 y N2, donde el hielo es bajo y ancho, eso hace que se salga por los lados. Es un primer plano, y los tramos entre estaciones se alejan para recuperar la silueta.
- **En N4 y N5:** el hielo cabe entero de ancho y la zona puede seguir por debajo del borde de la pantalla. Los dots solo van en la parte visible.
- **Tope de nitidez:** la escala nunca pasa de `k / 2`, es decir, siempre hay al menos 2 px de imagen por px CSS.
- **Pantallas mayores (tablets en vertical):** el centro es el mismo y la escala se recorta a ese tope. Se ve más contexto alrededor, con los mismos activos. Los dots están fijos en la imagen, así que siguen dentro del encuadre.
- **Con ratón** (monitor vertical o ventana estrecha): el expediente se abre al pasar el cursor, como en el escritorio.

**Dibujo del perfil:**
- canvas 2D con `drawImage` de las tiras visibles (normalmente una o dos) con la transformación del encuadre, el mismo patrón que el canvas del vídeo;
- solo se redibuja si el encuadre cambia;
- **no** se escala una capa CSS ya rasterizada (`will-change: transform` con `scale`): Chrome y Safari la reescalan como un bitmap y se ve borrosa al acercar.

**Fondo:**
- cielo, mar y abismo forman un degradado en coordenadas de mundo que se mueve con la cámara, con paradas en el centro de cada franja con los `bgColor` de `ICEBERG_LEVELS`;
- la línea de flotación es una hairline con un brillo de superficie;
- el fondo puede ir en el mismo canvas o en una capa posicionada por la misma transformación; lo decide el constructor.

**Efectos que se conservan:**
- el salpicón de la línea de flotación ya no depende de `vt`: salta cuando el centro del encuadre cruza `SEA_LEVEL_Y`;
- la nieve marina se activa bajo el agua;
- viñeta, grano y partículas siguen con `depthAt(sp)`.

**Lo que no se monta en vertical:** el recorte frontal (`camF`), los témpanos y el HUD del hero.

### Dots

**Zonas de nivel:** no se usan las franjas de `LEVEL_Y_RANGE`, que dejan huecos y en N1 y N2 son demasiado bajas para sus dots. Las zonas son consecutivas y cubren todo el hielo:

| Zona | De | A |
|---|---|---|
| N1 | la punta (4,4) | la línea de flotación (1,5), como hace hoy el vídeo |
| N2 | 1,5 | −4,75 |
| N3 | −4,75 | −12,75 |
| N4 | −12,75 | −23 |
| N5 | −23 | el fondo (−42,6) |

Cada frontera bajo el agua está a mitad del hueco que dejan entre sí las franjas de `LEVEL_Y_RANGE`. Las mismas zonas se usan en el minimapa y en el final.

**Colocación:** `placeDots` se usa sin cambios, con las `regions` del perfil en px de la imagen virtual. Cada frame se proyectan a pantalla con el encuadre, pero solo los del grupo activo (de 10 a 20 operaciones).

Tienen que caer sobre el hielo (nunca en el agua), por debajo del texto de la estación y fuera de la zona del minimapa.

El contenido real tiene que caber sin relajar la separación, igual que exige hoy el test de las regiones del vídeo.

### Minimapa: el raíl es un iceberg pequeño

`ProfileRail` sustituye a `ScrollDepthIndicator` en vertical, con la misma API (`onSelectLevel`, y lee `activeLevel` y `scrollProgress` del store).

**Posición:** en el borde derecho, centrado en vertical y respetando `--fold`.

**Dibujo:**
- un SVG de `outline` de ~48 px de ancho; con la proporción del iceberg (~0,22) mide unos 220–230 px de alto;
- la línea de flotación lo cruza y lleva marcas en las cinco franjas;
- el encuadre actual aparece como un rectángulo, el «estás aquí», que baja con la cámara;
- la franja del nivel activo va resaltada, con su código (N3) al lado.

**Interacción:**
- cinco zonas táctiles de ≥44 px, de arriba abajo; no pueden ser proporcionales, porque el nivel 1 ocupa ~10 px;
- `aria-label` por nivel: «Ir al nivel 3: …». Toda la pieza se etiqueta como «Mapa del iceberg».

`ScrollToTopButton` sigue igual.

### El final en vertical

La cámara se aleja a la vista general:
- el título del final va arriba;
- las cinco filas de `feats` (enlaces al catálogo filtrado por nivel) van a un lado, cada una alineada con su franja y unida a ella por una hairline.

Si en pantallas pequeñas (375×667) las filas de 44 px no caben alineadas sin solaparse, se usa la lista apilada actual. La tarjeta del gráfico sigue oculta en móvil, como hoy.

### Movimiento reducido, ahorro de datos y fallos

- **Movimiento reducido:** sin zoom ni paneo; cortes entre los encuadres clave (vista general, cada estación, vista general). Es el equivalente al modo plates actual.
- **Ahorro de datos:** solo la vista general y la tira de la estación actual, cuando se llega a ella. Sin precarga.
- **Si falla una tira:** se queda la vista general escalada (borrosa, pero sin hueco).

### Lo que no cambia

- En horizontal: vídeo, plates, `FrameCache`, `coverFit`, la calibración del vídeo y `ScrollDepthIndicator`.
- En todos los modos: el expediente (`ClassifiedPanel`), los textos de visión, estaciones y final, el banco de bruma, la nieve y el raíl de horizontal.

### Textos nuevos

En `messages/{en,es}.json`:
- el nombre del minimapa;
- «Ir al nivel {n}: {name}»;
- «Estás aquí».

## Hito de control: el render antes que la interfaz

El primer paso del plan es la fase `profile` del arnés. Antes de construir la interfaz, el usuario ve:
- la vista general;
- un montaje estático de una estación (encuadre, fondo y dots).

La silueta real es una aguja de 47 × 10 unidades, así que hay riesgo de que parezca una zanahoria. Si no se lee como un iceberg, se puede tocar, solo en este render:
1. el ancho de la parte sumergida (x/z por debajo de la línea de flotación), sin tope fijo;
2. la altura, aplastando en vertical hasta ×0,7;
3. el tinte y la luz.

Las zonas, las regiones y la silueta del minimapa salen del render, así que se adaptan solas.

La semilla no cambia: es el mismo iceberg que el del escritorio. Si con todo eso sigue sin leerse, el plan se para y se le pregunta al usuario. La ilustración con IA (enfoque C) sería el último recurso, y no está planificada.

## Pruebas y verificación

Tests nuevos en `src/lib/iceberg-profile.test.ts`:

- **`viewAt`:**
  - mesetas planas;
  - `cy` baja de forma monótona entre las estaciones 1 y 5;
  - en 0 y en 1, la vista general contiene el iceberg entero en 360×640, 375×667, 390×844, 430×932 y 768×1024.
- **Encuadre de cada estación:** en todos esos viewports, la región de dots cae en la mitad inferior, dentro de los márgenes y fuera del minimapa (56 px a la derecha).
- **Nitidez:** la escala nunca pasa de `k / 2` en ningún viewport ni en ningún momento del scroll.
- **Calibración del perfil:**
  - las zonas son consecutivas y cubren todo el hielo;
  - la línea de flotación cae entre N1 y N2;
  - las tiras cubren la imagen sin huecos ni solapes;
  - los ficheros existen.
- **Dots:** el contenido real cabe en cada región sin relajar la separación de 46 px.

Otras comprobaciones:

- **Export:** `npm run test:export` comprueba que los activos del perfil están en `out/`.
- **Visual:**
  - capturas en Chrome headless (el script CDP de la sesión) a 390×844, 375×667, 430×932 y 768×1024 en vertical, con toques en los dots y en el minimapa;
  - en 844×390 y 1440×900 tiene que verse igual que antes.
- **Dispositivo real:** si `ccres comprobar movil` está libre, una pasada en el móvil por adb (Chrome remoto) con la barra del navegador real.
- **Proceso:** `npm run lint`, `npx tsc --noEmit`, `npm test` y el build con el dev server parado.

## Decisiones que he tomado yo (para revisar)

1. La vertical incluye tablets, monitores verticales y ventanas estrechas, con los mismos activos y la escala recortada para que se vea nítido. Los móviles en horizontal siguen con el vídeo.
2. Las zonas de nivel son consecutivas y no siguen `LEVEL_Y_RANGE`. En cada estación, el zoom es el que necesitan sus dots, así que en N1 y N2 el hielo se sale por los lados.
3. La cámara de render es ortográfica, de perfil y sin fondo: el cielo, el mar y el abismo se dibujan en código.
4. El perfil se pinta en un canvas para que sea nítido; no se usan capas CSS escaladas.
5. Se quitan en vertical los témpanos, el HUD y el recorte del hero, y en su lugar van las etiquetas N1…N5.
6. El final vuelve a la vista general, con los niveles alineados con su franja.
7. El minimapa sustituye al raíl en vertical, con cinco zonas táctiles iguales.
8. Si la silueta no se lee como un iceberg, solo en este render se puede ensanchar la parte sumergida y aplastar la altura. La semilla no cambia.
9. Se trabaja en una rama nueva, `feat/iceberg-movil-perfil`, que sale de la rama de la tipografía cuando esta tenga su commit.

## Lo que queda al constructor

- Cómo partir `DescentJourney`: un modo de cámara por orientación con las capas de texto compartidas, u otro reparto.
- La resolución de cada tira, sus nombres y el formato (webp con alfa).
- Las curvas exactas de cada tramo: cuánto se aleja entre estaciones y el encuadre fino de cada franja.
- Si el fondo va en el mismo canvas o en una capa aparte.
- Los colores exactos del tinte por profundidad, dentro de la paleta de `ICEBERG_LEVELS`.
- El orden de carga de las tiras y la precarga de la siguiente.
