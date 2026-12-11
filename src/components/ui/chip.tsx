import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ChipProps extends HTMLAttributes<HTMLSpanElement> {
  /** `surface`: tinta con texto hielo. `outline`: borde fino y texto tinta. */
  variant?: "surface" | "outline";
  className?: string;
  children?: ReactNode;
}

const variants = {
  surface: "bg-ink text-ice",
  outline: "border border-border text-ink",
} as const;

/** El chip de expediente del iceberg: 22px de alto, radio de 2px y mono en mayúsculas. */
export function Chip({ variant = "surface", className, children, ...props }: ChipProps) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center rounded-[2px] px-2 font-label text-[11px] leading-none tracking-[0.16em] whitespace-nowrap uppercase",
        variants[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
