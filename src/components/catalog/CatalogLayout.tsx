import type { ReactNode } from "react";

/**
 * Maquetación compartida por el HTML estático (servidor) y el catálogo filtrado
 * (cliente): una sola columna, con la barra arriba y los resultados debajo.
 */
export function CatalogLayout({ toolbar, results }: { toolbar: ReactNode; results: ReactNode }) {
  return (
    <div className="mt-8 flex flex-col gap-6 md:mt-10">
      {toolbar}
      <div className="min-w-0">{results}</div>
    </div>
  );
}
