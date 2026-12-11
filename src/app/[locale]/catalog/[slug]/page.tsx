import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container } from "@/components/layout/Container";
import { Chip } from "@/components/ui/chip";
import { getAllOperationSlugs, getOperationForLocale } from "@/lib/content";
import { OperationHeader } from "@/components/operation/OperationHeader";
import { OperationMeta } from "@/components/operation/OperationMeta";
import { OperationBody } from "@/components/operation/OperationBody";
import { SourcesList } from "@/components/operation/SourcesList";
import { RelatedOps } from "@/components/operation/RelatedOps";
import { ShareButtons } from "@/components/operation/ShareButtons";
import { generateOperationMetadata, generateOperationJsonLd, operationUrl } from "@/lib/seo";

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams({ params }: { params: { locale: string } }) {
  return getAllOperationSlugs().map((op) => ({ slug: params.locale === "es" ? op.slugEs : op.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const operation = getOperationForLocale(locale, slug);

  if (!operation) {
    return { title: "Not Found" };
  }

  return generateOperationMetadata(operation, locale);
}

export default async function OperationDetailPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const operation = getOperationForLocale(locale, slug);

  if (!operation) {
    notFound();
  }

  const tOp = await getTranslations({ locale, namespace: "operation" });

  const es = locale === "es";
  const bodyContent = es ? operation.bodyEs : operation.bodyEn;

  return (
    <Container size="page" className="py-10 md:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(generateOperationJsonLd(operation, locale)).replace(/</g, "\\u003c"),
        }}
      />

      {/* Sin separadores ni pastillas: el ritmo lo dan el espacio y las líneas finas de cada bloque. */}
      <article>
        <OperationHeader operation={operation} locale={locale} />

        <OperationMeta operation={operation} locale={locale} className="mt-8" />

        <OperationBody content={bodyContent} className="mt-10" />

        <SourcesList sources={operation.sources} className="mt-16" />

        {operation.tags.length > 0 && (
          <ul role="list" aria-label={tOp("tags")} className="mt-10 flex flex-wrap gap-2">
            {operation.tags.map((tag) => (
              <li key={tag.id}>
                <Chip variant="outline">{es ? tag.nameEs : tag.name}</Chip>
              </li>
            ))}
          </ul>
        )}

        <RelatedOps operations={operation.relatedOps} locale={locale} className="mt-16" />

        <div className="mt-12">
          <ShareButtons url={operationUrl(operation, locale)} title={es ? operation.titleEs : operation.title} />
        </div>
      </article>
    </Container>
  );
}
