"use client";

import { useId, useMemo } from "react";
import { useTranslations } from "next-intl";
import { Checkbox } from "@/components/ui/checkbox";
import { SheetContent } from "@/components/ui/sheet";
import { CATALOG_SORTS } from "@/lib/catalog";
import { Era, OperationStatus, OperationType, Outcome } from "@/lib/content/enums";

/** Una opción del filtro de actor: `value` en inglés (va a la URL) y `label` en el idioma de la página. */
export interface ActorOption {
  value: string;
  label: string;
}

/** Filtros de la hoja que admiten varios valores. */
export type CatalogListParam = "era" | "type" | "outcome" | "status";

/** Cada lista con sus valores; la leyenda sale de `catalog.filters.<key>` y cada opción de `enums.<key>.<valor>`. */
const LIST_FILTERS: readonly { key: CatalogListParam; values: readonly string[] }[] = [
  { key: "era", values: Object.values(Era) },
  { key: "type", values: Object.values(OperationType) },
  { key: "outcome", values: Object.values(Outcome) },
  { key: "status", values: Object.values(OperationStatus) },
];

/** El valor `level` de la URL se muestra con el texto `catalog.sort.icebergLevel`. */
const SORT_LABEL_KEYS: Record<(typeof CATALOG_SORTS)[number], string> = {
  newest: "newest",
  oldest: "oldest",
  level: "icebergLevel",
  title: "title",
};

const LEGEND = "font-label text-[11px] leading-5 tracking-[0.14em] uppercase text-muted-foreground";

// Borde de tinta al 50 %, como ui/input: el borde es lo único que marca el campo (3:1 sobre blanco).
const SELECT =
  "h-11 w-full min-w-0 rounded-lg border border-ink/50 bg-background px-3 text-base text-ink focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2";

interface CatalogFilterSheetProps {
  /** Valores marcados de cada lista, leídos de la URL. */
  selected: Record<CatalogListParam, readonly string[]>;
  sort: string;
  /** Valor en inglés del actor elegido, o cadena vacía. */
  actor: string;
  actorOptions: readonly ActorOption[];
  activeCount: number;
  /** Operaciones que pasan los filtros; null si la URL trae filtros no válidos. */
  resultCount: number | null;
  onToggle: (key: CatalogListParam, value: string) => void;
  onSelect: (key: "sort" | "actor", value: string) => void;
  onClearAll: () => void;
}

/**
 * Contenido de la hoja «Filtros»: orden, actor y las listas de era, tipo,
 * resultado y estado. Va dentro del <Sheet> de CatalogToolbar, que lleva el
 * botón que la abre y escribe la URL; aquí solo se pinta el formulario.
 */
export function CatalogFilterSheet({
  selected,
  sort,
  actor,
  actorOptions,
  activeCount,
  resultCount,
  onToggle,
  onSelect,
  onClearAll,
}: CatalogFilterSheetProps) {
  const t = useTranslations("catalog");
  const tEnum = useTranslations("enums");
  const sortId = useId();
  const actorId = useId();
  // Un actor de la URL que no está en la lista se conserva como opción para que el campo no mienta.
  const unknownActor = actor !== "" && !actorOptions.some((option) => option.value === actor);
  // Dos valores distintos pueden compartir traducción («U.S. Army» y «United States Army» son los
  // dos «Ejército de Estados Unidos»): esas opciones añaden el valor original para distinguirse.
  const actorLabels = useMemo(() => {
    const uses = new Map<string, number>();
    for (const { label } of actorOptions) uses.set(label, (uses.get(label) ?? 0) + 1);
    return actorOptions.map(({ value, label }) => ((uses.get(label) ?? 0) > 1 ? `${label} (${value})` : label));
  }, [actorOptions]);

  return (
    <SheetContent title={t("filters.title")}>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={sortId} className={LEGEND}>
            {t("sort.label")}
          </label>
          <select id={sortId} value={sort} onChange={(event) => onSelect("sort", event.target.value)} className={SELECT}>
            {CATALOG_SORTS.map((value) => (
              <option key={value} value={value}>
                {t(`sort.${SORT_LABEL_KEYS[value]}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={actorId} className={LEGEND}>
            {t("filters.actor")}
          </label>
          {/* El valor es siempre el nombre en inglés: dos actores distintos pueden compartir traducción. */}
          <select id={actorId} value={actor} onChange={(event) => onSelect("actor", event.target.value)} className={SELECT}>
            <option value="">{t("filters.all")}</option>
            {unknownActor && <option value={actor}>{actor}</option>}
            {actorOptions.map((option, index) => (
              <option key={option.value} value={option.value}>
                {actorLabels[index]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-8 grid gap-x-6 gap-y-8 sm:grid-cols-2">
        {LIST_FILTERS.map(({ key, values }) => (
          <fieldset key={key} className="min-w-0">
            <legend className={LEGEND}>{t(`filters.${key}`)}</legend>
            <div className="mt-1 flex flex-col">
              {values.map((value) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 text-base leading-snug text-ink">
                  <Checkbox checked={selected[key].includes(value)} onCheckedChange={() => onToggle(key, value)} />
                  {tEnum(`${key}.${value}`)}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      {/*
        Pie fijo al fondo de la hoja, con el recuento en vivo (en móvil la hoja tapa
        los resultados). El área con scroll de SheetContent tiene px-4 md:px-6 py-5 y
        el sticky respeta ese relleno: el bottom y los márgenes negativos lo pegan al borde.
      */}
      <div className="sticky -bottom-5 z-10 -mx-4 mt-8 -mb-5 flex min-h-14 items-center justify-between gap-4 border-t border-border bg-background px-4 md:-mx-6 md:px-6">
        <p role="status" className={LEGEND}>
          {resultCount === null ? null : t("resultsCount", { count: resultCount })}
        </p>
        {/* aria-disabled y no disabled: el botón no pierde el foco al vaciar los filtros. */}
        <button
          type="button"
          aria-disabled={activeCount === 0}
          onClick={() => {
            if (activeCount > 0) onClearAll();
          }}
          className="-mr-3 inline-flex min-h-11 shrink-0 items-center rounded-[6px] px-3 text-base text-glint-deep underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2 aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-disabled:no-underline"
        >
          {t("filters.clearAll")}
        </button>
      </div>
    </SheetContent>
  );
}
