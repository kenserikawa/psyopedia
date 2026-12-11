import { useTranslations } from "next-intl";
import { OperationList } from "@/components/catalog/OperationList";
import type { OperationSummary } from "@/lib/content/types";

interface RelatedOpsProps {
  operations: OperationSummary[];
  locale: string;
  className?: string;
}

/** Operaciones relacionadas: un <h2> y la misma lista con líneas finas del catálogo. */
export function RelatedOps({ operations, locale, className }: RelatedOpsProps) {
  const t = useTranslations("operation");

  if (operations.length === 0) return null;

  return (
    <section aria-labelledby="operation-related" className={className}>
      <h2 id="operation-related" className="text-[26px] leading-tight font-medium tracking-[-0.02em] text-ink">
        {t("relatedOps")}
      </h2>
      <div className="mt-5">
        <OperationList operations={operations} locale={locale} />
      </div>
    </section>
  );
}
