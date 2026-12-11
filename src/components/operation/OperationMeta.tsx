import { useTranslations } from "next-intl";
import { localizeActor } from "@/lib/content";
import type { Operation } from "@/lib/content/types";
import { cn } from "@/lib/utils";

interface OperationMetaProps {
  operation: Operation;
  locale: string;
  className?: string;
}

/**
 * Metadatos de la ficha en una lista de definición con líneas finas: actores,
 * objetivos, tipo, resultado y estado, todo traducido. Solo de servidor, porque
 * localizeActor lee content/actors.json. Una fila sin valores no se muestra.
 */
export function OperationMeta({ operation, locale, className }: OperationMetaProps) {
  const t = useTranslations("operation");
  const tEnums = useTranslations("enums");

  const names = (values: string[]) => values.map((value) => localizeActor(value, locale)).join(", ");

  const rows = [
    { label: t("actors"), value: names(operation.actors) },
    { label: t("targets"), value: names(operation.targets) },
    { label: t("types"), value: operation.types.map((type) => tEnums(`type.${type}`)).join(", ") },
    { label: t("outcome"), value: tEnums(`outcome.${operation.outcome}`) },
    { label: t("status"), value: tEnums(`status.${operation.status}`) },
  ].filter((row) => row.value !== "");

  return (
    <dl className={cn("divide-y divide-border border-y border-border", className)}>
      {rows.map((row) => (
        // En móvil la etiqueta va encima del valor; desde sm, en dos columnas alineadas por la línea base.
        // grid-cols-1 (minmax(0,1fr)) impide que una palabra muy larga ensanche la columna en 375px.
        <div
          key={row.label}
          className="grid grid-cols-1 gap-1.5 py-3.5 sm:grid-cols-[8rem_minmax(0,1fr)] sm:items-baseline sm:gap-x-6"
        >
          <dt className="font-label text-[11px] leading-none tracking-[0.14em] uppercase text-muted-foreground">
            {row.label}
          </dt>
          <dd className="text-[14px] leading-snug break-words text-ink">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}
