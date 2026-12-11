import { useTranslations } from "next-intl";
import { ICEBERG_LEVELS } from "@/components/iceberg/constants";
import { cn } from "@/lib/utils";

interface LevelMarkProps {
  level: number;
  className?: string;
}

/**
 * Nivel de una operación: el punto con el color del nivel en el iceberg y
 * «Nivel 2» en mono. Hereda el color del texto del contexto. Sirve en
 * componentes de servidor y de cliente.
 */
export function LevelMark({ level, className }: LevelMarkProps) {
  const t = useTranslations("operation");
  // Un nivel fuera de 1–5 cae a la tinta (#0a1628) en vez de dejar el punto sin color.
  const dotColor = ICEBERG_LEVELS[level - 1]?.dotColor ?? "#0a1628";

  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-label text-[11px] leading-none tracking-[0.14em] whitespace-nowrap uppercase",
        className,
      )}
    >
      {/* El anillo fino mantiene visibles los puntos claros de los niveles 4 y 5 sobre blanco. */}
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full ring-1 ring-border"
        style={{ backgroundColor: dotColor }}
      />
      {t("level", { level })}
    </span>
  );
}
