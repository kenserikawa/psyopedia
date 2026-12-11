import { SiteHeader } from "@/components/layout/SiteHeader";

interface HeaderProps {
  locale: string;
  /** Slugs de las fichas en los dos idiomas, para que el enlace de idioma lleve a la misma ficha. */
  slugPairs: readonly { slug: string; slugEs: string }[];
}

/**
 * Cabecera del sitio. El layout (de servidor) le pasa los slugs; lo que depende
 * de la ruta (fija o estática, enlace de idioma) vive en SiteHeader, de cliente.
 */
export function Header({ locale, slugPairs }: HeaderProps) {
  return <SiteHeader locale={locale === "es" ? "es" : "en"} slugPairs={slugPairs} />;
}
