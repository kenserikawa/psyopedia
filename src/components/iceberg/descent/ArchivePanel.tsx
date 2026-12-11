import { getTranslations } from "next-intl/server";
import { asset } from "@/lib/site";
import CountUp from "./CountUp";
import TiltCard from "./TiltCard";

export interface ArchiveStats {
  /** Recuento de operaciones por nivel (índice 0 = nivel 1). */
  byLevel: number[];
  total: number;
  sources: number;
  actors: number;
  eras: number;
}

/**
 * Panel claro que sube sobre el final del descenso. Es de servidor: el
 * contenido y las cifras llegan en el HTML aunque no cargue el JS. Su solape
 * (-mt-[30vh]) es la cola del perfil en vertical (--tail en descent.module.css).
 */
export default async function ArchivePanel({ locale, stats }: { locale: string; stats: ArchiveStats }) {
  const t = await getTranslations({ locale, namespace: "iceberg.descent" });
  const [l1, l2, l3, l4, l5] = stats.byLevel;
  const cards = [
    { key: "card1", plate: 1, position: "60% 40%", levels: "1,2", count: l1 + l2 },
    { key: "card2", plate: 3, position: "50% 50%", levels: "3", count: l3 },
    { key: "card3", plate: 5, position: "50% 30%", levels: "4,5", count: l4 + l5 },
  ] as const;
  const figures = [
    { value: stats.total, label: t("stats.files") },
    { value: stats.sources, label: t("stats.sources") },
    { value: stats.actors, label: t("stats.actors") },
    { value: stats.eras, label: t("stats.eras") },
  ];

  return (
    <section
      id="archive"
      className="relative z-[5] -mt-[30vh] rounded-t-[22px] bg-background px-[18px] pb-[70px] pt-[50px] text-foreground shadow-[0_-30px_60px_rgba(4,9,16,0.18)] md:px-[34px] md:pb-[90px] md:pt-[70px]"
    >
      <div className="flex flex-wrap items-end justify-between gap-10">
        <div>
          <span className="inline-flex h-[22px] items-center rounded-[2px] bg-[#0a1628] px-[9px] text-[11px] tracking-[0.16em] text-[#e4f4ff] dark:bg-[#e4f4ff] dark:text-[#0a1628]">
            {t("archiveChip")}
          </span>
          <h2 className="mt-5 max-w-[640px] text-balance text-[clamp(28px,3.6vw,52px)] font-medium leading-[1.05] tracking-[-0.02em]">
            {t("archiveTitle")}
          </h2>
        </div>
        <p className="max-w-[380px] text-[14px] leading-relaxed text-muted-foreground">{t("archiveBody")}</p>
      </div>

      <div className="mt-[54px] grid grid-cols-1 gap-[14px] md:grid-cols-3">
        {cards.map((card) => (
          <TiltCard
            key={card.key}
            href={`/${locale}/catalog/?level=${card.levels}`}
            className="group relative block h-[340px] overflow-hidden rounded-[10px] bg-[#0a1628] text-white outline-none transition-transform duration-300 focus-visible:ring-2 focus-visible:ring-[#8fd8ff] md:h-[440px]"
          >
            <div
              className="absolute inset-0 bg-cover transition-transform duration-[1200ms] ease-[cubic-bezier(.2,.8,.2,1)] group-hover:scale-[1.07] motion-reduce:transition-none"
              style={{ backgroundImage: `url(${asset(`/iceberg/plate-${card.plate}.webp`)})`, backgroundPosition: card.position }}
            />
            <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,9,16,.45),transparent_35%,transparent_55%,rgba(4,9,16,.8))]" />
            <div className="absolute inset-x-[18px] top-[18px] flex items-center justify-between">
              <span className="text-[11px] tracking-[0.14em]">
                {t(`${card.key}Label`, { count: card.count })}
              </span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#8fd8ff] text-[#0a1628] transition-transform duration-300 group-hover:-rotate-45 motion-reduce:transition-none">
                →
              </span>
            </div>
            <div className="absolute inset-x-[18px] bottom-[18px]">
              <h3 className="whitespace-pre-line text-[22px] font-medium leading-[1.1] tracking-[-0.01em]">
                {t(`${card.key}Title`)}
              </h3>
              <p className="max-h-0 overflow-hidden text-[13px] leading-relaxed text-white/80 transition-[max-height,margin] duration-[600ms] group-hover:mt-2 group-hover:max-h-28 group-focus-visible:mt-2 group-focus-visible:max-h-28 [@media(hover:none)]:mt-2 [@media(hover:none)]:max-h-28">
                {t(`${card.key}Body`)}
              </p>
            </div>
          </TiltCard>
        ))}
      </div>

      <dl className="mt-[60px] grid grid-cols-2 md:grid-cols-4">
        {figures.map((f) => (
          <div key={f.label} className="flex flex-col-reverse justify-end border-t border-border pt-[22px]">
            <dt className="mt-2 text-[11px] tracking-[0.14em] text-muted-foreground">
              {f.label}
            </dt>
            <dd className="text-[48px] font-medium leading-none tracking-[-0.02em]">
              <CountUp value={f.value} locale={locale} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
