import { useTranslations } from "next-intl";
import { OperationList } from "@/components/catalog/OperationList";
import type { OperationSummary } from "@/lib/content/types";

interface FeaturedGridProps {
  operations: OperationSummary[];
  locale: string;
}

/** Operaciones destacadas de la portada: un título corto y la lista con líneas finas. */
export function FeaturedGrid({ operations, locale }: FeaturedGridProps) {
  const t = useTranslations("home");

  // Sin destacadas no queda un título suelto sobre una lista vacía: la sección no se pinta.
  if (operations.length === 0) return null;

  return (
    <section aria-labelledby="featured-title" className="mt-16 md:mt-24">
      <h2 id="featured-title" className="caps text-ink">
        {t("featured")}
      </h2>
      <div className="mt-4">
        <OperationList operations={operations} locale={locale} />
      </div>
    </section>
  );
}
