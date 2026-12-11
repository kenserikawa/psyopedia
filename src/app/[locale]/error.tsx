"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Container } from "@/components/layout/Container";

export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("errors");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container size="page" className="flex min-h-[60dvh] flex-col items-center justify-center py-16 text-center">
      <h1 className="text-[40px] leading-[1.1] font-medium tracking-[-0.02em] text-balance break-words text-ink md:text-[48px]">
        {t("errorTitle")}
      </h1>
      <p className="mt-4 text-[19px] leading-relaxed text-balance text-muted-foreground md:text-xl">
        {t("errorDescription")}
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-[6px] bg-ink px-5 text-base font-medium text-ice transition-transform ease-spring hover:bg-ink/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2 motion-safe:active:scale-[0.96]"
      >
        {t("retry")}
      </button>
    </Container>
  );
}
