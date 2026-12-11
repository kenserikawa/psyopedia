import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/layout/Container";
import { Chip } from "@/components/ui/chip";
import { asset } from "@/lib/site";
import { fontVariables } from "@/lib/fonts";
import "@/app/globals.css";

// Las dos acciones pesan lo mismo, una por idioma: borde fino en vez de dos bloques de tinta.
const action =
  "inline-flex min-h-11 items-center justify-center rounded-[6px] border border-border px-5 caps text-ink transition-transform ease-spring hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2 motion-safe:active:scale-[0.96]";

// Única página 404 del export: GitHub Pages la sirve para cualquier ruta inexistente, en
// cualquier idioma. El layout raíz es un pass-through, así que renderiza su propio <html>,
// sin cabecera ni pie. Link añade el basePath también aquí, fuera de [locale].
export default function RootNotFound() {
  // Esta página no pasa por [locale]/layout.tsx: sin fontVariables caería a las fuentes del sistema.
  return (
    <html lang="en" className={fontVariables}>
      <body className="report min-h-dvh bg-background text-foreground antialiased">
        {/* React lleva el <title> al <head>; esta página no hereda metadatos de ningún layout. */}
        <title>Page not found · Página no encontrada | Psyopedia</title>
        <Container
          as="main"
          size="page"
          className="flex min-h-dvh flex-col items-center justify-center py-16 text-center"
        >
          {/* Única imagen y la primera que se ve: sin carga diferida. */}
          <Image src={asset("/logo.png")} alt="Psyopedia" width={56} height={63} loading="eager" />
          <Chip className="mt-8">404</Chip>
          <h1 className="mt-6 text-[17px] leading-[1.1] font-medium text-balance break-words text-ink md:text-[32px]">
            Page not found
          </h1>
          <p lang="es" className="mt-3 text-[16px] leading-snug text-balance text-muted-foreground md:text-[16px]">
            Página no encontrada
          </p>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/en/" hrefLang="en" className={action}>
              Back to the surface
            </Link>
            <Link href="/es/" hrefLang="es" lang="es" className={action}>
              Volver a la superficie
            </Link>
          </div>
        </Container>
      </body>
    </html>
  );
}
