import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Container } from "@/components/layout/Container";
import { Chip } from "@/components/ui/chip";

// No sale en el export (la 404 servida es src/app/not-found.tsx), pero se mantiene coherente con ella.
export default function NotFound() {
  const t = useTranslations("errors");
  const locale = useLocale();

  return (
    <Container size="page" className="flex min-h-[60dvh] flex-col items-center justify-center py-16 text-center">
      <Chip>404</Chip>
      <h1 className="mt-6 text-[40px] leading-[1.1] font-medium tracking-[-0.02em] text-balance break-words text-ink md:text-[48px]">
        {t("notFoundTitle")}
      </h1>
      <p className="mt-4 text-[19px] leading-relaxed text-balance text-muted-foreground md:text-xl">
        {t("notFoundDescription")}
      </p>
      <Link
        href={`/${locale}/`}
        className="mt-8 inline-flex min-h-11 items-center justify-center rounded-[6px] bg-ink px-5 text-base font-medium text-ice transition-transform ease-spring hover:bg-ink/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2 motion-safe:active:scale-[0.96]"
      >
        {t("backHome")}
      </Link>
    </Container>
  );
}
