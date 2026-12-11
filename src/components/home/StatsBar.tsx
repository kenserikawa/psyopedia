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
    <dl className="grid grid-cols-3 gap-x-4 md:gap-x-6">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col-reverse justify-end border-t border-border pt-5">
          <dt className="mt-2 font-label text-[11px] leading-snug tracking-[0.14em] break-words uppercase text-muted-foreground">
            {item.label}
          </dt>
          <dd className="text-5xl leading-none font-medium tracking-[-0.02em] text-ink tabular-nums">
            {format.number(item.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
