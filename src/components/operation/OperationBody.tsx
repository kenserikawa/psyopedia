import { Fragment, type ReactNode } from "react";
import { redactLine, type Run } from "@/lib/body-markup";
import { createRedactor } from "@/lib/redaction";
import { cn } from "@/lib/utils";

interface OperationBodyProps {
  content: string;
  className?: string;
}

/**
 * Tramos de una línea: la negrita va en <strong>, a 600 como los títulos de lista.
 * Hereda el color: la barra del tachado es currentColor y debe tapar igual la negrita.
 */
function inline(runs: Run[]): ReactNode[] {
  return runs.map((run, index) =>
    run.bold ? (
      <strong key={index} className="font-semibold">
        {run.text}
      </strong>
    ) : (
      <Fragment key={index}>{run.text}</Fragment>
    ),
  );
}

/**
 * Cuerpo de la ficha con un parser mínimo: «## » es un <h2>, «- » un elemento
 * de lista, «**texto**» negrita (src/lib/body-markup.ts) y el resto, párrafos.
 * Sin HTML crudo: todo llega a React como texto.
 * Tipografía de lectura: 19–20px, interlineado ~1.6 y encabezados con aire.
 * Párrafos y listas se abren tachados y se desclasifican en 1,5 s como mucho
 * (src/lib/redaction.ts); los encabezados quedan limpios.
 */
export function OperationBody({ content, className }: OperationBodyProps) {
  const elements: ReactNode[] = [];
  let listItems: ReactNode[] = [];
  const redact = createRedactor(content);

  const redacted = (line: string) =>
    redactLine(redact, line).map((segment, index) =>
      segment.delay === undefined ? (
        <Fragment key={index}>{inline(segment.runs)}</Fragment>
      ) : (
        <span key={index} className="redact" style={{ animationDelay: `${segment.delay}ms` }}>
          {inline(segment.runs)}
        </span>
      ),
    );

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
        <h2 key={key} className="mt-10 text-[17px] leading-tight font-medium text-ink">
          {line.slice(3)}
        </h2>,
      );
    } else if (line.startsWith("- ")) {
      listItems.push(
        <li key={key} className="pl-1">
          {redacted(line.slice(2))}
        </li>,
      );
    } else if (line.trim() === "") {
      // Una línea vacía cierra la lista en curso y no pinta nada.
      flushList(`list-${index}`);
    } else {
      flushList(`list-${index}`);
      elements.push(
        <p key={key} className="mt-5">
          {redacted(line)}
        </p>,
      );
    }
  });

  flushList("list-end");

  return (
    // El primer bloque no lleva margen arriba: la separación con lo anterior la pone la página.
    <div
      className={cn(
        "text-[14px] leading-[1.8] break-words text-foreground md:text-[15px] [&>:first-child]:mt-0",
        className,
      )}
    >
      {elements}
    </div>
  );
}
