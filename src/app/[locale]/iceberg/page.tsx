import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { preload } from "react-dom";
import { getDistinctActors, getIcebergData } from "@/lib/content";
import { asset, ogImageUrl, pageUrl } from "@/lib/site";
import IcebergJourneyWrapper from "@/components/iceberg/IcebergJourneyWrapper";
import ArchivePanel from "@/components/iceberg/descent/ArchivePanel";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "iceberg" });
  return {
    title: t("title"),
    description: t("subtitle"),
    openGraph: {
      title: t("title"),
      description: t("subtitle"),
      images: [ogImageUrl(locale)],
    },
    alternates: {
      canonical: pageUrl(`/${locale}/iceberg`),
      languages: { en: pageUrl("/en/iceberg"), es: pageUrl("/es/iceberg") },
    },
  };
}

export default async function IcebergPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  // El still del hero es el LCP: que empiece a bajar antes que el JS del descenso.
  preload(asset("/iceberg/hero.webp"), { as: "image", fetchPriority: "high" });

  const data = getIcebergData();
  const operations = data.map((op) => ({
    id: op.id,
    title: locale === "es" ? op.titleEs : op.title,
    excerpt: locale === "es" ? op.excerptEs : op.excerpt,
    era: op.era,
    status: op.status,
    slug: locale === "es" ? op.slugEs : op.slug,
    icebergLevel: op.icebergLevel,
    types: op.types,
    outcome: op.outcome,
    actors: op.actors,
    sourceCount: op.sourceCount,
  }));

  const stats = {
    byLevel: [1, 2, 3, 4, 5].map((n) => data.filter((op) => op.icebergLevel === n).length),
    total: data.length,
    sources: data.reduce((sum, op) => sum + op.sourceCount, 0),
    actors: getDistinctActors().length,
    eras: new Set(data.map((op) => op.era)).size,
  };

  return (
    // El sitio va en mono y mayúsculas (.report en <body>); el iceberg conserva su
    // mezcla de Garamond y mono. display: contents no toca la maquetación del descenso.
    <div className="contents font-sans tracking-normal normal-case">
      <IcebergJourneyWrapper operations={operations} locale={locale} />
      <ArchivePanel locale={locale} stats={stats} />
    </div>
  );
}
