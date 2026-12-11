"use client";

import type { ReactNode } from "react";
import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/*
 * Hoja inferior en móvil y modal compacto desde `md`, sobre el diálogo de Base UI
 * (como ui/dialog.tsx). Base UI atrapa el foco, lo devuelve al trigger, cierra
 * con Escape y con el fondo, y bloquea el scroll de la página mientras está abierta.
 */

function Sheet(props: SheetPrimitive.Root.Props) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />;
}

function SheetTrigger(props: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose(props: SheetPrimitive.Close.Props) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

type SheetContentProps = Omit<SheetPrimitive.Popup.Props, "title" | "children" | "className"> & {
  /** Título visible de la hoja; también le da nombre accesible al diálogo. */
  title: string;
  children?: ReactNode;
  className?: string;
};

function SheetContent({ title, children, className, ...props }: SheetContentProps) {
  const t = useTranslations("common");

  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Backdrop
        data-slot="sheet-backdrop"
        className="fixed inset-0 z-50 bg-ink/40 ease-spring motion-safe:transition-opacity motion-safe:duration-[320ms] data-ending-style:opacity-0 data-starting-style:opacity-0"
      />
      {/* El viewport coloca la hoja: abajo en móvil y centrada desde md. Pulsar fuera de la hoja cierra. */}
      <SheetPrimitive.Viewport
        data-slot="sheet-viewport"
        className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6"
      >
        <SheetPrimitive.Popup
          data-slot="sheet-content"
          className={cn(
            "flex max-h-[85dvh] w-full flex-col border-t border-border bg-background pb-[env(safe-area-inset-bottom)] text-foreground outline-none",
            "rounded-t-[10px] md:max-w-page md:rounded-[10px] md:border md:pb-0",
            "ease-spring motion-safe:transition-[translate,opacity] motion-safe:duration-[320ms]",
            "max-md:data-ending-style:translate-y-full max-md:data-starting-style:translate-y-full md:data-ending-style:opacity-0 md:data-starting-style:opacity-0",
            className,
          )}
          {...props}
        >
          <div className="flex min-h-14 shrink-0 items-center justify-between gap-4 border-b border-border pl-4 pr-1.5 md:pl-6 md:pr-3">
            <SheetPrimitive.Title className="text-xl leading-tight font-medium tracking-[-0.02em] text-ink">
              {title}
            </SheetPrimitive.Title>
            <SheetPrimitive.Close
              aria-label={t("close")}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-[6px] text-muted-foreground transition-colors hover:bg-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-glint-deep focus-visible:ring-offset-2"
            >
              <XIcon aria-hidden="true" className="size-5" />
            </SheetPrimitive.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 md:px-6">{children}</div>
        </SheetPrimitive.Popup>
      </SheetPrimitive.Viewport>
    </SheetPrimitive.Portal>
  );
}

export { Sheet, SheetClose, SheetContent, SheetTrigger };
