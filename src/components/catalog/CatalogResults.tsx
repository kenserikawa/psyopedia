import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { OperationList } from "@/components/catalog/OperationList";
import type { CatalogPage } from "@/lib/catalog";
import { cn } from "@/lib/utils";

interface CatalogResultsProps {
  /** null cuando los filtros de la URL no son válidos. */
  result: CatalogPage | null;
  locale: string;
  queryString: string;
}

const LABEL = "font-label text-[11px] leading-5 tracking-[0.14em] uppercase text-muted-foreground";

const TEXT_LINK =
  "inline-flex min-h-11 items-center gap-1.5 rounded-[6px] text-base text-glint-deep underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2";

/**
 * Recuento, lista y paginación. Los filtros no válidos y la búsqueda sin
 * resultados ocupan el sitio del recuento, en la misma región `role="status"`,
 * con un enlace que limpia los filtros. Sirve en el servidor y en el cliente.
 */
export function CatalogResults({ result, locale, queryString }: CatalogResultsProps) {
  const t = useTranslations("catalog");
  const empty = !result || result.total === 0;
  const status = !result
    ? t("invalidFilters")
    : result.total === 0
      ? t("noResults")
      : t("resultsCount", { count: result.total });

  const pageHref = (page: number) => {
    const query = new URLSearchParams(queryString);
    query.set("page", String(page));
    return `/${locale}/catalog/?${query}`;
  };

  return (
    <>
      <p role="status" className={empty ? "text-lg leading-snug text-ink" : LABEL}>
        {status}
      </p>
      {empty ? (
        <Link href={`/${locale}/catalog/`} className={cn(TEXT_LINK, "mt-1")}>
          {t("filters.clearAll")}
        </Link>
      ) : (
        <div className="mt-3">
          <OperationList operations={result.operations} locale={locale} queryString={queryString} />
        </div>
      )}
      {result && result.totalPages > 1 && (
        <nav aria-label={t("pagination.label")} className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-4">
          {result.page > 1 ? (
            <Link
              href={pageHref(result.page - 1)}
              rel="prev"
              className={cn(TEXT_LINK, "justify-self-start text-ink no-underline hover:text-glint-deep")}
            >
              <ChevronLeftIcon aria-hidden="true" className="size-4" />
              {t("pagination.previous")}
            </Link>
          ) : (
            <span />
          )}
          <span aria-current="page" className={cn(LABEL, "text-center")}>
            {t("pagination.page", { page: result.page, totalPages: result.totalPages })}
          </span>
          {result.page < result.totalPages ? (
            <Link
              href={pageHref(result.page + 1)}
              rel="next"
              className={cn(TEXT_LINK, "justify-self-end text-ink no-underline hover:text-glint-deep")}
            >
              {t("pagination.next")}
              <ChevronRightIcon aria-hidden="true" className="size-4" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
