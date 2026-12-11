"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { SearchIcon, SlidersHorizontalIcon } from "lucide-react";
import { CatalogFilterSheet } from "@/components/catalog/CatalogFilterSheet";
import type { ActorOption, CatalogListParam } from "@/components/catalog/CatalogFilterSheet";
import { Chip } from "@/components/ui/chip";
import { Input } from "@/components/ui/input";
import { LevelMark } from "@/components/ui/level-mark";
import { Sheet, SheetTrigger } from "@/components/ui/sheet";
import { countActiveFilters } from "@/lib/catalog";
import { cn } from "@/lib/utils";

const LEVELS = [1, 2, 3, 4, 5] as const;

/** Botón «Filtros», compartido con la barra estática para que las dos midan lo mismo. */
const FILTERS_BUTTON =
  "ml-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-[6px] border border-ink/50 px-3.5 text-base leading-none text-ink transition-[transform,background-color] ease-spring hover:bg-muted motion-safe:active:scale-[0.96] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50";

/** Valores de un parámetro de lista (`level=1,2&level=5`), separados por comas y sin vacíos. */
function listValues(params: URLSearchParams, key: string): string[] {
  return params
    .getAll(key)
    .flatMap((value) => value.split(","))
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Escribe los filtros en la URL con la History API nativa, que Next sincroniza
 * con useSearchParams sin volver a pedir la página: en el export estático,
 * router.push y router.replace descargan otra vez el payload RSC del catálogo
 * en cada cambio. Parte de window.location, que ya trae la escritura anterior
 * aunque React aún no la haya pintado, así que dos cambios seguidos no se pisan.
 * Siempre vuelve a la primera página.
 */
/** Parámetros que se eligen dentro de la hoja de filtros. */
const SHEET_PARAMS = ["sort", "era", "type", "outcome", "status", "actor"] as const;

function writeCatalogParams(mode: "push" | "replace", update: (params: URLSearchParams) => void) {
  const params = new URLSearchParams(window.location.search);
  params.delete("page");
  update(params);
  const query = params.toString();
  const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

interface CatalogToolbarProps {
  actorOptions: readonly ActorOption[];
  /** Operaciones que pasan los filtros; null si la URL trae filtros no válidos. */
  resultCount: number | null;
}

/**
 * Barra del catálogo: búsqueda, los cinco niveles como chips y el botón
 * «Filtros», que abre la hoja con el resto. Todo vive en la URL.
 */
export function CatalogToolbar({ actorOptions, resultCount }: CatalogToolbarProps) {
  const t = useTranslations("catalog");
  const searchParams = useSearchParams();
  const urlSearch = searchParams.get("search") ?? searchParams.get("q") ?? "";
  // Mientras se escribe, el campo manda sobre la URL: así no se pierden letras
  // si la URL llega con retraso. Al salir del campo vuelve a reflejar la URL.
  const [draft, setDraft] = useState<string | null>(null);

  useEffect(() => {
    // Atrás y adelante cambian la URL desde fuera, aunque el foco siga en el campo.
    const release = () => setDraft(null);
    window.addEventListener("popstate", release);
    return () => window.removeEventListener("popstate", release);
  }, []);

  // La búsqueda reemplaza la entrada del historial: «atrás» no recorre letra a letra.
  const search = (value: string) => {
    setDraft(value);
    writeCatalogParams("replace", (params) => {
      params.delete("q");
      if (value.trim()) params.set("search", value);
      else params.delete("search");
    });
  };

  // Los chips y la hoja sí añaden una entrada por cambio.
  const toggle = (key: "level" | CatalogListParam, value: string) =>
    writeCatalogParams("push", (params) => {
      const current = listValues(params, key);
      const next = current.includes(value) ? current.filter((item) => item !== value) : [...current, value];
      params.delete(key);
      if (next.length > 0) params.set(key, next.join(","));
    });

  const select = (key: "sort" | "actor", value: string) =>
    writeCatalogParams("push", (params) => {
      if (value === "" || (key === "sort" && value === "newest")) params.delete(key);
      else params.set(key, value);
    });

  // La hoja solo cuenta y limpia lo que contiene: la búsqueda y los niveles
  // están fuera, a la vista, y se quitan desde allí.
  const clearSheet = () =>
    writeCatalogParams("push", (params) => {
      for (const key of SHEET_PARAMS) params.delete(key);
    });

  const sheetParams = new URLSearchParams();
  for (const key of SHEET_PARAMS) for (const value of searchParams.getAll(key)) sheetParams.append(key, value);
  const activeCount = countActiveFilters(sheetParams);

  return (
    <ToolbarFrame
      search={<SearchField value={draft ?? urlSearch} onChange={search} onBlur={() => setDraft(null)} />}
    >
      <LevelChips selected={listValues(searchParams, "level")} onToggle={(level) => toggle("level", level)} />
      <Sheet>
        <SheetTrigger className={FILTERS_BUTTON}>
          <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
          {t("filters.open", { count: activeCount })}
        </SheetTrigger>
        <CatalogFilterSheet
          selected={{
            era: listValues(searchParams, "era"),
            type: listValues(searchParams, "type"),
            outcome: listValues(searchParams, "outcome"),
            status: listValues(searchParams, "status"),
          }}
          sort={searchParams.get("sort") ?? "newest"}
          actor={searchParams.get("actor") ?? ""}
          actorOptions={actorOptions}
          activeCount={activeCount}
          resultCount={resultCount}
          onToggle={toggle}
          onSelect={select}
          onClearAll={clearSheet}
        />
      </Sheet>
    </ToolbarFrame>
  );
}

/**
 * Barra del HTML estático mientras carga el cliente: la misma maquetación y
 * altura que CatalogToolbar, con la búsqueda, los chips y el botón deshabilitados.
 */
export function CatalogToolbarFallback() {
  const t = useTranslations("catalog");

  return (
    <ToolbarFrame search={<SearchField value="" disabled />}>
      <LevelChips selected={[]} />
      <button type="button" disabled className={FILTERS_BUTTON}>
        <SlidersHorizontalIcon aria-hidden="true" className="size-4" />
        {t("filters.open", { count: 0 })}
      </button>
    </ToolbarFrame>
  );
}

/**
 * Una sola fila flexible: la búsqueda ocupa su propia línea hasta `lg`, y los
 * chips y el botón hacen wrap sin desbordar (a 375px, dos o tres líneas). Desde
 * `lg` todo cabe en una fila.
 */
function ToolbarFrame({ search, children }: { search: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2">
      <div className="mb-2 basis-full lg:mr-4 lg:mb-0 lg:basis-64 lg:grow">{search}</div>
      {children}
    </div>
  );
}

interface SearchFieldProps {
  value: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  disabled?: boolean;
}

function SearchField({ value, onChange, onBlur, disabled }: SearchFieldProps) {
  const t = useTranslations("catalog");
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // Intro, o «Buscar» en el teclado del móvil, solo cierra el teclado: los resultados ya están al día.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    inputRef.current?.blur();
  };

  return (
    <form role="search" onSubmit={submit} className="relative">
      <label htmlFor={id} className="sr-only">
        {t("searchLabel")}
      </label>
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        ref={inputRef}
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        placeholder={t("search")}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange?.(event.currentTarget.value)}
        onBlur={onBlur}
        className="pl-10"
      />
    </form>
  );
}

/**
 * Los cinco niveles del iceberg como interruptores (`aria-pressed`). El botón
 * da la zona de toque de 44px y el chip de dentro, el aspecto: relleno de
 * tinta si está activo y borde si no, con el mismo grosor para que no salte.
 */
function LevelChips({ selected, onToggle }: { selected: readonly string[]; onToggle?: (level: string) => void }) {
  const t = useTranslations("catalog");

  // display: contents conserva el wrap de la barra (los chips siguen siendo
  // hijos del flex); el grupo sigue en el árbol de accesibilidad con su nombre.
  return (
    <div role="group" aria-label={t("sort.icebergLevel")} className="contents">
      {LEVELS.map((level) => {
        const pressed = selected.includes(String(level));

        return (
          <button
            key={level}
            type="button"
            aria-pressed={pressed}
            disabled={!onToggle}
            onClick={() => onToggle?.(String(level))}
            className="group inline-flex min-h-11 items-center focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50"
          >
            <Chip
              variant={pressed ? "surface" : "outline"}
              className={cn(
                "h-7 border transition-[transform,background-color,border-color] ease-spring motion-safe:group-active:scale-[0.96]",
                "group-focus-visible:ring-2 group-focus-visible:ring-glint-deep group-focus-visible:ring-offset-2",
                pressed ? "border-ink" : "border-ink/50 group-hover:border-ink",
              )}
            >
              <LevelMark level={level} />
            </Chip>
          </button>
        );
      })}
    </div>
  );
}
