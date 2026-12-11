import { useTranslations } from "next-intl";

/**
 * Enlace «Saltar al contenido». Va oculto hasta recibir el foco y tiene que
 * ser el primer elemento enfocable del <body>; apunta a <main id="main">.
 */
export function SkipLink() {
  const t = useTranslations("nav");

  return (
    <a
      href="#main"
      className="sr-only rounded-[6px] bg-ink text-base text-ice focus:not-sr-only focus:fixed focus:top-[calc(env(safe-area-inset-top)+12px)] focus:left-4 focus:z-[60] focus:inline-flex focus:min-h-11 focus:items-center focus:px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2"
    >
      {t("skipToContent")}
    </a>
  );
}
