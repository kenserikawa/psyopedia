import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { asset } from "@/lib/site";

const focusRing =
  "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2";

/** Portada: el pato, el título, una línea y una sola acción principal; el iceberg queda como enlace secundario. */
export function HeroSection({ locale }: { locale: string }) {
  const t = useTranslations("home");

  return (
    <section className="flex flex-col gap-8 py-12 md:flex-row md:items-center md:gap-12 md:py-20">
      {/*
        Tamaño real del fichero en los atributos: el navegador reserva la proporción y el CSS fija el ancho.
        En md el pato mide 300px: con 360px no cabía el h1 a 768px con barra de scroll.
      */}
      <Image
        src={asset("/lucid-psyduck.png")}
        alt=""
        width={1408}
        height={768}
        preload
        className="h-auto w-60 shrink-0 md:w-[300px] lg:w-[360px]"
      />
      <div>
        {/*
          El titular de la OG (src/lib/og.tsx): Plex Mono 500 con -0.02em. Cada letra mide 0,58em,
          así que «PSYOPEDIA» ocupa 5,2em: 250px a 48px, holgado en 320px (288px de columna).
          Bien por encima de las cifras de StatsBar (34px), que eran de su mismo tamaño.
        */}
        <h1 className="text-[48px] leading-none font-medium tracking-[-0.02em] text-ink sm:text-[64px] lg:text-[80px]">
          {t("title")}
        </h1>
        <p className="mt-6 max-w-[44ch] caption-caps">{t("subtitle")}</p>
        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link
            href={`/${locale}/catalog/`}
            className={`inline-flex min-h-11 items-center rounded-[6px] bg-ink px-5 caps text-ice transition-transform ease-spring motion-safe:active:scale-[0.96] ${focusRing}`}
          >
            {t("exploreCatalog")}
          </Link>
          <Link
            href={`/${locale}/iceberg/`}
            className={`inline-flex min-h-11 items-center gap-2 rounded-[6px] caps text-glint-deep underline-offset-4 hover:underline ${focusRing}`}
          >
            <Image src={asset("/iceberg-emoji.png")} alt="" width={20} height={20} />
            {t("viewIceberg")}
          </Link>
        </div>
      </div>
    </section>
  );
}
