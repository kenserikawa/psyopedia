import { useTranslations } from "next-intl";
import type { Source } from "@/lib/content/types";
import { cn } from "@/lib/utils";

interface SourcesListProps {
  sources: Source[];
  className?: string;
}

const SEGMENTS = [1, 2, 3, 4, 5] as const;

/**
 * Fuentes de la ficha: lista numerada con líneas finas, el tipo de fuente
 * traducido y la credibilidad como medidor de 5 segmentos en tinta, con su
 * texto accesible («Credibilidad 4 de 5»).
 */
export function SourcesList({ sources, className }: SourcesListProps) {
  const t = useTranslations("operation");
  const tEnums = useTranslations("enums");

  if (sources.length === 0) return null;

  return (
    <section aria-labelledby="operation-sources" className={className}>
      <h2 id="operation-sources" className="text-[26px] leading-tight font-medium tracking-[-0.02em] text-ink">
        {t("sources")}
      </h2>
      {/* role="list" conserva la semántica de lista en Safari, que la quita con list-style: none. */}
      <ol role="list" className="mt-5 divide-y divide-border border-y border-border">
        {sources.map((source, index) => (
          <li key={source.id} className="grid grid-cols-[2rem_minmax(0,1fr)] items-baseline gap-x-2 py-4">
            {/* El número es decorativo: la lista ordenada ya da la posición al lector de pantalla. */}
            <span
              aria-hidden="true"
              className="font-label text-[11px] leading-none tracking-[0.14em] text-muted-foreground tabular-nums"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0">
              <p className="text-lg leading-snug break-words text-ink">
                {source.url ? (
                  <a
                    href={source.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-[2px] break-words text-glint-deep underline decoration-glint-deep/40 underline-offset-4 transition-colors hover:decoration-glint-deep focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2"
                  >
                    {source.title}
                  </a>
                ) : (
                  source.title
                )}
              </p>
              <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-label text-[11px] leading-none tracking-[0.14em] uppercase text-muted-foreground">
                <span>{tEnums(`sourceType.${source.type}`)}</span>
                <span aria-hidden="true">·</span>
                <span
                  role="img"
                  aria-label={t("credibility", { value: source.credibility })}
                  className="inline-flex items-center gap-[3px]"
                >
                  {SEGMENTS.map((segment) => (
                    <span
                      key={segment}
                      className={cn("h-[3px] w-3", segment <= source.credibility ? "bg-ink" : "bg-ink/50")}
                    />
                  ))}
                </span>
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
