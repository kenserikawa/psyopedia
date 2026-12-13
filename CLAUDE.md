# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

## Build & Development Commands

```bash
npm run dev          # Start dev server (Turbopack, port 3000)
npm run build        # Static export to out/ (output: "export")
npm run lint         # Run ESLint
npm test             # Unit tests with Node + tsx (content, catalog, site URLs, iceberg geometry)
npm run test:export  # Inspect out/ after a build (same NEXT_PUBLIC_SITE_URL as the build)
npm run render:descent -- --phase profile [--widen 1.8 --squash 0.7 --rotation …]  # Re-render the portrait iceberg profile (public/iceberg/profile-*.webp + calibration)
npx tsx scripts/render-descent/tune-profile.ts  # After a profile render: prints PROFILE_FRAMES for src/lib/iceberg-profile.ts
```

There is no `npm run start`: the build is plain HTML. Preview it by serving `out/` (see the `verify` skill).

## Architecture

**Bilingual psyops encyclopedia, fully static** — Next.js 16 App Router exported with `output: "export"` and served from GitHub Pages. No database, no users, no API. Two locales (EN/ES) via next-intl with locale-prefixed routing (`/en/...`, `/es/...`).

### Tech Stack
- **Next.js 16** with App Router, TypeScript strict, `output: "export"`, `trailingSlash: true`
- **Content as files** in `content/`, validated with **Zod** at build time
- **next-intl** for i18n — routing config at `src/i18n/`, messages at `messages/`
- **Base UI** primitives + Tailwind CSS 4 — `src/components/ui/` (`sheet`, `chip`, `level-mark`, `input`, `checkbox`)
- **next/og** for OG images, generated at build as real `.png` files
- **Report typography** — the whole site is set in **IBM Plex Mono**, uppercase (`.report` on `<body>`, `globals.css`), like a declassified file; `caps` / `caption-caps` for interface text. Fonts are loaded once in `src/lib/fonts.ts` (`next/font/google`, variables on `<html>` via `fontVariables`); Plex Mono uses `adjustFontFallback: false` because next/font would otherwise fall back to a size-adjusted Arial. Do not go back to the system mono: each phone renders a different one (SF Mono, Droid Sans Mono with a single weight) and the OG could never match. The iceberg descent uses it too (EB Garamond is gone; `font-sans`, `font-mono` and `font-heading` all point to Plex Mono). The OG images use the same IBM Plex Mono in uppercase (TTF downloaded in `src/lib/og.tsx`)

### Content
- `content/tags.json` — tag dictionary `{ "<slug>": { "name", "nameEs" } }`
- `content/actors.json` — Spanish names for every actor/target value `{ "<English value>": "<Spanish>" }`; a test fails if a value in `content/operations` has no entry. `localizeActor()` / `getActorOptions()` read it; URLs keep the English value
- `content/operations/<slug>/meta.json` + `body.en.md` + `body.es.md` — one folder per operation; folder name = English slug
- Bodies are not full Markdown: `OperationBody` understands only `## ` headings, `- ` list items, `**bold**` (`src/lib/body-markup.ts`, cut along the redaction bars) and plain paragraphs; anything else shows literally
- `src/lib/content/`: `enums.ts` and `types.ts` (client-safe), `schema.ts` (Zod), `load.ts` (`loadContent(dir)`, throws `ContentError` naming file and field), `index.ts` (server-only API: `getHomepageData`, `getCatalogSummaries`, `getDistinctActors`, `getOperationForLocale`, `getAllOperationSlugs`, `getIcebergData`)
- `related` is declared once and shown on both operations
- An invalid content file stops `npm test` and the build

### 3D Iceberg Visualization
The `/[locale]/iceberg` route is a scroll-driven 3D experience built with:
- **@react-three/fiber + drei** for the Three.js scene (`src/components/iceberg/`)
- **GSAP + Lenis** for scroll-driven camera animation through 5 depth levels
- **Zustand** store (`useIcebergStore.ts`) tracks activeLevel, scrollProgress, hoveredOperationId
- Level config (camera positions, fog, colors) defined in `constants.ts`
- All iceberg components are client-side (`"use client"`)
- **Portrait = profile** — on a phone held upright the descent is not the video: it is the whole iceberg seen side-on (a pre-rendered image of our own scene, `public/iceberg/profile-overview.webp` plus four `profile-strip-*.webp` loaded on demand), painted on a canvas by `descent/ProfileRenderer.ts`, with a scroll camera that flies from the overview into each level and back out. The maths (calibration, camera keys `viewAt`, dot regions `profileRegion`, strip choice, end-row alignment) lives in `src/lib/iceberg-profile.ts` and is unit-tested; `ProfileRail.tsx` replaces `ScrollDepthIndicator` with a mini iceberg and an «you are here» box. Landscape and desktop keep the video. Rotating keeps the scroll progress. If a level gains content and the `iceberg-profile` dot test fails, re-run `tune-profile.ts` and paste the new `PROFILE_FRAMES`; if the render changes, re-run both commands above
- **Mobile** — the stage is `100vh` (the large viewport on phones), so anything anchored to the bottom adds `--fold` (`100lvh - 100svh`, the browser toolbar; 0 on desktop, defined in `descent.module.css`). Touch: first tap on a dot opens the dossier sheet (placed in the half of the screen without the dot), second tap or its link opens the operation; leaving the station closes it. The stage is `overflow: clip`, not `hidden`: its content overflows it, and a scroll container gets shifted sideways by any scroll-into-view (focus, automated clicks). In portrait the story has a 30vh tail (`--tail`, equal to `ArchivePanel`'s `-mt-[30vh]`) so the archive only rises after progress 1; `scrollRange()` subtracts it. Rail jumps land on `jumpProgress()`, the middle of each plateau once text and dots are fully in (unit-tested)

### Key Patterns
- **Server components by default** — `"use client"` only for interactive components (site header, catalog browser and filters, mobile nav, share buttons, iceberg 3D)
- **Data** — pages call `@/lib/content` directly; it reads `content/` once per build process. Never import it from a client component (it uses `fs`).
- **Catalog** — the server renders page 1 unfiltered as the `Suspense` fallback; `CatalogBrowser` reads the URL with `useSearchParams` and applies `parseCatalogFilters` + `filterCatalog` (`src/lib/catalog.ts`) in the browser. `CatalogToolbar` writes filters with the native `history.pushState`/`replaceState` (search uses replace), which Next keeps in sync with `useSearchParams`; do not switch to `router.push`, which refetches the RSC payload on every change in the static export
- **URLs** — `src/lib/site.ts`: `SITE_URL` and `BASE_PATH` come from `NEXT_PUBLIC_SITE_URL`. Use `pageUrl()` for absolute page URLs (trailing slash), `asset()` for files in `public/` (next/image and three.js do not add the basePath), `ogImageUrl()` for OG images
- **SEO** — `src/lib/seo.ts` for operation metadata/JSON-LD, static sitemap at `src/app/sitemap.ts`
- **Locale-aware content** — dual fields (title/titleEs, bodyEn/bodyEs, slug/slugEs); components select by locale prop
- **Tests** — `npm test` uses Node's built-in runner through tsx; `npm run test:export` checks the exported `out/`
- **Layout (zenkit)** — only two content widths: `<Container size="page">` (720px: operation, legal, errors) and `<Container>` (`wide`, 1080px: home, catalog, header, footer). Tokens in `globals.css`: `ink`, `ice`, `glint-deep` (accent and focus ring), `font-label` (IBM Plex Mono, uppercase, ≥11px; the iceberg's `--mono` points to it too), `ease-spring`. Hairlines (`border-border`) instead of cards; 44px touch targets; focus `focus-visible:outline-hidden` + `ring-glint-deep` (never `outline-none`: forced-colors mode drops the ring); motion only under `motion-safe:`
- **Header** — `SiteHeader` is sticky everywhere except `/iceberg` (it would cover the descent); the language link uses `switchLocalePath()` (`src/lib/locale-switch.ts`) to reach the same page in the other locale. Add new slug-less routes to its `STATIC_ROUTES` (a test checks it)
- **Copy** — every string lives in `messages/{en,es}.json`; Spanish uses sentence case

### Static Export Gotchas
- Every layout and page under `[locale]` calls `setRequestLocale(locale)` before using next-intl; without it the route turns dynamic and the export fails
- Dynamic segments export `generateStaticParams` and `dynamicParams = false`
- No middleware: `/` is a static page that redirects with an inline script (`rootRedirectScript`) and a meta refresh fallback
- `next.config.ts` cannot import local TS modules: it repeats the `BASE_PATH` computation from `src/lib/site.ts` (`test:export` checks they match)
- OG images are route handlers under `src/app/og/` that emit `.png` files; do not use `opengraph-image.tsx` (GitHub Pages would serve an extensionless file)
- OG images (`src/lib/og.tsx`) download IBM Plex Mono as TTF from Google Fonts at build time (satori cannot use system fonts or next/font's woff2), so the build needs network, as `next/font` already does
- Never run `next build` while `next dev` is running: they share `.next`
- After deleting a route, `npx tsc --noEmit` can fail on stale `.next/dev/types` until `next dev` runs again; that cache is local only
- Read `node_modules/next/dist/docs/` for current API docs when unsure about conventions

### Route Structure
- `/` — static redirect to `/en/` or `/es/` by browser language
- `/[locale]` — Homepage (hero, stats, featured ops)
- `/[locale]/catalog` — Catalog with client-side filters and pagination (URL query driven)
- `/[locale]/catalog/[slug]` — Operation detail with body, sources, tags and related operations
- `/[locale]/iceberg` — Scroll-driven 3D experience (`IcebergJourneyWrapper` → `IcebergJourney`)
- `/[locale]/legal/{privacy,terms}` — Legal pages (bilingual content inline)
- `/og/[locale]/home.png`, `/og/[locale]/catalog/<slug>.png` — OG images
- `404.html` — single bilingual 404 (`src/app/not-found.tsx`)

### Environment Variables
Only `NEXT_PUBLIC_SITE_URL` (default `https://psyopedia.org`). Its path is the basePath: `https://kenserikawa.github.io/psyopedia` → `/psyopedia`. In CI it comes from the repository variable `SITE_URL`.

### Deployment
`.github/workflows/deploy.yml` tests, builds and publishes `out/` to GitHub Pages on every push to `master`. See README for the one-time setup and custom domains.

### next-intl Setup
- Plugin wraps Next config via `next-intl/plugin` pointing to `src/i18n/request.ts`
- Routing config (`src/i18n/routing.ts`): locales `["en", "es"]`, default `"en"`
- Message bundles at `messages/en.json` and `messages/es.json`
