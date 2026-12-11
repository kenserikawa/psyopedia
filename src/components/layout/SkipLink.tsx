"use client";

import type { MouseEvent } from "react";
import { useTranslations } from "next-intl";

/**
 * Enlace «Saltar al contenido». Va oculto hasta recibir el foco y tiene que
 * ser el primer elemento enfocable del <body>; apunta a <main id="main">.
 *
 * Con JavaScript no navega a «#main»: esa entrada de historial no tiene el
 * estado del router de Next, que la ignora al volver atrás, y la URL quedaría
 * desincronizada de la página. Solo mueve el foco y el scroll. Sin JavaScript
 * el href hace lo mismo.
 */
export function SkipLink() {
  const t = useTranslations("nav");

  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    const main = document.getElementById("main");
    if (!main) return;
    event.preventDefault();
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: "start" });
  };

  return (
    <a
      href="#main"
      onClick={skip}
      className="sr-only rounded-[6px] bg-ink text-[14px] text-ice focus:not-sr-only focus:fixed focus:top-[calc(env(safe-area-inset-top)+12px)] focus:left-4 focus:z-[60] focus:inline-flex focus:min-h-11 focus:items-center focus:px-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2"
    >
      {t("skipToContent")}
    </a>
  );
}
