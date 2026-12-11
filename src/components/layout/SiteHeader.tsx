"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Container } from "@/components/layout/Container";
import { MobileNav } from "@/components/layout/MobileNav";
import { switchLocalePath, type SiteLocale } from "@/lib/locale-switch";
import { asset } from "@/lib/site";
import { cn } from "@/lib/utils";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2";

interface SiteHeaderProps {
  locale: SiteLocale;
  slugPairs: readonly { slug: string; slugEs: string }[];
}

/**
 * La parte de la cabecera que depende de la ruta. usePathname() ya da la ruta en
 * el prerender estático, así que el HTML exportado sale con la clase correcta:
 * - fija con cristal en todo el sitio, salvo en el iceberg, donde taparía el descenso;
 * - el enlace de idioma lleva a la misma página en el otro idioma.
 */
export function SiteHeader({ locale, slugPairs }: SiteHeaderProps) {
  const t = useTranslations("nav");
  const tSeo = useTranslations("seo");
  const pathname = usePathname();
  const otherLocale: SiteLocale = locale === "en" ? "es" : "en";
  // Sin barras vacías: el servidor y el navegador pueden dar la ruta con o sin barra final.
  const section = pathname.split("/").filter(Boolean).slice(1).join("/");
  const onIceberg = section.split("/")[0] === "iceberg";

  // Las clases de visibilidad van después en cn(): tailwind-merge se queda con la última de display.
  const navLink = cn(
    "inline-flex min-h-11 items-center rounded-[6px] text-muted-foreground underline-offset-[6px] transition-colors hover:text-ink aria-[current=page]:text-ink aria-[current=page]:underline",
    focusRing,
  );

  return (
    <header
      className={cn(
        "border-b border-border pt-[env(safe-area-inset-top)]",
        onIceberg ? "relative bg-background" : "sticky top-0 z-40 bg-background/80 backdrop-blur-md",
      )}
    >
      <Container className="flex h-14 items-center justify-between gap-4">
        <Link
          href={`/${locale}/`}
          className={cn(
            "-ml-1 flex min-h-11 items-center gap-2 rounded-[6px] px-1 text-[22px] leading-none font-medium tracking-[-0.02em] text-ink",
            focusRing,
          )}
        >
          {/* El nombre ya va en texto: el logo es decorativo. */}
          <Image src={asset("/logo.png")} alt="" width={28} height={32} />
          {tSeo("siteName")}
        </Link>

        <nav className="flex items-center gap-1 md:gap-2">
          <Link
            href={`/${locale}/catalog/`}
            aria-current={section === "catalog" ? "page" : undefined}
            className={cn(navLink, "hidden px-3 text-lg md:inline-flex")}
          >
            {t("catalog")}
          </Link>
          <Link
            href={`/${locale}/iceberg/`}
            aria-label={t("iceberg")}
            aria-current={section === "iceberg" ? "page" : undefined}
            className={cn(navLink, "hidden min-w-11 justify-center md:inline-flex")}
          >
            <Image src={asset("/iceberg-emoji.png")} alt="" width={22} height={22} />
          </Link>
          {/* El nombre accesible va en el idioma de destino («Leer en español»), igual que lang y hrefLang. */}
          <Link
            href={switchLocalePath(pathname, otherLocale, slugPairs)}
            hrefLang={otherLocale}
            lang={otherLocale}
            aria-label={t("switchLocale")}
            className={cn(navLink, "min-w-11 justify-center font-label text-xs tracking-[0.14em] uppercase")}
          >
            {otherLocale}
          </Link>
          <MobileNav locale={locale} section={section} />
        </nav>
      </Container>
    </header>
  );
}
