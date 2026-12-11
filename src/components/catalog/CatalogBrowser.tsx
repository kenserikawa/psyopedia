"use client";

import { useSearchParams } from "next/navigation";
import type { ActorOption } from "@/components/catalog/CatalogFilterSheet";
import { CatalogLayout } from "@/components/catalog/CatalogLayout";
import { CatalogResults } from "@/components/catalog/CatalogResults";
import { CatalogToolbar } from "@/components/catalog/CatalogToolbar";
import { catalogSearchParams, filterCatalog, parseCatalogFilters } from "@/lib/catalog";
import type { OperationSummary } from "@/lib/catalog";

interface CatalogBrowserProps {
  operations: OperationSummary[];
  /** Opciones del filtro de actor, ya traducidas y ordenadas en el servidor (getActorOptions). */
  actorOptions: ActorOption[];
  locale: string;
}

/** Aplica en el navegador los filtros de la URL sobre todas las operaciones. */
export function CatalogBrowser({ operations, actorOptions, locale }: CatalogBrowserProps) {
  const searchParams = useSearchParams();
  const parsed = parseCatalogFilters(searchParams);
  const result = parsed.success ? filterCatalog(operations, { ...parsed.filters, locale }) : null;

  return (
    <CatalogLayout
      toolbar={<CatalogToolbar actorOptions={actorOptions} resultCount={result?.total ?? null} />}
      results={
        <CatalogResults result={result} locale={locale} queryString={catalogSearchParams(searchParams).toString()} />
      }
    />
  );
}
