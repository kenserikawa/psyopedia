import type { ReactNode } from "react";
import type { Metadata } from "next";
import { EB_Garamond } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { getAllOperationSlugs } from "@/lib/content";
import { ogImageUrl, SITE_URL } from "@/lib/site";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { SkipLink } from "@/components/layout/SkipLink";
import "@/app/globals.css";

const ebGaramond = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-eb-garamond",
  display: "swap",
});

type Props = {
  children: ReactNode;
  params: Promise<{ locale: string }>;
};

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const image = ogImageUrl(locale);

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      template: "%s | Psyopedia",
      default: "Psyopedia",
    },
    description:
      "A comprehensive bilingual encyclopedia of psychological operations throughout history.",
    openGraph: {
      siteName: "Psyopedia",
      type: "website",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      images: [image],
    },
    referrer: "strict-origin-when-cross-origin",
  };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;

  if (!routing.locales.includes(locale as "en" | "es")) {
    notFound();
  }

  setRequestLocale(locale);
  const messages = await getMessages();

  return (
    <html lang={locale} suppressHydrationWarning className={ebGaramond.variable}>
      {/* Columna de al menos una pantalla: el pie queda abajo aunque la página sea corta. */}
      <body className="flex min-h-dvh flex-col bg-background font-sans antialiased">
        <NextIntlClientProvider messages={messages}>
          {/* Primer elemento enfocable de la página (el provider no pinta nada). */}
          <SkipLink />
          <Header locale={locale} slugPairs={getAllOperationSlugs()} />
          {/* tabIndex -1: «Saltar al contenido» le pasa el foco. No es interactivo, así que va sin contorno. */}
          <main id="main" tabIndex={-1} className="flex-1 outline-none">
            {children}
          </main>
          <Footer />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
