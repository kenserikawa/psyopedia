# Rediseño zenkit — plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rediseñar todo Psyopedia menos el iceberg con las reglas de maquetación de zenkit y la identidad visual del iceberg, sin perder funciones del catálogo y con actores y objetivos en español.

**Architecture:** Una base común secuencial (tokens, primitivas, textos) y un diccionario de actores en paralelo. Después, cuatro zonas en paralelo que solo tocan sus propios ficheros (armazón y portada, catálogo, ficha, auxiliares) y una integración final que limpia, compila y verifica. Ningún agente de zona toca `messages/*.json`, `globals.css` ni `src/components/ui/*`: esos ficheros son de la base.

**Tech Stack:** Next 16 (App Router, `output: "export"`), React 19, Tailwind CSS 4, Base UI (`@base-ui/react`), next-intl, Zod, `node:test` con tsx.

**Spec:** `docs/superpowers/specs/2026-12-11-rediseno-zenkit-design.md`. Léelo antes de cada tarea: es la fuente de las decisiones de diseño. Este plan solo fija nombres, ficheros y pruebas.

## Global Constraints

- Rama `feat/rediseno-zenkit`, creada desde `master` (93ca85a o posterior). Nada se fusiona a `master` sin el visto bueno del usuario: fusionar publica.
- Fuera del alcance: `src/components/iceberg/**`, `src/app/[locale]/iceberg/**`, `src/lib/og.tsx`, `src/app/og/**`, `src/lib/seo.ts`, `content/operations/**`.
- Dos anchos de contenido y ninguno más: `max-w-page` (720px) para la ficha, las legales, la 404 y el error; `max-w-wide` (1080px) para la portada, el catálogo, la cabecera y el pie. Márgenes laterales: `px-4` (16px) y `md:px-6` (24px).
- Zona de toque mínima de 44px (`min-h-11`, `min-w-11`) en todo control y enlace de navegación.
- Tipos: EB Garamond (`font-sans`, ya cargada) para todo. Mono solo con `font-label` (pila del sistema), en mayúsculas, `tracking-[0.14em]` y nunca por debajo de 11px. **No se toca `--font-mono`**: el iceberg depende de él.
- Sin tarjetas con sombra ni pastillas de colores. Separación con `border-border` (1px) y espacio.
- Textos en `messages/{en,es}.json`, en los dos idiomas. En español, mayúscula solo en la primera palabra y en los nombres propios.
- Foco: todo control nuevo lleva `focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2`. Nunca `outline-none`: en modo de alto contraste el anillo (`box-shadow`) desaparece y `outline-hidden` deja un contorno transparente que sí se pinta.
- Presión: las acciones principales (botón `bg-ink text-ice`, «Filtros», «Compartir») llevan `transition-transform ease-spring motion-safe:active:scale-[0.96]`.
- Movimiento solo con variantes `motion-safe:`/`motion-reduce:` en cada componente. **No se añade** ninguna regla universal `* { … }` de reduced-motion ni estilos base nuevos de `h1`/`h2`/`a`/`:focus-visible` en `globals.css`.
- Commits: el hook de TitaniaOS exige `git commit` y `git push` solos en su llamada Bash, separados de `git add`. Cada agente añade solo sus ficheros por ruta explícita. Si `.git/index.lock` existe, espera y reintenta.
- Nadie ejecuta `next dev` ni `next build` salvo la tarea de integración: comparten `.next`. Los agentes de zona verifican con `npx tsc --noEmit`, `npm run lint` y `npm test`.

## Review Focus

1. **Cabecera en `/iceberg`:** tiene que quedarse estática; si es fija, tapa el descenso. Test en la Tarea 4: el HTML exportado de `/es/iceberg/` no lleva `sticky` en el `<header>`, y el de `/es/` sí.
2. **Cambio de idioma desde una ficha:** tiene que llevar al slug del otro idioma, y desde una ruta desconocida a la portada del otro idioma. Tests de `switchLocalePath` en la Tarea 4.
3. **Escribir deprisa en la búsqueda del catálogo:** no se pierden caracteres, el foco y el cursor siguen en el campo y el historial no crece por cada tecla. Prueba manual guiada en la Tarea 5; la lógica de parámetros queda cubierta por `countActiveFilters` y los tests existentes.
4. **Hoja de filtros:**
   - `Escape` y el fondo la cierran y el foco vuelve a «Filtros».
   - El fondo no hace scroll mientras está abierta.
   - En 375px los chips de nivel y el botón no desbordan: hacen wrap.
   - Comprobación en la Tarea 8.
5. **Contenido largo a 375px:** títulos y alias largos, listas de 10 o más actores y títulos de fuentes sin espacios hacen wrap sin desbordamiento horizontal. Comprobación en la Tarea 8 (`scrollWidth - innerWidth === 0` en todas las páginas).

---

## Fase A — Base común (secuencial, salvo la Tarea 3, que va en paralelo desde el principio)

### Task 1: Tokens del tema y rama

**Files:**
- Modify: `src/app/globals.css`

**Interfaces:**
- Produces (utilidades de Tailwind que usan todas las zonas):
  - `text-ink`/`bg-ink` (`#0a1628`), `text-ice`/`bg-ice` (`#e4f4ff`) y `text-glint-deep`/`bg-glint-deep`/`ring-glint-deep` (`#1f6f9c`).
  - `max-w-page` (720px) y `max-w-wide` (1080px).
  - `font-label` (`ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace`).
  - `ease-spring` (`cubic-bezier(0.22, 1, 0.36, 1)`).

- [ ] **Step 1:** `git switch -c feat/rediseno-zenkit master`.
- [ ] **Step 2: Añadir los tokens a `@theme`.**
  - En `@theme inline` (o en un bloque `@theme` nuevo): `--color-ink`, `--color-ice`, `--color-glint-deep`, `--container-page: 720px`, `--container-wide: 1080px`, `--font-label` y `--ease-spring`.
  - Ninguno pisa un nombre existente: no se tocan `--container-sm`, `--radius-*` ni `--font-mono`.
- [ ] **Step 3: Reasignar en `:root` los valores de la tabla «Tokens» del spec.**
  - `--background: #ffffff`, `--foreground: #0a1628`, `--muted: #eef5fa` y `--muted-foreground: #4a5b70`.
  - `--border` e `--input`: `rgba(10,22,40,.12)`.
  - `--primary: #0a1628`, `--primary-foreground: #e4f4ff` y `--ring: #1f6f9c`.
  - `--card`, `--popover` y `--secondary` en blanco o `#eef5fa`, con sus foregrounds en `#0a1628`. `--radius: 0.375rem`.
  - No se toca `.dark`.
- [ ] **Step 4:** añadir `html { scroll-padding-top: 72px; }` en `@layer base`. Es lo único base nuevo.
- [ ] **Step 5: Verificar.** Ejecuta `npx tsc --noEmit && npm run lint && npm test`: pasan como antes, con 46 tests.
- [ ] **Step 6:** commit con `style(tema): tokens del iceberg y anchos de zenkit`.

### Task 2: Primitivas compartidas y textos

**Files:**
- Create:
  - `src/components/layout/Container.tsx`
  - `src/components/layout/SkipLink.tsx`
  - `src/components/ui/chip.tsx`
  - `src/components/ui/level-mark.tsx`
  - `src/components/ui/sheet.tsx`
  - `src/components/catalog/OperationList.tsx`
- Modify: `messages/en.json`, `messages/es.json`, `src/lib/catalog.ts`
- Test: `src/lib/catalog.test.ts`

**Interfaces:**
- Consumes: las utilidades de la Tarea 1.
- Produces:
  - `Container({ size?: "page" | "wide" = "wide", as?: "div" | "section" | "header" | "footer" | "main" = "div", className?, children })`: `mx-auto w-full px-4 md:px-6` más `max-w-page` o `max-w-wide`.
  - `SkipLink()`: `<a href="#main">` con el texto `nav.skipToContent`. Va oculto hasta recibir el foco (`sr-only focus:not-sr-only …`) y es el primer elemento enfocable del `<body>`.
  - `Chip({ variant?: "surface" | "outline" = "surface", className?, children, ...HTMLAttributes<HTMLSpanElement> })`:
    - 22px de alto, radio 2px, `font-label text-[11px] tracking-[0.16em] uppercase whitespace-nowrap`.
    - `surface` = `bg-ink text-ice`; `outline` = borde `border-border` y texto `text-ink`.
  - `LevelMark({ level: number, className? })`: un punto de 8px con `ICEBERG_LEVELS[level - 1].dotColor` (importado de `@/components/iceberg/constants`, solo lectura) y el texto `operation.level` («Nivel 2») en `font-label text-[11px]`. Sirve en componentes de servidor y de cliente (`useTranslations`).
  - `Sheet`, `SheetTrigger`, `SheetContent({ title: string, children, className? })` y `SheetClose`, en `ui/sheet.tsx`, sobre `@base-ui/react/dialog`, como hace `ui/dialog.tsx`:
    - Por debajo de `md` es una hoja inferior a todo el ancho, con `pb-[env(safe-area-inset-bottom)]`, `max-h-[85dvh]` y scroll interno con `overscroll-contain`.
    - Desde `md` es un modal centrado de `max-w-page`.
    - Título visible (Base UI `Dialog.Title`), botón de cierre de 44px con `aria-label` `common.close`, y el fondo cierra.
    - Base UI ya atrapa el foco y lo devuelve al trigger.
    - Entrada: `motion-safe:` desde abajo (`translate-y-full` → 0) en la hoja y de opacidad en el modal, en 320ms con `ease-spring`.
  - `OperationList({ operations: OperationSummary[], locale: string, queryString?: string })`:
    - `<ul role="list" className="divide-y divide-border border-y border-border">`.
    - Cada `<li>` es un `Link` a `/${locale}/catalog/${slug}` (más `?${queryString}` si viene) de bloque completo y `min-h-11`, con LevelMark · era (`font-label`), el título en serif de 20–22px y el extracto `line-clamp-2 text-muted-foreground`.
    - Sin etiquetas ni tarjeta. El `href` mantiene el patrón que cuenta `tests/static-export.test.ts`.
  - `countActiveFilters(params: URLSearchParams): number` en `src/lib/catalog.ts`. Es la misma cuenta que hoy hace `CatalogFilters` en línea: `search` (o `q`), `sort` distinto de `newest`, `actor`, y cada valor de `level`, `era`, `type`, `outcome` y `status`, separando por comas.

- [ ] **Step 1: Test que falla en `src/lib/catalog.test.ts`.**

```ts
test("countActiveFilters cuenta búsqueda, orden no por defecto, actor y cada valor de lista", () => {
  assert.equal(countActiveFilters(new URLSearchParams("")), 0);
  assert.equal(countActiveFilters(new URLSearchParams("sort=newest&page=3")), 0);
  assert.equal(countActiveFilters(new URLSearchParams("q=gladio&sort=title&actor=CIA")), 3);
  assert.equal(countActiveFilters(new URLSearchParams("level=1,2&level=5&era=WWII&type=PROPAGANDA&outcome=FAILED&status=LEAKED")), 7);
});
```

- [ ] **Step 2: Comprobar que falla.** Ejecuta `npm test`: falla con «countActiveFilters is not exported» o similar.
- [ ] **Step 3: Implementar `countActiveFilters`.** Ejecuta `npm test`: pasan todos.
- [ ] **Step 4: Textos.** Esta es la única tarea que toca `messages/*.json` hasta la integración.
  - Añadir, en EN/ES:
    - `nav.skipToContent`: «Skip to content» / «Saltar al contenido».
    - `nav.switchLocale`: «Leer en español» / «Read in English»; es el `aria-label` del enlace al otro idioma, escrito en ese idioma y con `lang`.
    - `common.close`: «Close» / «Cerrar».
    - `catalog.filters.open`: `{count, plural, =0 {Filters} other {Filters · #}}` / `{count, plural, =0 {Filtros} other {Filtros · #}}`.
    - `catalog.filters.actor`: «Actor» / «Actor», que sustituye a `filters.country` (se borra).
    - `catalog.searchLabel`: «Search» / «Buscar».
    - `operation.level`: «Level {level}» / «Nivel {level}».
    - `operation.actors`, `operation.targets`, `operation.types`, `operation.outcome` y `operation.status`: «Actors / Targets / Type / Outcome / Status» y «Actores / Objetivos / Tipo / Resultado / Estado».
    - `operation.credibility`: «Credibility {value} of 5» / «Credibilidad {value} de 5».
    - `operation.shareVia`: «Share via {network}» / «Compartir en {network}».
    - `enums.sourceType.{GOVERNMENT,ACADEMIC,JOURNALISM,BOOK,LEAKED_DOC,VIDEO,WEBSITE}`: «Government / Academic / Journalism / Book / Leaked document / Video / Website» y «Gobierno / Académica / Periodismo / Libro / Documento filtrado / Vídeo / Web».
  - `catalog.resultsCount` pasa a plural ICU: `{count, plural, one {# operation} other {# operations}}` / `{count, plural, one {# operación} other {# operaciones}}`.
  - Borrar las claves que no usa nadie: `home.stats.contributors`, `home.recentlyAdded` y `operation.icebergLevel`. Comprueba antes con `grep -rn` que no las usa nadie, tampoco `src/components/iceberg`.
- [ ] **Step 5: Repaso del español en `messages/es.json`.**
  - Mayúscula solo en la primera palabra en `nav`, `home`, `catalog`, `operation`, `footer`, `errors` y `enums`. Por ejemplo, «Explorar el catálogo», «Operación de influencia», «Falsa bandera», «En curso», «Era digital», «Segunda Guerra Mundial» (nombre propio, se queda así) y «Guerra Fría» (también).
  - `enums.status.ALLEGED`: «Alegada» → «Presunta».
  - El inglés pasa a sentence case en esos mismos namespaces («Explore the catalog»).
  - No se toca el namespace `iceberg`.
- [ ] **Step 6: Verificar.**
  - Ejecuta `node -e 'for (const l of ["en","es"]) JSON.parse(require("fs").readFileSync("messages/"+l+".json","utf8"))' && npx tsc --noEmit && npm run lint && npm test`: pasan.
  - Ejecuta `node -e 'const a=require("./messages/en.json"),b=require("./messages/es.json");const k=(o,p="")=>Object.entries(o).flatMap(([x,v])=>typeof v==="object"?k(v,p+x+"."):[p+x]);const d=k(a).filter(x=>!k(b).includes(x)).concat(k(b).filter(x=>!k(a).includes(x)));if(d.length){console.error(d);process.exit(1)}'`: sale sin diferencias de claves entre idiomas.
  - **Los componentes que hoy usan claves renombradas o borradas** (`filters.country`, `operation.icebergLevel`) se arreglan en sus zonas: hasta entonces `tsc` no falla, porque next-intl no tipa las claves. Lista esos usos en el commit.
- [ ] **Step 7:** commit con `feat(ui): primitivas zenkit y textos del rediseño`.

### Task 3: Diccionario de actores y objetivos (en paralelo con las Tareas 1 y 2)

**Files:**
- Create: `content/actors.json`
- Modify: `src/lib/content/schema.ts`, `src/lib/content/load.ts`, `src/lib/content/index.ts`
- Test: `src/lib/content.test.ts`

**Interfaces:**
- Produces:
  - `actorNamesSchema = z.record(z.string().min(1), z.string().trim().min(1))` en `schema.ts`.
  - `loadActorNames(file: string): Record<string, string>` en `load.ts`. Lanza `ContentError(file, …)` si el JSON o el esquema fallan. Va aparte de `loadContent`, para no romper los fixtures que no traen el fichero.
  - En `index.ts`, ambas de servidor:
    - `localizeActor(value: string, locale: string): string` devuelve la traducción en `es` y, si falta o en `en`, el valor tal cual.
    - `getActorOptions(locale: string): { value: string; label: string }[]` toma los valores de `getDistinctActors()`, con `label = localizeActor(value, locale)`, y los ordena por `label` con `localeCompare(…, locale)`.

- [ ] **Step 1: Tests que fallan en `src/lib/content.test.ts`.**

```ts
test("el diccionario de actores cubre todos los actores y objetivos de content/", () => {
  const names = loadActorNames(path.join(process.cwd(), "content", "actors.json"));
  const values = new Set(getCatalogSummaries().flatMap((op) => [...op.actors, ...op.targets]));
  const missing = [...values].filter((v) => !(v in names));
  assert.deepEqual(missing, [], `faltan en content/actors.json: ${missing.join(", ")}`);
});

test("localizeActor traduce en español y devuelve el original en inglés o si falta", () => {
  assert.equal(localizeActor("CIA", "en"), "CIA");
  assert.equal(localizeActor("Unknown", "es"), "Desconocido");
  assert.equal(localizeActor("Valor que no existe", "es"), "Valor que no existe");
});

test("getActorOptions conserva el valor en inglés y ordena por el nombre mostrado", () => {
  const options = getActorOptions("es");
  assert.equal(options.length, getDistinctActors().length);
  assert.ok(options.every((o, i) => i === 0 || options[i - 1].label.localeCompare(o.label, "es") <= 0));
  assert.ok(options.some((o) => o.value === "Unknown" && o.label === "Desconocido"));
});

test("loadActorNames rechaza valores vacíos nombrando el fichero", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "actors-")), "actors.json");
  fs.writeFileSync(file, JSON.stringify({ CIA: "" }));
  assert.throws(() => loadActorNames(file), (e: Error) => e instanceof ContentError && e.message.startsWith(file));
});
```

- [ ] **Step 2: Comprobar que fallan.** Ejecuta `npm test`: los cuatro fallan por exports ausentes.
- [ ] **Step 3: Implementar `actorNamesSchema`, `loadActorNames`, `localizeActor` y `getActorOptions`.**
  - `index.ts` carga `content/actors.json` una vez por proceso, como el store.
  - El test de `getActorOptions` con «Unknown» supone que ese valor existe en `content/`. Si no es así, cambia el test por un valor real.
- [ ] **Step 4: Escribir `content/actors.json`.**
  - Una entrada por cada valor distinto de `actors` y `targets` en `content/operations/*/meta.json`. Sácalos con `node -e` sobre `getCatalogSummaries()`, o con `jq -s '[.[] | .actors[], .targets[]] | unique' content/operations/*/meta.json`.
  - Traducción como en la prensa española. Siglas y nombres propios tal cual («CIA», «KGB», «Jeffrey Epstein»). Países en español («Russia» → «Rusia»). «(alleged)» → «(presunto)» o «(presunta)» según el género del sustantivo. Genéricos traducidos («World leaders» → «Líderes mundiales»).
  - Claves ordenadas alfabéticamente.
- [ ] **Step 5: Verificar.** Ejecuta `npm test`: pasan todos, también el de cobertura del diccionario.
- [ ] **Step 6:** commit de `content/actors.json`, `src/lib/content/*` y `src/lib/content.test.ts` con `feat(content): diccionario de actores y objetivos en español`.

---

## Fase B — Zonas en paralelo (tras las Tareas 1–3)

Cada zona toca solo los ficheros de su lista. Si necesita un texto que no existe, usa el más cercano y lo anota en su informe; la integración lo añade.

### Task 4: Armazón y portada

**Files:**
- Create:
  - `src/components/layout/SiteHeader.tsx` (cliente)
  - `src/lib/locale-switch.ts`
  - `src/lib/locale-switch.test.ts`
- Modify:
  - `src/app/[locale]/layout.tsx`
  - `src/components/layout/Header.tsx`
  - `src/components/layout/MobileNav.tsx`
  - `src/components/layout/Footer.tsx`
  - `src/app/[locale]/page.tsx`
  - `src/components/home/HeroSection.tsx`
  - `src/components/home/StatsBar.tsx`
  - `src/components/home/FeaturedGrid.tsx`
  - `tests/static-export.test.ts` (solo añadir tests)

**Interfaces:**
- Consumes: `Container`, `SkipLink`, `Sheet*`, `OperationList` y `getAllOperationSlugs()`.
- Produces: `switchLocalePath(pathname: string, target: "en" | "es", pairs: readonly { slug: string; slugEs: string }[]): string`. `pathname` llega sin basePath, como lo da `usePathname()`. Devuelve una ruta con barra final.

- [ ] **Step 1: Tests que fallan en `src/lib/locale-switch.test.ts`.**

```ts
const pairs = [{ slug: "operation-paperclip", slugEs: "operacion-paperclip" }];
test("switchLocalePath lleva la ficha al slug del otro idioma", () => {
  assert.equal(switchLocalePath("/es/catalog/operacion-paperclip/", "en", pairs), "/en/catalog/operation-paperclip/");
  assert.equal(switchLocalePath("/en/catalog/operation-paperclip", "es", pairs), "/es/catalog/operacion-paperclip/");
});
test("switchLocalePath conserva las rutas sin slug y cae a la portada si no reconoce la ruta", () => {
  assert.equal(switchLocalePath("/es/catalog/", "en", pairs), "/en/catalog/");
  assert.equal(switchLocalePath("/en/legal/privacy/", "es", pairs), "/es/legal/privacy/");
  assert.equal(switchLocalePath("/en/iceberg/", "es", pairs), "/es/iceberg/");
  assert.equal(switchLocalePath("/es/catalog/no-existe/", "en", pairs), "/en/");
  assert.equal(switchLocalePath("/", "es", pairs), "/es/");
});
```

- [ ] **Step 2: Comprobar que fallan.** Ejecuta `npm test`: fallan por módulo inexistente.
- [ ] **Step 3: Implementar `switchLocalePath`.** Ejecuta `npm test`: pasan.
- [ ] **Step 4: Tests de export que fallan, en `tests/static-export.test.ts`.**

```ts
test("la cabecera es fija en el sitio y estática en el iceberg", () => {
  const header = (rel: string) => read(rel).match(/<header[^>]*>/)?.[0] ?? "";
  assert.match(header("es/index.html"), /\bsticky\b/);
  assert.doesNotMatch(header("es/iceberg/index.html"), /\bsticky\b/);
});
test("cada página localizada tiene un solo h1 y el enlace para saltar al contenido", () => {
  for (const rel of ["en/index.html", "es/catalog/index.html", "es/catalog/operacion-paperclip/index.html", "en/legal/terms/index.html"]) {
    const html = read(rel);
    assert.equal(html.match(/<h1[\s>]/g)?.length, 1, rel);
    assert.ok(html.includes('href="#main"') && html.includes('id="main"'), rel);
  }
});
```

  Estos tests solo se ejecutan en la integración (Tarea 8), porque necesitan un build.
- [ ] **Step 5: Armazón.**
  - `layout.tsx`: `<SkipLink />` como primer hijo del `<body>`, `<main id="main" tabIndex={-1}>` y `min-h-dvh` en el body (flex en columna, con el pie abajo). Pasa `getAllOperationSlugs()` a la cabecera.
  - `Header.tsx` (servidor) renderiza `SiteHeader` (cliente). `SiteHeader` lee `usePathname()` y aplica `sticky top-0 z-40` con cristal (`bg-background/80 backdrop-blur-md`, `border-b`) salvo cuando la ruta contiene `/iceberg`. Respeta `pt-[env(safe-area-inset-top)]`.
  - Escritorio: logo y wordmark a la izquierda; «Catálogo», el icono del iceberg con `aria-label` `nav.iceberg` y el idioma a la derecha.
  - Móvil: el idioma y el botón de menú, que abre `Sheet` con los enlaces de 44px. `MobileNav` pasa a usar `Sheet`.
  - El enlace de idioma usa `switchLocalePath`, con `hrefLang` y `lang` del destino.
  - `Footer.tsx`: un `<footer>` (el descenso lo cambia por selector), `Container` ancho, hairline arriba y una línea: «© año · Psyopedia · Privacidad · Términos». Enlaces de 44px de alto.
- [ ] **Step 6: Portada**, según el spec, en «Portada».
  - `HeroSection`: el pato con `priority` y tamaño explícito, un `<h1>`, la línea de `home.subtitle` y una sola acción principal (`bg-ink text-ice`, `min-h-11`) más el enlace secundario al iceberg.
  - `StatsBar`: `<dl>` en una fila con `border-t`, cifras en serif de 48px y etiquetas con `font-label`.
  - `FeaturedGrid`: `<h2>` y `OperationList`.
  - Todo dentro de `Container` ancho.
- [ ] **Step 7: Verificar.** Ejecuta `npx tsc --noEmit && npm run lint && npm test`: pasan.
- [ ] **Step 8:** commit de los ficheros de la lista con `feat(ui): armazón zenkit y portada`.

### Task 5: Catálogo

**Files:**
- Create:
  - `src/components/catalog/CatalogToolbar.tsx` (cliente)
  - `src/components/catalog/CatalogFilterSheet.tsx` (cliente)
- Modify:
  - `src/app/[locale]/catalog/page.tsx`
  - `src/components/catalog/CatalogLayout.tsx`
  - `src/components/catalog/CatalogBrowser.tsx`
  - `src/components/catalog/CatalogResults.tsx`
- Delete (`git rm`): `src/components/catalog/CatalogFilters.tsx`, `src/components/catalog/OperationGrid.tsx`

**Interfaces:**
- Consumes: `Container`, `Chip`, `Sheet*`, `OperationList`, `countActiveFilters`, `getActorOptions(locale)` y las funciones de `src/lib/catalog.ts` sin cambios.
- Produces:
  - `CatalogBrowser({ operations, actorOptions: { value: string; label: string }[], locale })` sustituye a la prop `actors: string[]`.
  - `CatalogLayout({ toolbar: ReactNode, results: ReactNode })`: una sola columna, sin lateral ni `<details>`.

- [ ] **Step 1: Página.** `page.tsx` usa `Container` ancho, `<h1>` `catalog.title` y pasa `getActorOptions(locale)`. El `Suspense` fallback renderiza `CatalogLayout` con una barra no interactiva de la misma altura (la búsqueda deshabilitada y los chips de nivel) y la página 1 sin filtros.
- [ ] **Step 2: `CatalogToolbar`.**
  - Input de búsqueda con `<label>` visible para lectores (`catalog.searchLabel`, puede ser `sr-only`) y placeholder `catalog.search`.
  - Cinco chips de nivel con `aria-pressed`, `min-h-11` y wrap.
  - Botón `catalog.filters.open` con el recuento de `countActiveFilters`, que abre la hoja.
  - **La búsqueda escribe con `router.replace`, no con `push`.** El valor del input se guarda en estado local, inicializado desde la URL, para no perder caracteres mientras la URL se actualiza. Los chips y la hoja siguen usando `push`. Siempre se borra `page` y, al escribir, `q`, como hace hoy `updateParams`.
- [ ] **Step 3: `CatalogFilterSheet`.**
  - Dentro de `Sheet`: ordenar (`catalog.sort.*`), era, tipo, resultado y estado (casillas nativas o la `Checkbox` de `ui/`, con `<fieldset>` y `<legend>`), y el actor (`<select>` nativo o la `Select` de `ui/`, con `actorOptions`, etiqueta `catalog.filters.actor` y valor en inglés en la URL).
  - `catalog.filters.clearAll` al pie.
- [ ] **Step 4: `CatalogResults`.**
  - Recuento con `catalog.resultsCount` en una línea `text-muted-foreground`, `OperationList` y paginación con enlaces de `min-h-11`.
  - `invalidFilters` y `noResults` como párrafo en línea, sin caja roja, con un enlace a `/${locale}/catalog/` que limpia los filtros. `role="status"` en el recuento.
- [ ] **Step 5: Verificar.** Ejecuta `npx tsc --noEmit && npm run lint && npm test`: pasan. `grep -rn "filters.country\|OperationGrid\|CatalogFilters" src` no devuelve nada.
- [ ] **Step 6: Prueba manual para la integración** (Review Focus 3). En `/es/catalog/`, al escribir «gladio» deprisa, el input muestra «gladio» entero, el foco sigue en el campo y «atrás» no recorre letra a letra.
- [ ] **Step 7:** commit con `feat(ui): catálogo zenkit con barra y hoja de filtros`.

### Task 6: Ficha de operación

**Files:**
- Create: `src/components/operation/OperationMeta.tsx`
- Modify:
  - `src/app/[locale]/catalog/[slug]/page.tsx`
  - `src/components/operation/OperationHeader.tsx`
  - `src/components/operation/OperationBody.tsx`
  - `src/components/operation/SourcesList.tsx`
  - `src/components/operation/RelatedOps.tsx`
  - `src/components/operation/ShareButtons.tsx`
- Test: `tests/static-export.test.ts` (solo añadir tests)

**Interfaces:**
- Consumes: `Container`, `LevelMark`, `Chip`, `OperationList`, `localizeActor(value, locale)` y las claves de `operation.*` y `enums.sourceType.*`.
- Produces: `OperationMeta({ operation: Operation, locale: string })`, un `<dl>` con hairlines.

- [ ] **Step 1: Test de export que falla.**

```ts
test("la ficha en español no deja textos fijos en inglés", () => {
  const html = read("es/catalog/operacion-paperclip/index.html");
  for (const english of ["Actors:", "Targets:", "Very High", "Leaked Document", "Iceberg Level"]) {
    assert.ok(!html.includes(english), english);
  }
  assert.ok(html.includes("Actores") && html.includes("Credibilidad"));
});
```

- [ ] **Step 2: Página.**
  - `Container size="page"`, con este orden: cabecera, metadatos, cuerpo, fuentes, etiquetas, relacionadas y compartir.
  - Fuera los `Separator` y `Badge`: el ritmo lo dan el espacio y los `border-t`.
  - El JSON-LD no cambia.
- [ ] **Step 3: `OperationHeader`.** LevelMark · era (`font-label`), el `<h1>` (serif 40–48px, `tracking-[-0.02em]`, peso 500) y los alias en `text-muted-foreground`. Tipos, estado y resultado pasan a `OperationMeta`.
- [ ] **Step 4: `OperationMeta`.** Las filas actores, objetivos, tipo, resultado y estado, con `dt` en `font-label` y `dd` en serif. Actores y objetivos pasan por `localizeActor` y se unen con «, ». Una fila sin valores no se muestra.
- [ ] **Step 5: `OperationBody`.** Mismo parser (sin HTML crudo), con tipografía de lectura: `p` de 19–20px, `leading-relaxed` (~1.6) y `mt-5`; `h2` de 26px con `mt-10`; listas con `pl-6 list-disc`.
- [ ] **Step 6: `SourcesList`.**
  - `<ol>` numerado con hairlines.
  - Tipo de fuente con `enums.sourceType.*`.
  - Credibilidad con 5 segmentos de 12×3px (`bg-ink` hasta el valor, `bg-border` el resto), dentro de `role="img"` con `aria-label` `operation.credibility`.
  - Título enlazado (`text-glint-deep`, `underline-offset-4`, `break-words`) con `target="_blank" rel="noopener noreferrer"`.
  - Fuera `credibilityConfig` y `sourceTypeLabels`.
- [ ] **Step 7: Etiquetas, relacionadas y compartir.**
  - Las etiquetas pasan a una línea de `Chip variant="outline"` al final del artículo.
  - `RelatedOps` usa `<h2>` y `OperationList`.
  - `ShareButtons` es una sola acción «Compartir» (`min-h-11`): `navigator.share` si existe y, si no, un menú pequeño (puede ser `Sheet` o un popover nativo) con X, Facebook, Reddit, WhatsApp y «Copiar enlace». La confirmación de copiado va en un `<span aria-live="polite">`. Los iconos SVG se conservan con `aria-hidden` y cada opción lleva `operation.shareVia`.
- [ ] **Step 8: Verificar.** Ejecuta `npx tsc --noEmit && npm run lint && npm test`: pasan. `grep -n "icebergLevel\b" src/components/operation` solo encuentra el campo de datos, no la clave de texto.
- [ ] **Step 9:** commit con `feat(ui): ficha de operación zenkit`.

### Task 7: Legales, 404 y error

**Files:**
- Modify:
  - `src/app/[locale]/legal/privacy/page.tsx`
  - `src/app/[locale]/legal/terms/page.tsx`
  - `src/app/[locale]/not-found.tsx`
  - `src/app/[locale]/error.tsx`
  - `src/app/not-found.tsx`
  - `src/app/global-error.tsx`

**Interfaces:**
- Consumes: `Container`, `Chip` y las claves de `errors.*`.

- [ ] **Step 1: Legales.** `Container size="page"`, `<h1>` con el estilo de la ficha, fecha en `font-label` y secciones con la tipografía de lectura de la Tarea 6. El contenido inline no cambia.
- [ ] **Step 2: `[locale]/not-found.tsx` y `error.tsx`.** `Container size="page"`, centrado en vertical (`min-h-[60dvh]`), `Chip` «404» o ninguno, `<h1>`, una línea y una sola acción (`bg-ink text-ice min-h-11`).
- [ ] **Step 3: `src/app/not-found.tsx` (la 404 real del export).**
  - Carga EB Garamond con `next/font/google`, la misma configuración que `[locale]/layout.tsx`, y aplica su variable al `<html>`.
  - El logo del pato con `asset("/logo.png")`, el `Chip` «404», el `<h1>` «Page not found», la línea en español con `lang="es"` y dos acciones de 44px (`/en/`, `/es/` con `lang="es"`).
  - Sin cabecera ni pie.
  - Ojo: `Link` de Next añade el basePath; comprueba que hoy lo hace también en esta página fuera de `[locale]`.
- [ ] **Step 4: `global-error.tsx`.** El mismo tratamiento mínimo que `error.tsx`, sin next-intl si hoy no lo usa.
- [ ] **Step 5: Verificar.** Ejecuta `npx tsc --noEmit && npm run lint && npm test`: pasan.
- [ ] **Step 6:** commit con `feat(ui): legales, 404 y error zenkit`.

---

## Fase C — Integración

### Task 8: Limpieza, build y verificación zenkit

**Files:**
- Delete (`git rm`), si ya no los importa nadie:
  - `src/components/catalog/OperationCard.tsx`
  - `src/components/ui/card.tsx`
  - `src/components/ui/badge.tsx`
  - `src/components/ui/separator.tsx`
  - `src/components/ui/textarea.tsx`
  - `src/components/ui/label.tsx`
  - y los que el `grep` deje huérfanos
- Modify: `messages/*.json` (solo las claves que pidan los informes de zona), `CLAUDE.md` (sección «Key Patterns»: las primitivas y los anchos)

- [ ] **Step 1:** recoger los informes de las Tareas 4–7, añadir las claves pedidas y borrar los ficheros huérfanos (comprueba cada uno con `grep -rn "<nombre>" src`).
- [ ] **Step 2: Comprobaciones estáticas.** Ejecuta `npx tsc --noEmit && npm run lint && npm test`: pasan.
- [ ] **Step 3: Build y test del export.** Ejecuta `export NEXT_PUBLIC_SITE_URL=http://127.0.0.1:4280/psyopedia && npm run build && npm run test:export`: pasan, incluidos los tests nuevos de las Tareas 4 y 6.
- [ ] **Step 4: Servir el export** con el servidor con Range de la skill `verify`, con el puerto 4280 reservado en `ccres`.
- [ ] **Step 5: Capturas en 375×667 y 1280×800** de `/es/`, `/es/catalog/`, `/es/catalog/?level=3&sort=title` (con la hoja abierta), `/es/catalog/operacion-paperclip/`, `/en/catalog/project-artichoke/`, `/es/legal/privacy/` y `/psyopedia/404.html`.
  - En cada página, `document.documentElement.scrollWidth - innerWidth === 0` y ningún error en consola.
  - Usa nombres de fichero nuevos en cada captura.
- [ ] **Step 6: Review Focus 3 y 4.**
  - Escribir deprisa en la búsqueda.
  - La hoja: abrir, `Tab` atrapado, `Escape`, foco devuelto a «Filtros» y el fondo sin scroll.
  - Los chips en 375 hacen wrap.
- [ ] **Step 7: El iceberg sin cambios.** Capturas de `/es/iceberg/` en 390×664 y 1280×800, comparadas con las del commit 93ca85a: cabecera no fija, panel del archivo igual y textos del expediente con su tipo de letra de siempre.
- [ ] **Step 8: Contraste.** Comprueba que `#4a5b70` y `#1f6f9c` sobre `#ffffff` dan 4.5:1 o más (calcúlalo con la fórmula de WCAG en `node -e`).
- [ ] **Step 9:** commit con `chore(ui): limpieza del rediseño zenkit` y una revisión de rama completa (`superpowers:requesting-code-review`) antes de proponer la fusión al usuario.
