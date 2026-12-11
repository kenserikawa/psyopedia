import { EB_Garamond, IBM_Plex_Mono } from "next/font/google";

/*
 * Fuentes del sitio, cargadas una sola vez: las usan [locale]/layout.tsx y el 404 raíz,
 * que pinta su propio <html>. Sus variables van en <html> (fontVariables), así que
 * --font-label puede leerlas desde :root en globals.css.
 */

/** Solo para el descenso del iceberg, que anula .report en su página. */
const ebGaramond = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-eb-garamond",
  display: "swap",
});

/*
 * La mono del informe: todo el sitio y las imágenes OG (src/lib/og.tsx) en la misma letra.
 * Antes era la mono del sistema, distinta en cada móvil (SF Mono en iPhone, Droid Sans Mono
 * con un solo grosor en Android) y distinta de la OG. Pesos: 400 texto, 500 titulares,
 * 600 títulos de lista. Solo se precarga latin; latin-ext (Š, Č, ş…) baja por unicode-range
 * cuando una ficha lo pide.
 * adjustFontFallback: false porque next/font ajusta Arial como reserva de las fuentes que no
 * son serif: mientras carga, el texto saldría proporcional. La reserva es la mono del sistema.
 */
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
});

export const fontVariables = `${ebGaramond.variable} ${plexMono.variable}`;
