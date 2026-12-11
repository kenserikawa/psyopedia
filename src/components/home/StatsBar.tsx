import { useFormatter, useTranslations } from "next-intl";

interface StatsBarProps {
  stats: { operationCount: number; eraCount: number; sourceCount: number };
}

/**
 * Cifras de la portada en una fila con líneas finas, como el <dl> del ArchivePanel
 * del iceberg: el número grande en serif encima y la etiqueta en mono debajo.
 * El <dt> va primero en el DOM para que el lector de pantalla lea la etiqueta antes que la cifra.
 */
export function StatsBar({ stats }: StatsBarProps) {
  const t = useTranslations("home.stats");
  const format = useFormatter();

  const items = [
    { value: stats.operationCount, label: t("operations") },
    { value: stats.sourceCount, label: t("sources") },
    { value: stats.eraCount, label: t("eras") },
  ];

  return (
    // Por debajo de 360px la columna mide 85px y «DOCUMENTADAS» (12 letras de 11px con 0.14em,
    // 98px) se partía a media palabra: allí menos hueco y menos interletrado (0.06em, 87px).
    <dl className="grid grid-cols-3 gap-x-3 min-[360px]:gap-x-4 md:gap-x-6">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col-reverse justify-end border-t border-border pt-5">
          <dt className="mt-2 font-label text-[11px] leading-snug tracking-[0.06em] break-words uppercase text-muted-foreground min-[360px]:tracking-[0.14em]">
            {item.label}
          </dt>
          <dd className="text-[34px] leading-none font-medium text-ink tabular-nums">
            {format.number(item.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
