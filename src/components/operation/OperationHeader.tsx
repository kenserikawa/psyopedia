import { useTranslations } from "next-intl";
import { LevelMark } from "@/components/ui/level-mark";
import type { Operation } from "@/lib/content/types";

interface OperationHeaderProps {
  operation: Operation;
  locale: string;
}

/**
 * Cabecera de la ficha: nivel y era en mono, el título y los alias.
 * Tipos, resultado y estado van en OperationMeta.
 */
export function OperationHeader({ operation, locale }: OperationHeaderProps) {
  const t = useTranslations("enums");

  const title = locale === "es" ? operation.titleEs : operation.title;

  return (
    <header className="flex flex-col">
      {/* El <h1> va primero en el DOM para que el lector de pantalla empiece por el título; el nivel y la era se ven encima. */}
      <h1 className="mt-4 text-[40px] leading-[1.1] font-medium tracking-[-0.02em] text-balance break-words text-ink md:text-[48px]">
        {title}
      </h1>
      <p className="order-first flex flex-wrap items-center gap-x-2 gap-y-1 font-label text-[11px] leading-none tracking-[0.14em] uppercase text-muted-foreground">
        <LevelMark level={operation.icebergLevel} />
        <span aria-hidden="true">·</span>
        <span>{t(`era.${operation.era}`)}</span>
      </p>
      {operation.aliases.length > 0 && (
        <p className="mt-3 text-lg leading-snug break-words text-muted-foreground">
          {operation.aliases.join(" · ")}
        </p>
      )}
    </header>
  );
}
