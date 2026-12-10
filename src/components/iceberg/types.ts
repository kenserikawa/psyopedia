/** Una operación tal como la recibe el iceberg desde `page.tsx` (ya localizada). */
export interface IcebergOperation {
  id: string;
  title: string;
  excerpt: string;
  era: string;
  status: string;
  slug: string;
  icebergLevel: number;
  // Ficha ampliada del expediente. Opcionales: IcebergScene monta el mismo
  // tipo con el conjunto mínimo de campos.
  types?: string[];
  outcome?: string;
  actors?: string[];
  sourceCount?: number;
}
