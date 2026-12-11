# Rediseño zenkit de Psyopedia (todo menos el iceberg)

Fecha: 2026-12-11 · Estado: pendiente de aprobación (revisado por un builder; preguntas resueltas)

## Intención

Hoy la web son dos productos. El iceberg (`/[locale]/iceberg`) tiene una identidad propia: tinta azul marino, hielo, EB Garamond y etiquetas en mono de «expediente desclasificado». El resto es el aspecto por defecto de shadcn: tarjetas con sombra, etiquetas de colores sueltos (sky/indigo/violet en los niveles, rojo→verde en la credibilidad), anchos de página sin regla y textos fijos en inglés también en `/es/`. En móvil funciona, pero tiene aspecto de plantilla.

El rediseño aplica las reglas de maquetación de zenkit (las skills `zenkit-ui`, `zenkit-ux`, `zenkit-accessibility`, `zenkit-verify`; copia en `/home/ken/Desktop/html/seelig-in-practice/.claude/skills/zenkit-*`) con la identidad visual del iceberg. El objetivo es que la portada, el catálogo, la ficha y el iceberg parezcan un solo producto.

## Decisiones del usuario

- Aplicar zenkit a todo menos al iceberg.
- Mantener las imágenes: el pato del hero (`public/lucid-psyduck.png`), el logo (`public/logo.png`) y el icono del iceberg (`public/iceberg-emoji.png`).
- Estética: **identidad del iceberg**. Fondo claro, tinta `#0a1628`, acento glaciar y etiquetas en mono tipo expediente.
- Construcción **multiagente**.

## Objetivos

1. **Un solo armazón.** Todas las páginas comparten la cabecera, el pie, los márgenes laterales (16px en móvil, 24px en escritorio) y el ritmo vertical. El contenido se alinea a uno de dos contenedores: `720px` (lectura: ficha, legales, 404, error) o `1080px` (portada y catálogo). Ningún otro ancho.
2. **Móvil primero.** Zonas de toque de 44px, `min-height: 100dvh` en el armazón, `env(safe-area-inset-*)` en cabecera y hojas inferiores, y nada esencial que dependa de `:hover`.
3. **Líneas finas en lugar de tarjetas.** Listas separadas por hairlines de 1px, sin tarjetas ni sombras, salvo cuando agrupen piezas autocontenidas.
4. **Textos mínimos y bien escritos.**
   - Sin etiquetas repetidas.
   - En español, mayúscula solo en la primera palabra: «Explorar el catálogo», no «Explorar el Catálogo». Hoy casi todos los textos de `messages/es.json` siguen el estilo inglés.
   - Fuera los textos fijos en inglés: «Actors:», «Targets:», los tipos de fuente («Leaked Document») y la credibilidad («Very High»).
5. **Accesibilidad AA:**
   - Enlace «Saltar al contenido».
   - Un solo `<h1>` por página y encabezados en orden.
   - Contraste de 4.5:1 en el texto.
   - `:focus-visible` siempre visible.
   - `prefers-reduced-motion` respetado.
   - Foco atrapado y devuelto en las hojas y modales.

## No objetivos

- El iceberg: ni `src/components/iceberg/**` ni `src/app/[locale]/iceberg/**`. El arreglo móvil ya está publicado (93ca85a). Su `ArchivePanel` usa `bg-background`, `text-foreground`, `text-muted-foreground` y `border-border`: esos tokens se pueden reajustar, pero el panel tiene que seguir viéndose como hoy (fondo claro, texto oscuro).
- Las imágenes OG (`src/lib/og.tsx`, `src/app/og/**`), el SEO y el JSON-LD.
- El modo oscuro: `.dark` nunca se activa hoy y así sigue. Añadirlo duplicaría la verificación y el iceberg es claro.
- El contenido de `content/`: los `meta.json` y los cuerpos no se tocan. La única excepción es el diccionario de actores y objetivos (ver más abajo).
- Funciones nuevas que necesiten servidor: el sitio sigue siendo export estático.

## Antiobjetivos (fallaría aunque funcione)

- Que se note la plantilla: tarjetas shadcn con sombra, pastillas de colores sueltos o botones negros genéricos.
- Romper el iceberg, por ejemplo con una cabecera fija encima del descenso (ver «Cabecera»).
- Perder funciones del catálogo: filtros por URL, paginación, la búsqueda sin tildes y el HTML estático de la primera página como `Suspense` fallback. Volver desde una ficha con el botón atrás del navegador tiene que devolver el catálogo con sus filtros, porque viven en la URL. No se añade un enlace «Volver al catálogo» (decisión mía).
- Paredes de texto o etiquetas por todas partes.

## Restricciones del repo

- Next 16 con `output: "export"`: lee `AGENTS.md` y `node_modules/next/dist/docs/` antes de tocar convenciones. `setRequestLocale` en todo `[locale]`, `generateStaticParams` + `dynamicParams = false`, sin middleware.
- `@/lib/content` solo desde componentes de servidor, porque usa `fs`.
- Las URLs salen de `src/lib/site.ts`: `asset()` para todo lo que viene de `public/`, también en `next/image`.
- Los textos van en `messages/{en,es}.json`. Añadir claves exige reiniciar `next dev`.
- **Nombres de tokens:** `--container-*` y `--radius-*` ya existen en Tailwind v4 y en shadcn (`@theme inline` de `globals.css`). Los tokens de zenkit van con prefijo propio (por ejemplo `--zk-container-sm`) o se integran en `@theme` sin pisar los existentes.
- **El iceberg no puede cambiar por reglas globales:** ni `:focus-visible`, ni `prefers-reduced-motion`, ni `--font-mono`, ni estilos base de `h1`/`h2`/`a`. Lo global nuevo se limita al armazón o se comprueba en el iceberg (ver «Verificación»).
- `npm test`, `npm run lint`, `npx tsc --noEmit`, `npm run build` y `npm run test:export` tienen que pasar. Hay tests que dependen del catálogo (`src/lib/catalog.test.ts`) y del export (`test:export`): si cambian los textos o la estructura que comprueban, se actualizan los tests y se avisa.

## Enfoques considerados

1. **Base común primero y después agentes en paralelo por zona (elegido).** Un primer paso pone los tokens en `globals.css`, las primitivas compartidas y todas las claves nuevas de i18n. Después, cada agente rediseña una zona sobre esa base: armazón y portada, catálogo, ficha, y páginas auxiliares. Gana el paralelismo que pidió el usuario sin que cada agente invente su propio sistema. Además, `messages/*.json` y `globals.css` solo se tocan una vez, así que los agentes no se pisan.
2. **Un solo agente en secuencia.** Es más coherente sin coordinación, pero más lento, y el usuario pidió multiagente.
3. **Solo cambiar los tokens de shadcn.** Es rápido, pero deja intacta la estructura (tarjetas, filtros en lateral, anchos), que es lo que zenkit pide cambiar.

El usuario delegó el cómo; la elección es mía.

## Diseño

### Tokens (en `globals.css`, `:root`)

Se reasignan los tokens de shadcn a la paleta del iceberg, para que los componentes de `ui/` y el `ArchivePanel` hereden sin cambios:

| Token | Valor | Uso |
|---|---|---|
| `--background` | `#ffffff` | fondo |
| `--foreground` | `#0a1628` (ink) | texto |
| `--muted` | `#eef5fa` | superficies sutiles (hielo diluido) |
| `--muted-foreground` | `#4a5b70` | texto secundario (≥4.5:1 sobre blanco) |
| `--border` / `--input` | `rgba(10,22,40,.12)` | hairlines |
| `--primary` | `#0a1628` | botón principal |
| `--primary-foreground` | `#e4f4ff` (ice) | texto del botón principal |
| `--accent` (acento de enlaces y foco, en una variable nueva `--glint-deep`) | `#1f6f9c` | enlaces, foco, estado activo (5.5:1 sobre blanco) |
| `--ring` | `#1f6f9c` | anillo de foco |

Se añaden los tokens de maquetación de zenkit (`--container-sm: 720px`, `--container-lg: 1080px`, gutters, escala de espacio, radios y alturas de control) y `--ease-spring`. Los valores salen de `zenkit-ui/references/tokens-and-patterns.md` y se adaptan: radios pequeños (2–10px), en la línea del iceberg.

Tipografía: EB Garamond para todo el texto. Mono del sistema (la misma pila que `ArchivePanel`: `ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`) solo para chips, metadatos y cifras pequeñas, en mayúsculas con `letter-spacing` de 0.14–0.16em y nunca por debajo de 11px. Titulares con peso 500 y `letter-spacing: -0.02em`. Garamond no lleva el `-0.025em` de zenkit.

### Primitivas compartidas

Componentes nuevos o reescritos que usan todas las zonas. El builder decide los nombres y la ubicación (`src/components/ui/` o `src/components/layout/`):

- **Container**: `size="sm" | "lg"` → 720 / 1080, con los gutters.
- **Chip**: el chip del iceberg (22px de alto, radio 2px, mono). Variantes: `surface` (ink sobre fondo, texto ice) y `outline` (borde hairline).
- **LevelMark**: indica el nivel de una operación. Un punto con el `dotColor` del nivel (de `ICEBERG_LEVELS` en `src/components/iceberg/constants.ts`; solo se importa la constante, no se modifica) y el texto «Nivel 2» en mono. Sustituye a los `levelColors` duplicados en `OperationCard` y `OperationHeader`.
- **Sheet**: hoja inferior en móvil y modal compacto en escritorio. Cierra con `Escape` y con el fondo, atrapa el foco y lo devuelve al botón que la abrió, y lleva `overscroll-behavior: contain`. Puede construirse sobre el `dialog.tsx` existente (Base UI).
- **OperationRow**: fila de lista con hairline que sustituye a `OperationCard` en la portada, el catálogo y las relacionadas. Lleva LevelMark y era en mono, título en serif, extracto de 2 líneas y sin etiquetas. Todo el bloque es el enlace, con una zona de toque generosa.

### Cabecera y pie

- **Cabecera:** una sola fila fija (sticky) con cristal esmerilado (`backdrop-filter`) y una hairline abajo.
  - Izquierda: logo del pato y wordmark.
  - Derecha, en escritorio: «Catálogo», el icono del iceberg (con su etiqueta accesible) y el cambio de idioma.
  - Derecha, en móvil: el cambio de idioma y el botón de menú, que abre la Sheet con los enlaces de 44px.
  - Respeta `env(safe-area-inset-top)`.
- **En `/iceberg` la cabecera no queda fija:** pasa a ser estática, como hoy, para no tapar el descenso. El descenso ya inyecta un `<style>` que cambia el pie mientras está montado (`DescentJourney.tsx`). Como el iceberg está fuera del alcance, la solución vive en la cabecera: por ejemplo, un componente cliente que lee `usePathname()` y no aplica `sticky` en esa ruta.
- **El cambio de idioma** lleva a la misma página en el otro idioma cuando existe: en la ficha, al slug del otro idioma; en el resto, a la ruta equivalente. Hoy siempre lleva a la portada.
- **Pie:** hairline arriba, contenedor de 1080 y una línea: © año · Psyopedia · Privacidad · Términos. Sigue llevando el elemento `<footer>`, porque el descenso le cambia el fondo por selector.

### Portada (`/[locale]`)

Contenedor de 1080 y, en este orden:

1. **Hero:** el pato (sin cambiar la imagen; prioridad LCP y tamaño explícito), un `<h1>` «Psyopedia», una línea de valor (la de `home.subtitle`, recortada si hace falta) y una sola acción principal («Explorar el catálogo»). El iceberg queda como enlace secundario discreto. No hay chip encima del `<h1>`.
2. **Cifras:** una fila con hairlines (expedientes, fuentes y épocas), con números grandes en serif y etiquetas en mono, como el `<dl>` del `ArchivePanel`. Fuera la banda gris.
3. **Destacadas:** un título de sección corto y una lista de OperationRow. Fuera la cuadrícula de tarjetas.

### Catálogo (`/[locale]/catalog`)

Contenedor de 1080, una sola columna, sin lateral.

- **Barra superior:**
  - Búsqueda (input con su `<label>` accesible).
  - Los cinco niveles como chips seleccionables en línea: es el filtro distintivo del sitio.
  - El botón «Filtros», con el número de filtros activos, que abre la Sheet.
- **Dentro de la Sheet:** ordenar, era, tipo, resultado, estado y país, más «Limpiar filtros».
- **Contrato de URL:** los filtros siguen viviendo en la URL con los mismos parámetros. `parseCatalogFilters`, `filterCatalog` y `catalogSearchParams` no cambian.
- **Debajo:** el recuento («66 operaciones») en una línea discreta, la lista de OperationRow y la paginación con enlaces de 44px.
- **Estados:** el vacío y los filtros inválidos son mensajes en línea, discretos y con una acción (limpiar filtros). Nada de cajas rojas.
- **El `Suspense` fallback del servidor** usa la misma maquetación: la barra no interactiva y la página 1 sin filtros.
- **La búsqueda** no empuja una entrada de historial por cada tecla: hoy cada pulsación hace `router.push`. Se usa `replace` mientras se escribe. Si hace falta un pequeño retardo, el builder lo decide.

### Ficha de operación (`/[locale]/catalog/[slug]`)

Contenedor de 720, en este orden:

1. **Cabecera:** LevelMark y era en mono, `<h1>` y los alias en línea secundaria.
2. **Metadatos:** una lista de definición (`<dl>`) con hairlines para actores, objetivos, tipo, resultado y estado, todo traducido. Fuera la ristra de pastillas.
3. **Cuerpo:** tipografía de lectura (cuerpo ~19–20px en Garamond, interlineado 1.6, `h2` con aire). `OperationBody` sigue siendo un parser mínimo sin HTML crudo.
4. **Fuentes:** una lista numerada con hairlines; tipo de fuente traducido y credibilidad como medidor de 5 segmentos en ink, con texto accesible («Credibilidad 4 de 5»). Fuera los colores rojo→verde. Los enlaces externos mantienen `rel="noopener noreferrer"`.
5. **Etiquetas:** una línea discreta al final, en mono.
6. **Relacionadas:** una lista de OperationRow.
7. **Compartir:**
   - Una sola acción «Compartir»: `navigator.share` cuando existe y, si no, un menú pequeño con X, Facebook, Reddit, WhatsApp y Copiar enlace.
   - Va al final del artículo, no entre el título y el cuerpo.
   - Confirmación de copiado en línea con `aria-live`.
- **El JSON-LD** se queda como está.

### Legales, 404 y error

Contenedor de 720 y la misma tipografía de lectura que la ficha. Las legales siguen con su contenido inline bilingüe; solo cambia la presentación.

- **La 404 que se sirve** es `out/404.html`, que sale de `src/app/not-found.tsx`. Es bilingüe, va fuera de `[locale]` y no tiene next-intl, cabecera ni pie. Se rediseña esa, con los tokens nuevos. Carga EB Garamond con `next/font` en el propio fichero, porque hoy solo la carga `[locale]/layout.tsx`. Lleva el logo del pato como marca, el texto en los dos idiomas y dos acciones, una por idioma, como hoy. Sin cabecera ni pie completos.
- **`src/app/[locale]/not-found.tsx` y `error.tsx`** reciben el mismo tratamiento: un `<h1>` y una sola acción, con el tono actual («Este archivo no existe… o nunca fue desclasificado»). En el export no se sirven, pero se mantienen coherentes.

### Actores y objetivos en español (decisión del usuario)

`actors` y `targets` son texto libre y solo existen en inglés en los `meta.json`: 103 actores y 117 objetivos, como «Russia», «Unknown», «World leaders» o «Intelligence agencies (alleged)».

- **Diccionario:** un fichero nuevo, `content/actors.json`, con la forma `{ "<valor en inglés>": "<valor en español>" }` y una sola tabla para actores y objetivos. Los 66 `meta.json` no cambian.
- **Validación:** el cargador (`src/lib/content/load.ts`) lo valida con Zod como el resto del contenido, y `ContentError` nombra el fichero.
- **Uso:** la API de `@/lib/content` expone el nombre localizado. El builder decide cómo: un mapa, un helper o campos ya resueltos en los resúmenes.
- **Sin traducción:** se muestra el valor en inglés. Un test de `npm test` falla si algún valor de `content/` no tiene entrada en el diccionario, para que no se cuele inglés en `/es/` al añadir operaciones.
- **Filtro:** la etiqueta pasa de «País» a «Actor» / «Actor». El parámetro de URL sigue siendo `actor` con el valor en inglés: el contrato no cambia y las URLs compartidas siguen funcionando. En `/es/` la lista muestra los nombres en español, ordenados por el nombre mostrado.
- **Búsqueda:** no cambia. Hoy no recorre actores ni objetivos.
- **Traducciones:** las escribe un agente. Los nombres propios se dejan como se usan en la prensa española («Rusia», «CIA», «KGB», «Jeffrey Epstein»), y «(alleged)» pasa a «(presunto)» / «(presunta)» según el género.

### Movimiento

Solo las microinteracciones de zenkit: presión en botones (`scale(.96)`) y la entrada de las hojas con `--ease-spring`. Sin entrada animada del contenido de página. Todo se anula con `prefers-reduced-motion`.

## Lo que se deja al builder

- Nombres y ubicación de las primitivas, y si OperationRow sustituye a `OperationCard` o se reescribe en su sitio.
- Las claves exactas de i18n que hagan falta, siempre en `messages/{en,es}.json` con los dos idiomas, y la reescritura en minúscula de los textos españoles existentes.
- Qué componentes de `src/components/ui/` dejan de usarse y se borran (con `git rm`).
- El orden y la división en agentes de las zonas tras la base común, y cómo se evitan los conflictos en ficheros compartidos. El diccionario de actores es una zona más, que puede ir en paralelo desde el principio porque solo toca `content/actors.json`, el cargador y su test.

## Verificación (zenkit-verify)

- Lint, `tsc`, `npm test`, build y `test:export` sin errores.
- Capturas en 375 y 1280 de la portada, el catálogo (con y sin filtros, con la hoja abierta), una ficha con fuentes y relacionadas, las legales y `/psyopedia/404.html`. Sin desbordamiento horizontal y sin errores en consola.
- Recorrido con teclado: el enlace «Saltar al contenido», la Sheet (abrir, `Tab` atrapado, `Escape`, foco devuelto) y los filtros.
- El iceberg sin cambios en 390×664 y 1280×800: cabecera estática y descenso intacto.
- Contraste comprobado de `--muted-foreground` y del acento sobre blanco.
