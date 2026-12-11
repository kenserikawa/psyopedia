import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

type ContainerElement = "div" | "section" | "header" | "footer" | "main";

interface ContainerProps extends HTMLAttributes<HTMLElement> {
  /** `page` (720px) para lectura: ficha, legales, 404 y error. `wide` (1080px) para el resto. */
  size?: "page" | "wide";
  as?: ContainerElement;
  className?: string;
  children?: ReactNode;
}

/** El único contenedor de contenido: centrado, con los márgenes laterales de zenkit (16px y 24px). */
export function Container({ size = "wide", as: Tag = "div", className, children, ...props }: ContainerProps) {
  return (
    <Tag
      className={cn("mx-auto w-full px-4 md:px-6", size === "page" ? "max-w-page" : "max-w-wide", className)}
      {...props}
    >
      {children}
    </Tag>
  );
}
