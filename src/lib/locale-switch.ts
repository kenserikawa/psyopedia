// Ruta de la misma página en el otro idioma, para el enlace de idioma de la cabecera.
// Módulo puro (sin next-intl ni fs): sirve en componentes de cliente y en los tests.

export type SiteLocale = "en" | "es";

const isLocale = (value: string | undefined): value is SiteLocale => value === "en" || value === "es";

/**
 * Rutas sin slug de src/app/[locale], sin el prefijo de idioma. Existen igual en los
 * dos idiomas. Un test las compara con las páginas reales: si se añade una, va aquí.
 */
export const STATIC_ROUTES: readonly string[] = ["", "catalog", "iceberg", "legal/privacy", "legal/terms"];

/**
 * `pathname` llega sin basePath, como lo da `usePathname()`, con o sin barra final.
 * Devuelve la ruta equivalente en `target`, siempre con barra final:
 * - la ficha de una operación, con el slug del otro idioma;
 * - una página sin slug, tal cual;
 * - cualquier otra cosa (slug desconocido, ruta que no existe), la portada.
 */
export function switchLocalePath(
  pathname: string,
  target: SiteLocale,
  pairs: readonly { slug: string; slugEs: string }[],
): string {
  const home = `/${target}/`;
  const [source, ...rest] = pathname.split("/").filter(Boolean);

  if (!isLocale(source)) return home;

  const route = rest.join("/");
  if (STATIC_ROUTES.includes(route)) return route ? `/${target}/${route}/` : home;

  if (rest.length === 2 && rest[0] === "catalog") {
    const pair = pairs.find((p) => (source === "es" ? p.slugEs : p.slug) === rest[1]);
    if (pair) return `/${target}/catalog/${target === "es" ? pair.slugEs : pair.slug}/`;
  }

  return home;
}
