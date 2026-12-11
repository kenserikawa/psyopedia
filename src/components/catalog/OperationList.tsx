import Link from "next/link";
import { useTranslations } from "next-intl";
import { LevelMark } from "@/components/ui/level-mark";
import type { OperationSummary } from "@/lib/content/types";

interface OperationListProps {
  operations: OperationSummary[];
  locale: string;
  /** Filtros del catálogo que viajan a la ficha, sin el «?». */
  queryString?: string;
}

/**
 * Lista de operaciones separada por líneas finas, sin tarjetas ni etiquetas.
 * Cada fila es un enlace de bloque completo a la ficha. Sirve en la portada,
 * el catálogo y las relacionadas, en componentes de servidor y de cliente.
 */
export function OperationList({ operations, locale, queryString }: OperationListProps) {
  const t = useTranslations("enums");

  if (operations.length === 0) return null;

  return (
    <ul role="list" className="divide-y divide-border border-y border-border">
      {operations.map((operation) => {
        const es = locale === "es";
        const slug = es ? operation.slugEs : operation.slug;

        return (
          <li key={operation.id}>
            <Link
              href={`/${locale}/catalog/${slug}${queryString ? `?${queryString}` : ""}`}
              className="group flex min-h-11 flex-col gap-2 py-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2"
            >
              {/* El título va primero en el DOM para que el lector de pantalla nombre el enlace por él; el nivel y la era se ven encima. */}
              <span className="text-xl leading-snug font-medium tracking-[-0.01em] break-words text-ink transition-colors group-hover:text-glint-deep md:text-[22px]">
                {es ? operation.titleEs : operation.title}
              </span>
              <span className="order-first flex flex-wrap items-center gap-x-2 gap-y-1 font-label text-[11px] leading-none tracking-[0.14em] uppercase text-muted-foreground">
                <LevelMark level={operation.icebergLevel} />
                <span aria-hidden="true">·</span>
                <span>{t(`era.${operation.era}`)}</span>
              </span>
              <span className="line-clamp-2 text-base leading-relaxed text-muted-foreground">
                {es ? operation.excerptEs : operation.excerpt}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
