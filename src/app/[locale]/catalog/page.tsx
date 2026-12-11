import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { getActorOptions, getCatalogSummaries } from "@/lib/content";
import { filterCatalog } from "@/lib/catalog";
import { Container } from "@/components/layout/Container";
import { CatalogBrowser } from "@/components/catalog/CatalogBrowser";
import { CatalogLayout } from "@/components/catalog/CatalogLayout";
import { CatalogResults } from "@/components/catalog/CatalogResults";
import { CatalogToolbarFallback } from "@/components/catalog/CatalogToolbar";

interface Props {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "catalog" });
  const tSeo = await getTranslations({ locale, namespace: "seo" });

  return {
    title: t("title"),
    description: tSeo("siteDescription"),
  };
}

export default async function CatalogPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "catalog" });
  const operations = getCatalogSummaries();

  return (
    // El mismo ritmo vertical que la ficha y las legales: el <h1> queda a la misma altura en todas.
    <Container className="py-10 md:py-16">
      <h1 className="text-[40px] leading-[1.1] font-medium tracking-[-0.02em] text-balance break-words text-ink md:text-[48px]">
        {t("title")}
      </h1>
      {/* El HTML estático trae la barra sin interacción y la primera página sin filtros; el cliente aplica los de la URL. */}
      <Suspense
        fallback={
          <CatalogLayout
            toolbar={<CatalogToolbarFallback />}
            results={<CatalogResults result={filterCatalog(operations, { locale })} locale={locale} queryString="" />}
          />
        }
      >
        <CatalogBrowser operations={operations} actorOptions={getActorOptions(locale)} locale={locale} />
      </Suspense>
    </Container>
  );
}
