import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface OperationBodyProps {
  content: string;
  className?: string;
}

/**
 * Cuerpo de la ficha con un parser mínimo: «## » es un <h2>, «- » un elemento
 * de lista y el resto, párrafos. Sin HTML crudo: todo llega a React como texto.
 * Tipografía de lectura: 19–20px, interlineado ~1.6 y encabezados con aire.
 */
export function OperationBody({ content, className }: OperationBodyProps) {
  const elements: ReactNode[] = [];
  let listItems: ReactNode[] = [];

  const flushList = (key: string) => {
    if (listItems.length === 0) return;
    elements.push(
      <ul key={key} className="mt-5 list-disc space-y-2 pl-6 marker:text-muted-foreground">
        {listItems}
      </ul>,
    );
    listItems = [];
  };

  content.split("\n").forEach((line, index) => {
    const key = `line-${index}`;

    if (line.startsWith("## ")) {
      flushList(`list-${index}`);
      elements.push(
        <h2 key={key} className="mt-10 text-[26px] leading-tight font-medium tracking-[-0.02em] text-ink">
          {line.slice(3)}
        </h2>,
      );
    } else if (line.startsWith("- ")) {
      listItems.push(
        <li key={key} className="pl-1">
          {line.slice(2)}
        </li>,
      );
    } else if (line.trim() === "") {
      // Una línea vacía cierra la lista en curso y no pinta nada.
      flushList(`list-${index}`);
    } else {
      flushList(`list-${index}`);
      elements.push(
        <p key={key} className="mt-5">
          {line}
        </p>,
      );
    }
  });

  flushList("list-end");

  return (
    // El primer bloque no lleva margen arriba: la separación con lo anterior la pone la página.
    <div
      className={cn(
        "text-[19px] leading-relaxed break-words text-foreground md:text-[20px] [&>:first-child]:mt-0",
        className,
      )}
    >
      {elements}
    </div>
  );
}
