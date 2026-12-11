import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Container } from "@/components/layout/Container";

const link =
  "inline-flex min-h-11 items-center rounded-[2px] underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2";

/**
 * Pie: «© año · Psyopedia» y los enlaces legales, en la voz en mayúsculas del iceberg.
 * Tiene que seguir siendo un <footer> con el color y la línea en el propio
 * elemento: el descenso del iceberg los cambia con el selector «footer», y los
 * hijos heredan el color en vez de fijar el suyo.
 */
export function Footer() {
  const t = useTranslations("footer");
  const tSeo = useTranslations("seo");
  const locale = useLocale();

  return (
    <footer className="border-t border-border text-muted-foreground">
      {/* Dos bloques que bajan enteros: en mayúsculas no cabe todo en una línea de móvil. */}
      <Container className="flex flex-wrap items-center justify-between gap-x-6 py-2 caps">
        <span className="inline-flex min-h-11 items-center">
          &copy; {new Date().getFullYear()} · {tSeo("siteName")}
        </span>
        <span className="flex items-center gap-x-3">
          <Link href={`/${locale}/legal/privacy/`} className={link}>
            {t("privacy")}
          </Link>
          <span aria-hidden="true">·</span>
          <Link href={`/${locale}/legal/terms/`} className={link}>
            {t("terms")}
          </Link>
        </span>
      </Container>
    </footer>
  );
}
